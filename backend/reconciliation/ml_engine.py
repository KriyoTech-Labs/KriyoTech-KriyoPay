"""Independent ML service layer for match ranking.

Training is an explicit, operator-triggered background operation. Request
handlers may only load a versioned artifact and score candidates. When no
trained model is active, the engine returns a clearly labelled deterministic
evidence score -- never a claimed probability.
"""

import os
from datetime import datetime, timezone as dt_timezone
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .feature_extraction import FEATURE_NAMES, extract_features

try:  # Optional deployment extra.
    import joblib
    from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import confusion_matrix, precision_recall_fscore_support
    from sklearn.model_selection import train_test_split

    SKLEARN_AVAILABLE = True
except ImportError:  # pragma: no cover - depends on deployment extras
    joblib = None
    SKLEARN_AVAILABLE = False


MODEL_DIRNAME = 'reconciliation_models'


def _artifact_directory():
    root = getattr(settings, 'PRIVATE_MEDIA_ROOT', None) or getattr(settings, 'MEDIA_ROOT', None)
    if not root:
        root = os.path.join(settings.BASE_DIR, 'private_media')
    path = os.path.join(str(root), MODEL_DIRNAME)
    os.makedirs(path, exist_ok=True)
    return path


def _active_model(tenant):
    from .models import MLModelVersion

    return (
        MLModelVersion.objects.filter(tenant=tenant, status=MLModelVersion.Status.ACTIVE)
        .order_by('-trained_at', '-created_at')
        .first()
    )


def _model_payload(row):
    return {
        'id': str(row.id),
        'version_label': row.version_label,
        'algorithm': row.algorithm,
        'status': row.status,
        'features': row.features,
        'metrics': row.metrics,
        'training_samples': row.training_samples,
        'trained_at': row.trained_at,
        'is_probability': bool(row.artifact_path and SKLEARN_AVAILABLE),
    }


def list_models(tenant):
    from .models import MLModelVersion

    return [_model_payload(row) for row in MLModelVersion.objects.filter(tenant=tenant).order_by('-created_at')[:50]]


def score_candidate(invoice, candidate, tenant=None):
    """Return an explainable score for one candidate pair.

    The caller decides whether the score is actionable; this function never
    changes invoice, match, or approval state.
    """

    tenant = tenant or invoice.tenant
    features = extract_features(invoice, candidate)
    model = _active_model(tenant)
    if model and model.artifact_path and SKLEARN_AVAILABLE:
        try:
            artifact = joblib.load(model.artifact_path)
            estimator = artifact['estimator']
            feature_names = artifact.get('features', FEATURE_NAMES)
            vector = [[float(features.get(name, 0.0)) for name in feature_names]]
            probability = float(estimator.predict_proba(vector)[0][1])
            explanation = _explain(estimator, feature_names, features)
            return {
                'score': round(probability, 4),
                'probability': True,
                'source': 'ML',
                'model_version_id': str(model.id),
                'explanation': explanation,
                'features': features,
            }
        except Exception:
            # A corrupt/expired artifact must fail closed to evidence scoring;
            # it must never block reconciliation or invent a probability.
            pass

    score = (
        0.25 * features['vendor_name_similarity']
        + 0.15 * features['gstin_match']
        + 0.25 * features['invoice_number_similarity']
        + 0.10 * features['purchase_order_similarity']
        + 0.10 * (1 - features['amount_difference_ratio'])
        + 0.05 * (1 - features['quantity_difference_ratio'])
        + 0.05 * (1 - features['unit_price_difference_ratio'])
        + 0.05 * features['historical_match_rate']
    )
    explanation = [
        {'feature': name, 'value': round(features[name], 4)}
        for name in ('vendor_name_similarity', 'gstin_match', 'invoice_number_similarity', 'amount_difference_ratio')
    ]
    return {
        'score': round(score, 4),
        'probability': False,
        'source': 'RULE_FALLBACK',
        'model_version_id': None,
        'explanation': explanation,
        'features': features,
        'warning': 'No trained model is active. This is deterministic evidence, not a probability.',
    }


def _explain(estimator, feature_names, features):
    try:
        if hasattr(estimator, 'coef_'):
            weights = list(estimator.coef_[0])
        elif hasattr(estimator, 'feature_importances_'):
            weights = list(estimator.feature_importances_)
        else:
            return []
    except Exception:
        return []
    ranked = sorted(
        zip(feature_names, weights), key=lambda item: abs(item[1]), reverse=True
    )[:5]
    return [
        {'feature': name, 'weight': round(float(weight), 4), 'value': round(float(features.get(name, 0.0)), 4)}
        for name, weight in ranked
    ]


@transaction.atomic
def activate_model(model_version, actor=None):
    from .models import MLModelVersion

    if model_version.status != MLModelVersion.Status.TRAINING:
        raise ValueError('Only a trained model version can be activated.')
    MLModelVersion.objects.filter(tenant_id=model_version.tenant_id, status=MLModelVersion.Status.ACTIVE).update(
        status=MLModelVersion.Status.ARCHIVED
    )
    model_version.status = MLModelVersion.Status.ACTIVE
    model_version.save(update_fields=['status'])
    return model_version


@transaction.atomic
def archive_model(model_version):
    model_version.status = MLModelVersion.Status.ARCHIVED
    model_version.save(update_fields=['status'])
    return model_version


def train_model(tenant, actor=None, algorithm=None, minimum_samples=20, notes='', limit=20000):
    """Train and evaluate a versioned model from recorded human feedback."""

    from .models import MLMatchFeedback, MLModelVersion

    if not SKLEARN_AVAILABLE:
        raise RuntimeError(
            'Scikit-learn is not installed on this worker. Install reconciliation ML dependencies before training.'
        )
    rows = list(
        MLMatchFeedback.objects.filter(tenant=tenant)
        .select_related('invoice', 'invoice__vendor')
        .order_by('created_at')[:limit]
    )
    if len(rows) < minimum_samples:
        raise ValueError(
            f'At least {minimum_samples} reviewed examples are required; {len(rows)} are available.'
        )
    approved = [row for row in rows if row.label == MLMatchFeedback.Label.APPROVED]
    rejected = [row for row in rows if row.label == MLMatchFeedback.Label.REJECTED]
    if not approved or not rejected:
        raise ValueError('Training requires both approved and rejected examples.')

    samples, labels = [], []
    for row in rows:
        candidate = row.candidate
        if candidate is None:
            continue
        candidate_model = None
        if candidate.candidate_type == 'INVOICE':
            from invoices.models import Invoice

            candidate_model = Invoice.objects.filter(id=candidate.candidate_id, tenant=tenant).first()
        if candidate_model is None:
            continue
        features = extract_features(row.invoice, candidate_model)
        samples.append([float(features.get(name, 0.0)) for name in FEATURE_NAMES])
        labels.append(1 if row.label == MLMatchFeedback.Label.APPROVED else 0)

    if len(samples) < minimum_samples:
        raise ValueError('Not enough feedback records have a reviewable candidate.')

    try:
        x_train, x_test, y_train, y_test = train_test_split(
            samples, labels, test_size=0.2, random_state=42, stratify=labels
        )
    except ValueError:
        x_train, x_test, y_train, y_test = train_test_split(samples, labels, test_size=0.2, random_state=42)

    estimators = {
        'LogisticRegression': LogisticRegression(max_iter=1000, random_state=42),
        'RandomForest': RandomForestClassifier(n_estimators=100, random_state=42, class_weight='balanced'),
        'GradientBoosting': GradientBoostingClassifier(random_state=42),
    }
    if algorithm and algorithm not in estimators:
        raise ValueError(f'Unsupported algorithm: {algorithm}')
    candidates = {algorithm: estimators[algorithm]} if algorithm else estimators

    best_name, best_estimator, best_f1 = None, None, -1.0
    best_metrics = {}
    for name, estimator in candidates.items():
        estimator.fit(x_train, y_train)
        prediction = estimator.predict(x_test)
        precision, recall, f1, _ = precision_recall_fscore_support(
            y_test, prediction, average='binary', zero_division=0
        )
        matrix = confusion_matrix(y_test, prediction, labels=[0, 1])
        false_positive = int(matrix[0][1]) if matrix.shape == (2, 2) else 0
        false_negative = int(matrix[1][0]) if matrix.shape == (2, 2) else 0
        metrics = {
            'precision': round(float(precision), 4),
            'recall': round(float(recall), 4),
            'f1': round(float(f1), 4),
            'false_positive_rate': round(false_positive / max(1, len(y_test)), 4),
            'false_negative_rate': round(false_negative / max(1, len(y_test)), 4),
            'auto_match_accuracy': round(float(sum(p == a for p, a in zip(prediction, y_test)) / len(y_test)), 4),
            'test_samples': len(y_test),
        }
        if metrics['f1'] > best_f1:
            best_name, best_estimator, best_f1, best_metrics = name, estimator, metrics['f1'], metrics

    # Refit on all authorized feedback before persisting.
    best_estimator.fit(samples, labels)
    stamp = datetime.now(dt_timezone.utc).strftime('%Y%m%d%H%M%S')
    version_label = f'v-{stamp}'
    path = os.path.join(_artifact_directory(), f'{tenant.pk}-{version_label}.joblib')
    joblib.dump({'estimator': best_estimator, 'features': FEATURE_NAMES, 'version': version_label}, path)

    version = MLModelVersion.objects.create(
        tenant=tenant,
        version_label=version_label,
        algorithm=best_name,
        features=FEATURE_NAMES,
        metrics=best_metrics,
        artifact_path=path,
        status=MLModelVersion.Status.TRAINING,
        training_samples=len(samples),
        trained_at=timezone.now(),
        created_by=actor,
        notes=notes[:2000],
    )
    return version
