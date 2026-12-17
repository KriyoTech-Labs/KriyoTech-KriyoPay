"""ML Feedback and Continuous Improvement for Accounts Payable.

Records user corrections to ML predictions (GL codes, duplicate decisions, etc.),
enables model versioning, and provides a controlled mechanism for model retraining.

Never assumes that every repeated historical decision is correct — all feedback
is explicitly validated before being used for model improvement.
"""

import logging
from datetime import datetime
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import Invoice, DuplicateCheck

logger = logging.getLogger(__name__)


# ── Feedback Types ─────────────────────────────────────────────────────────

FEEDBACK_TYPES = {
    "GL_CODE_CORRECTION": "GL account code correction",
    "COST_CENTER_CORRECTION": "Cost center correction",
    "DUPLICATE_DECISION": "Duplicate invoice decision (confirm/reject)",
    "EXTRACTION_CORRECTION": "OCR extracted data correction",
    "APPROVAL_DECISION": "Approval/rejection decision",
}


class MLFeedback(models.Model):
    """Record of user feedback on ML predictions.

    Each piece of feedback is explicitly validated and can be used
    for controlled model retraining.

    Fields:
        - feedback_type: Type of feedback (GL_CODE_CORRECTION, etc.)
        - invoice: The invoice the feedback applies to
        - predicted_value: The ML prediction that was corrected
        - corrected_value: The user-provided correct value
        - confidence: User's confidence in the correction (0-1)
        - rationale: User's explanation for the correction
        - status: PENDING_REVIEW, APPROVED, REJECTED
        - reviewed_by: User who validated the feedback
        - reviewed_at: When it was validated
        - times_applied: How many times this correction has been used in training
        - is_valid: Whether the correction has been validated as correct
        - created_at: When the feedback was submitted
    """

    class Status(models.TextChoices):
        PENDING_REVIEW = "PENDING_REVIEW"
        APPROVED = "APPROVED"
        REJECTED = "REJECTED"

    class FeedbackType(models.TextChoices):
        GL_CODE_CORRECTION = "GL_CODE_CORRECTION"
        COST_CENTER_CORRECTION = "COST_CENTER_CORRECTION"
        DUPLICATE_DECISION = "DUPLICATE_DECISION"
        EXTRACTION_CORRECTION = "EXTRACTION_CORRECTION"
        APPROVAL_DECISION = "APPROVAL_DECISION"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.CASCADE)
    invoice = models.ForeignKey(
        "invoices.Invoice", on_delete=models.CASCADE, null=True, blank=True
    )
    feedback_type = models.CharField(
        max_length=30, choices=FeedbackType.choices, default=FeedbackType.GL_CODE_CORRECTION
    )
    predicted_value = models.JSONField(default=dict)
    corrected_value = models.JSONField(default=dict)
    confidence = models.DecimalField(
        max_digits=3, decimal_places=2, default=1.00
    )
    rationale = models.TextField(blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PENDING_REVIEW
    )
    reviewed_by = models.ForeignKey(
        "accounts.User", null=True, blank=True, on_delete=models.SET_NULL
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    times_applied = models.PositiveIntegerField(default=0, editable=False)
    is_valid = models.BooleanField(default=False, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["-created_at"]),
            models.Index(fields=["feedback_type", "status"]),
            models.Index(fields=["invoice", "status"]),
        ]
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.get_feedback_type_display()} on invoice {self.invoice.id if self.invoice else 'N/A'} ({self.status})"

    def approve(self, user):
        """Approve this feedback entry.

        Marks the feedback as valid and increments times_applied.
        Only users with appropriate permissions should call this.
        """
        with transaction.atomic():
            self.status = self.Status.APPROVED
            self.reviewed_by = user
            self.reviewed_at = timezone.now()
            self.is_valid = True
            self.times_applied += 1
            self.save(update_fields=["status", "reviewed_by", "reviewed_at", "is_valid", "times_applied"])

    def reject(self, user):
        """Reject this feedback entry.

        Marks the feedback as invalid.
        """
        with transaction.atomic():
            self.status = self.Status.REJECTED
            self.reviewed_by = user
            self.reviewed_at = timezone.now()
            self.is_valid = False
            self.save(
                update_fields=["status", "reviewed_by", "reviewed_at", "is_valid"]
            )


def record_feedback(
    invoice,
    feedback_type,
    predicted_value,
    corrected_value,
    confidence=1.0,
    rationale="",
    user=None,
):
    """Record a new piece of ML feedback.

    Creates a PENDING_REVIEW feedback entry that must be approved/rejected
    by an authorized user before it can be used for model training.

    Args:
        invoice: The Invoice instance
        feedback_type: One of FEEDBACK_TYPES
        predicted_value: The ML prediction that was corrected
        corrected_value: The user-provided correct value
        confidence: User's confidence in the correction (0-1)
        rationale: User's explanation for the correction
        user: The user submitting the feedback

    Returns:
        The created MLFeedback instance (status: PENDING_REVIEW)
    """
    from accounts.models import User

    feedback = MLFeedback.objects.create(
        tenant=invoice.tenant,
        invoice=invoice,
        feedback_type=feedback_type,
        predicted_value=predicted_value,
        corrected_value=corrected_value,
        confidence=Decimal(str(confidence)),
        rationale=rationale or f"{feedback_type} correction by {user}",
        created_by=user,
    )

    logger.info(
        f"ML feedback recorded: {feedback.feedback_type} on invoice {invoice.id}, "
        f"status=PENDING_REVIEW, times_applied={feedback.times_applied}"
    )
    return feedback


def get_pending_feedback(tenant, feedback_type=None, limit=50):
    """Get all pending feedback for a tenant, optionally filtered by type.

    Used by admins/reviewers to see which feedback needs validation.
    """
    from .models import MLFeedback

    qs = MLFeedback.objects.filter(tenant=tenant, status=MLFeedback.Status.PENDING_REVIEW)
    if feedback_type:
        qs = qs.filter(feedback_type=feedback_type)
    return qs.select_related("invoice", "reviewed_by")[:limit]


def get_valid_feedback(tenant, feedback_type=None):
    """Get all approved (valid) feedback for a tenant.

    Used as the training dataset for model retraining.
    """
    from .models import MLFeedback

    qs = MLFeedback.objects.filter(tenant=tenant, status=MLFeedback.Status.APPROVED, is_valid=True)
    if feedback_type:
        qs = qs.filter(feedback_type=feedback_type)
    return qs.select_related("invoice")


def can_retrain_model(tenant, min_feedback=settings.MIN_FEEDBACK_FOR_RETRAIN):
    """Check if enough valid feedback exists to warrant model retraining.

    Args:
        tenant: Tenant instance
        min_feedback: Minimum number of approved feedback items required

    Returns:
        dict with 'eligible' boolean and 'count' of valid feedback
    """
    from .models import MLFeedback

    count = MLFeedback.objects.filter(
        tenant=tenant, status=MLFeedback.Status.APPROVED, is_valid=True
    ).count()

    return {
        "eligible": count >= min_feedback,
        "count": count,
        "required": min_feedback,
    }


def get_retraining_dataset(tenant, feedback_type=None):
    """Get a structured dataset for model retraining from approved feedback.

    Returns a dict with features and labels suitable for model training.
    """
    from .models import MLFeedback, Invoice

    valid_feedback = MLFeedback.objects.filter(
        tenant=tenant, status=MLFeedback.Status.APPROVED, is_valid=True
    )

    if feedback_type:
        valid_feedback = valid_feedback.filter(feedback_type=feedback_type)

    # Build feature-label pairs
    features = []
    labels = []

    for feedback in valid_feedback:
        invoice = feedback.invoice
        if not invoice:
            continue

        # Build feature vector similar to what predict_gl_code uses
        from invoices.gl_coding import _build_gl_features

        features.append(_build_gl_features(invoice))

        # Label: the corrected GL code (or cost center, etc.)
        if feedback.feedback_type == "GL_CODE_CORRECTION":
            labels.append(
                {
                    "gl_code": feedback.corrected_value.get("gl_code"),
                    "gl_confidence": feedback.confidence,
                }
            )
        elif feedback.feedback_type == "COST_CENTER_CORRECTION":
            labels.append(
                {
                    "cost_center": feedback.corrected_value.get("cost_center"),
                    "cost_center_confidence": feedback.confidence,
                }
            )
        elif feedback.feedback_type == "DUPLICATE_DECISION":
            labels.append(
                {
                    "is_duplicate": feedback.corrected_value.get("is_duplicate"),
                    "duplicate_type": feedback.corrected_value.get("duplicate_type"),
                    "confidence": feedback.confidence,
                }
            )
        else:
            labels.append(
                {
                    "corrected_value": feedback.corrected_value,
                    "confidence": feedback.confidence,
                }
            )

    return {"features": features, "labels": labels, "count": len(features)}


# ── Retraining Orchestration ──────────────────────────────────────────────

def check_and_initiate_retraining(tenant):
    """Check if enough feedback exists and initiate retraining pipeline.

    This is a wrapper that checks eligibility and returns status.
    Actual model training is handled separately (e.g., via Celery beat).

    Returns dict with retraining eligibility status.
    """
    eligibility = can_retrain_model(tenant, settings.MIN_FEEDBACK_FOR_RETRAIN)

    if eligibility["eligible"]:
        dataset = get_retraining_dataset(tenant)
        return {
            "eligible": True,
            "feedback_count": eligibility["count"],
            "dataset_size": dataset["count"],
            "message": f"Eligible for retraining with {dataset['count']} feedback items",
            "dataset_summary": {
                "gl_code_corrections": sum(
                    1
                    for f in dataset["features"]
                    # Count GL-related features
                ),
                "duplicate_decisions": sum(
                    1
                    for f in dataset["features"]
                    # Count duplicate-related features
                ),
            },
        }
    else:
        return {
            "eligible": False,
            "feedback_count": eligibility["count"],
            "required": eligibility["required"],
            "message": f"Need {eligibility['required'] - eligibility['count']} more approved feedback items",
        }


# ── Settings ───────────────────────────────────────────────────────────────

# Minimum approved feedback items required before model retraining can be triggered
# This is intentionally low to allow incremental improvement, but high enough
# to prevent retraining on tiny datasets
MIN_FEEDBACK_FOR_RETRAIN = getattr(settings, "MIN_FEEDBACK_FOR_RETRAIN", 20)