import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class AdminStaff(models.Model):
    class Role(models.TextChoices):
        SUPER_ADMIN = 'SUPER_ADMIN', 'Super admin'
        ADMIN = 'ADMIN', 'Admin'
        SUPPORT = 'SUPPORT', 'Support'
        BILLING_ADMIN = 'BILLING_ADMIN', 'Billing admin'
        READ_ONLY = 'READ_ONLY', 'Read only'

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='admin_staff_profile')
    role = models.CharField(max_length=20, choices=Role.choices)
    is_active = models.BooleanField(default=True)
    mfa_enabled = models.BooleanField(default=False)
    mfa_secret = models.CharField(max_length=255, blank=True, null=True, help_text='Encrypted TOTP secret')
    mfa_enforced = models.BooleanField(default=True)  # Enforce MFA by default for all admin staff
    mfa_last_verified_at = models.DateTimeField(null=True, blank=True)
    session_version = models.PositiveBigIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.user.email} ({self.role})'


class SavedCompanyView(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    staff = models.ForeignKey(AdminStaff, on_delete=models.CASCADE, related_name='saved_company_views')
    name = models.CharField(max_length=60)
    filters = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name', 'created_at']
        constraints = [models.UniqueConstraint(fields=['staff', 'name'], name='uniq_staff_saved_company_view')]


class CompanyNote(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='admin_company_notes')
    body = models.TextField(max_length=2000)
    follow_up_date = models.DateField(null=True, blank=True, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='admin_company_notes'
    )
    completed_at = models.DateTimeField(null=True, blank=True)
    completed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='completed_admin_company_notes'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-pk']
        indexes = [models.Index(fields=['tenant', 'completed_at', 'follow_up_date'])]


class AdminMFAChallenge(models.Model):
    """Single-use password-authenticated credential, never an API session."""

    token_hash = models.CharField(max_length=64, unique=True)
    staff = models.ForeignKey(AdminStaff, on_delete=models.CASCADE)
    mode = models.CharField(max_length=8, choices=[('setup', 'Setup'), ('auth', 'Verify')])
    credential_fingerprint = models.CharField(max_length=64)
    setup_secret = models.CharField(max_length=255, blank=True)
    expires_at = models.DateTimeField(db_index=True)
    consumed_at = models.DateTimeField(null=True, blank=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)


class Plan(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=80, unique=True)
    slug = models.SlugField(max_length=80, unique=True)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    is_public = models.BooleanField(default=True)
    monthly_price = models.PositiveBigIntegerField(null=True, blank=True, help_text="Amount in paise per month")
    quarterly_price = models.PositiveBigIntegerField(null=True, blank=True, help_text="Amount in paise for 3 months (5% off)")
    semi_annual_price = models.PositiveBigIntegerField(null=True, blank=True, help_text="Amount in paise for 6 months (10% off)")
    annual_price = models.PositiveBigIntegerField(null=True, blank=True, help_text="Amount in paise for 12 months (17% off = 10 months equivalent)")
    currency = models.CharField(max_length=3, default="INR")
    invoice_limit = models.PositiveIntegerField(null=True, blank=True)
    user_limit = models.PositiveIntegerField(null=True, blank=True)
    storage_limit_mb = models.PositiveIntegerField(null=True, blank=True)
    ai_extraction_limit = models.PositiveIntegerField(null=True, blank=True)
    trial_days = models.PositiveSmallIntegerField(default=0)
    sort_order = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class KriyoProduct(models.TextChoices):
    BILL = "kriyobill", "KriyoBill"
    ROUTE = "kriyoroute", "KriyoRoute"
    VERIFY = "kriyoverify", "KriyoVerify"
    BUDGET = "kriyobudget", "KriyoBudget"
    COLLECT = "kriyocollect", "KriyoCollect"
    CRM = "kriyocrm", "KriyoCRM"


class PlanProductAccess(models.Model):
    plan = models.ForeignKey(Plan, on_delete=models.CASCADE, related_name="product_access")
    product = models.CharField(max_length=16, choices=KriyoProduct.choices)
    enabled = models.BooleanField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=["plan", "product"], name="unique_plan_product_access")]


class CompanyProductAccess(models.Model):
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.CASCADE, related_name="product_access")
    product = models.CharField(max_length=16, choices=KriyoProduct.choices)
    enabled = models.BooleanField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=["tenant", "product"], name="unique_company_product_access")]


class Feature(models.Model):
    key = models.SlugField(max_length=80, unique=True)
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    sort_order = models.PositiveSmallIntegerField(default=0)
    solution_name = models.CharField(max_length=80, blank=True)
    monthly_price = models.PositiveBigIntegerField(
        null=True, blank=True, help_text='Catalog price in paise; null means not priced'
    )
    price_basis = models.CharField(
        max_length=20,
        choices=[('COMPANY', 'Per company / month'), ('VEHICLE', 'Per vehicle / month')],
        default='COMPANY',
    )


class FeatureFlag(models.Model):
    """Feature flag with rollout targeting and audit trail."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    feature = models.OneToOneField(Feature, on_delete=models.CASCADE, related_name="feature_flag")
    enabled = models.BooleanField(default=False)
    rollout_percentage = models.PositiveSmallIntegerField(default=0, help_text="0-100 percentage rollout")
    target_plans = models.JSONField(default=list, blank=True, help_text="Plan slugs this flag applies to; empty = all plans")
    target_companies = models.ManyToManyField("tenants.Tenant", blank=True, related_name="feature_flags", help_text="Specific companies; empty = all companies")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="created_feature_flags")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.feature.key} ({'enabled' if self.enabled else 'disabled'})"


class FeatureFlagAudit(models.Model):
    """Audit trail for feature flag changes."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    feature_flag = models.ForeignKey(FeatureFlag, on_delete=models.CASCADE, related_name="audit_log")
    changed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    action = models.CharField(max_length=50, choices=[
        ("CREATED", "Created"),
        ("ENABLED", "Enabled"),
        ("DISABLED", "Disabled"),
        ("ROLLOUT_CHANGED", "Rollout percentage changed"),
        ("TARGETING_CHANGED", "Targeting rules changed"),
        ("DELETED", "Deleted"),
    ])
    before = models.JSONField(default=dict, blank=True)
    after = models.JSONField(default=dict, blank=True)
    reason = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.feature_flag.feature.key} - {self.action}"


class PlanFeature(models.Model):
    plan = models.ForeignKey(Plan, on_delete=models.CASCADE, related_name='feature_entitlements')
    feature = models.ForeignKey(Feature, on_delete=models.CASCADE, related_name='plan_entitlements')
    enabled = models.BooleanField(default=False)
    limit_value = models.PositiveIntegerField(null=True, blank=True)
    limit_period = models.CharField(max_length=20, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['plan', 'feature'], name='uniq_admin_plan_feature')]


class Subscription(models.Model):
    class Status(models.TextChoices):
        ONBOARDING = 'ONBOARDING', 'Onboarding'
        TRIAL = 'TRIAL', 'Trial'
        ACTIVE = 'ACTIVE', 'Active'
        PAST_DUE = 'PAST_DUE', 'Past due'
        GRACE_PERIOD = 'GRACE_PERIOD', 'Grace period'
        SUSPENDED = 'SUSPENDED', 'Suspended'
        CANCELLED = 'CANCELLED', 'Cancelled'
        CHURNED = 'CHURNED', 'Churned'

    class Cycle(models.TextChoices):
        MONTHLY = "MONTHLY", "Monthly"
        QUARTERLY = "QUARTERLY", "Quarterly (3 months)"
        SEMI_ANNUAL = "SEMI_ANNUAL", "Semi-Annual (6 months)"
        ANNUAL = "ANNUAL", "Annual (12 months)"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='admin_subscriptions')
    plan = models.ForeignKey(Plan, on_delete=models.PROTECT, related_name='subscriptions')
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.TRIAL)
    billing_cycle = models.CharField(max_length=12, choices=Cycle.choices, default=Cycle.MONTHLY)
    starts_at = models.DateTimeField(default=timezone.now)
    current_period_end = models.DateTimeField(null=True, blank=True)
    next_billing_at = models.DateTimeField(null=True, blank=True)
    trial_ends_at = models.DateTimeField(null=True, blank=True)
    grace_ends_at = models.DateTimeField(null=True, blank=True)
    auto_renew = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class TenantFeatureOverride(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='feature_overrides')
    feature = models.ForeignKey(Feature, on_delete=models.CASCADE, related_name='tenant_overrides')
    enabled = models.BooleanField(default=True)
    limit_value = models.PositiveIntegerField(null=True, blank=True)
    reason = models.CharField(max_length=500)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']


class TenantUsage(models.Model):
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='admin_usage')
    period_start = models.DateField()
    period_end = models.DateField()
    metric = models.SlugField(max_length=60)
    used_count = models.PositiveBigIntegerField(default=0)
    limit_value = models.PositiveBigIntegerField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'period_start', 'metric'], name='uniq_tenant_usage_period_metric')
        ]


def default_kriyohr_plan_catalog():
    core = ['employee_management', 'attendance_tracking', 'leave_management', 'payroll_processing', 'hr_reports', 'employee_self_service']
    growth = core + ['onboarding', 'offboarding', 'compensation_management', 'performance_review']
    return [
        {'code': 'starter', 'name': 'Starter', 'description': 'Core HR for teams up to 500 employees; ₹1,499/month includes 25 employees, then ₹45 per additional employee. Support reply in 1 business day.', 'max_employees': 500, 'active': True,
         'included_features': core, 'monthly_base': 149900, 'included_employees': 25, 'additional_employee_price': 4500,
         'monthly_price': 149900, 'quarterly_price': 449700, 'semi_annual_price': 899400, 'annual_price': 1499000},
        {'code': 'growth', 'name': 'Growth', 'description': 'Expanded HR operations for teams up to 500; ₹2,999/month includes 25 employees, then ₹75 per additional employee. Support reply in 8 hours.', 'max_employees': 500, 'active': True,
         'included_features': growth, 'monthly_base': 299900, 'included_employees': 25, 'additional_employee_price': 7500,
         'monthly_price': 299900, 'quarterly_price': 899700, 'semi_annual_price': 1799400, 'annual_price': 2999000},
        {'code': 'pro', 'name': 'Pro', 'description': 'Complete HR suite and KriyoConnect integration for teams up to 500; ₹4,999/month includes 25 employees, then ₹110 per additional employee. Support reply in 4 hours.', 'max_employees': 500, 'active': True,
         'included_features': growth + ['recruitment_management'], 'monthly_base': 499900, 'included_employees': 25, 'additional_employee_price': 11000,
         'monthly_price': 499900, 'quarterly_price': 1499700, 'semi_annual_price': 2999400, 'annual_price': 4999000},
    ]


class KriyoHRPrice(models.Model):
    """Standalone KriyoHR product price, separate from Connect plan prices."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    monthly_price = models.PositiveBigIntegerField(null=True, blank=True, help_text='INR paise per month')
    quarterly_price = models.PositiveBigIntegerField(null=True, blank=True, help_text='INR paise for 3 months')
    semi_annual_price = models.PositiveBigIntegerField(null=True, blank=True, help_text='INR paise for 6 months')
    annual_price = models.PositiveBigIntegerField(null=True, blank=True, help_text='INR paise for 12 months')
    plan_catalog = models.JSONField(default=default_kriyohr_plan_catalog, blank=True)
    currency = models.CharField(max_length=3, default='INR')
    active = models.BooleanField(default=True)
    revision = models.PositiveIntegerField(default=1)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    updated_at = models.DateTimeField(auto_now=True)


class KriyoHRSubscription(models.Model):
    """Independent HR product lifecycle; never used as the Connect base plan."""
    class Status(models.TextChoices):
        ONBOARDING = 'ONBOARDING', 'Awaiting payment'
        TRIAL = 'TRIAL', 'Trial'
        ACTIVE = 'ACTIVE', 'Active'
        PAST_DUE = 'PAST_DUE', 'Past due'
        GRACE_PERIOD = 'GRACE_PERIOD', 'Grace period'
        SUSPENDED = 'SUSPENDED', 'Suspended'
        CANCELLED = 'CANCELLED', 'Cancelled'
        EXPIRED = 'EXPIRED', 'Expired'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='kriyohr_subscriptions')
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ONBOARDING)
    billing_cycle = models.CharField(max_length=12, choices=Subscription.Cycle.choices, default=Subscription.Cycle.MONTHLY)
    currency = models.CharField(max_length=3, default='INR')
    price_amount = models.PositiveBigIntegerField(null=True, blank=True, help_text='Price snapshot in paise')
    price_revision = models.PositiveIntegerField(null=True, blank=True)
    plan_code = models.SlugField(max_length=30, blank=True)
    plan_name = models.CharField(max_length=80, blank=True)
    employee_limit = models.PositiveIntegerField(null=True, blank=True)
    starts_at = models.DateTimeField(null=True, blank=True)
    current_period_end = models.DateTimeField(null=True, blank=True)
    next_billing_at = models.DateTimeField(null=True, blank=True)
    trial_ends_at = models.DateTimeField(null=True, blank=True)
    grace_ends_at = models.DateTimeField(null=True, blank=True)
    grant_reason = models.CharField(max_length=500, blank=True)
    granted_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='kriyohr_grants')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['tenant'], name='uniq_kriyohr_subscription_per_tenant')]


class Payment(models.Model):
    class Status(models.TextChoices):
        CREATED = 'CREATED', 'Created'
        PENDING = 'PENDING', 'Pending'
        PAID = 'PAID', 'Paid'
        FAILED = 'FAILED', 'Failed'
        PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED', 'Partially refunded'
        REFUNDED = 'REFUNDED', 'Refunded'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.PROTECT, related_name='admin_payments')
    subscription = models.ForeignKey(
        Subscription, null=True, blank=True, on_delete=models.SET_NULL, related_name='payments'
    )
    kriyohr_subscription = models.ForeignKey(
        KriyoHRSubscription, null=True, blank=True, on_delete=models.SET_NULL, related_name='payments'
    )
    kriyohr_plan_code = models.SlugField(max_length=30, blank=True)
    kriyohr_plan_name = models.CharField(max_length=80, blank=True)
    kriyohr_employee_limit = models.PositiveIntegerField(null=True, blank=True)
    kriyohr_price_revision = models.PositiveIntegerField(null=True, blank=True)
    razorpay_order_id = models.CharField(max_length=120, blank=True)
    razorpay_payment_id = models.CharField(max_length=120, blank=True)
    razorpay_signature = models.CharField(max_length=128, blank=True)
    offline_reference = models.CharField(max_length=120, blank=True)
    requested_plan = models.ForeignKey(Plan, null=True, blank=True, on_delete=models.SET_NULL, related_name='payments')
    billing_cycle = models.CharField(
        max_length=12, choices=Subscription.Cycle.choices, default=Subscription.Cycle.MONTHLY
    )
    amount = models.PositiveBigIntegerField(help_text='Amount in paise')
    currency = models.CharField(max_length=3, default='INR')
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.PENDING)
    payment_method = models.CharField(max_length=30, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    failure_reason = models.CharField(max_length=500, blank=True)
    raw_webhook_payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class BillingInvoice(models.Model):
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        ISSUED = 'ISSUED', 'Issued'
        PAYMENT_PENDING = 'PAYMENT_PENDING', 'Payment pending'
        PAID = 'PAID', 'Paid'
        OVERDUE = 'OVERDUE', 'Overdue'
        CANCELLED = 'CANCELLED', 'Cancelled'
        REFUNDED = 'REFUNDED', 'Refunded'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.PROTECT, related_name='billing_invoices')
    subscription = models.ForeignKey(Subscription, null=True, blank=True, on_delete=models.SET_NULL)
    invoice_number = models.CharField(max_length=40, unique=True)
    plan_name = models.CharField(max_length=80)
    billing_period_start = models.DateField()
    billing_period_end = models.DateField()
    base_amount = models.PositiveBigIntegerField(default=0)
    discount_amount = models.PositiveBigIntegerField(default=0)
    tax_amount = models.PositiveBigIntegerField(default=0)
    total_amount = models.PositiveBigIntegerField(default=0)
    currency = models.CharField(max_length=3, default='INR')
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ISSUED)
    due_date = models.DateField(null=True, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Coupon(models.Model):
    """Discount coupon for billing invoices."""
    class DiscountType(models.TextChoices):
        PERCENTAGE = "PERCENTAGE", "Percentage"
        FIXED = "FIXED", "Fixed Amount"
        TRIAL_EXTENSION = "TRIAL_EXTENSION", "Trial Extension"

    class AppliesTo(models.TextChoices):
        ALL = "ALL", "All Plans"
        SPECIFIC_PLANS = "SPECIFIC_PLANS", "Specific Plans"
        SPECIFIC_TENANTS = "SPECIFIC_TENANTS", "Specific Companies"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=50, unique=True, help_text="Coupon code (e.g., 'LAUNCH50')")
    name = models.CharField(max_length=120, help_text="Internal name for this coupon")
    description = models.TextField(blank=True)
    discount_type = models.CharField(max_length=20, choices=DiscountType.choices)
    value = models.PositiveBigIntegerField(help_text="Discount value (percentage 1-100 or fixed amount in paise)")
    applies_to = models.CharField(max_length=20, choices=AppliesTo.choices, default=AppliesTo.ALL)
    target_plans = models.JSONField(default=list, blank=True, help_text="Plan slugs when applies_to is SPECIFIC_PLANS")
    target_tenant_ids = models.JSONField(default=list, blank=True, help_text="Company UUIDs when applies_to is SPECIFIC_TENANTS")
    max_uses = models.PositiveIntegerField(null=True, blank=True, help_text="Maximum total uses; null = unlimited")
    max_uses_per_tenant = models.PositiveIntegerField(default=1, help_text="Max uses per company")
    valid_from = models.DateTimeField(default=timezone.now)
    valid_until = models.DateTimeField(null=True, blank=True, help_text="Optional expiration")
    min_invoice_amount = models.PositiveBigIntegerField(default=0, help_text="Minimum invoice amount in paise to apply coupon")
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="created_coupons")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.code} ({self.get_discount_type_display()})"

    def is_valid(self, tenant=None, plan=None, invoice_amount=0):
        if not self.is_active:
            return False
        if timezone.now() < self.valid_from:
            return False
        if self.valid_until and timezone.now() > self.valid_until:
            return False
        if self.max_uses and self.usage_count >= self.max_uses:
            return False
        if invoice_amount < self.min_invoice_amount:
            return False
        if self.applies_to == self.AppliesTo.SPECIFIC_PLANS and plan and plan.slug not in self.target_plans:
            return False
        if self.applies_to == self.AppliesTo.SPECIFIC_TENANTS and tenant and str(tenant.id) not in self.target_tenant_ids:
            return False
        return True

    def calculate_discount(self, amount):
        if self.discount_type == self.DiscountType.PERCENTAGE:
            return min((amount * self.value) // 100, amount)
        elif self.discount_type == self.DiscountType.FIXED:
            return min(self.value, amount)
        return 0

    @property
    def usage_count(self):
        return self.usages.count()


class CouponUsage(models.Model):
    """Track coupon usage per tenant."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    coupon = models.ForeignKey(Coupon, on_delete=models.CASCADE, related_name="usages")
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.CASCADE, related_name="coupon_usages")
    invoice = models.ForeignKey("BillingInvoice", null=True, blank=True, on_delete=models.SET_NULL, related_name="coupon_usages")
    discount_amount = models.PositiveBigIntegerField()
    used_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-used_at"]
        indexes = [
            models.Index(fields=["coupon", "tenant"]),
        ]


class CouponAudit(models.Model):
    """Audit trail for coupon changes."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    coupon = models.ForeignKey(Coupon, on_delete=models.CASCADE, related_name="audit_log")
    changed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    action = models.CharField(max_length=50, choices=[
        ("CREATED", "Created"),
        ("ENABLED", "Enabled"),
        ("DISABLED", "Disabled"),
        ("UPDATED", "Updated"),
        ("DELETED", "Deleted"),
        ("USAGE", "Used"),
    ])
    before = models.JSONField(default=dict, blank=True)
    after = models.JSONField(default=dict, blank=True)
    reason = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class AdminAuditLog(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='admin_audit_events'
    )
    actor_role = models.CharField(max_length=20, blank=True)
    action = models.CharField(max_length=100)
    tenant = models.ForeignKey(
        'tenants.Tenant', null=True, blank=True, on_delete=models.SET_NULL, related_name='admin_audit_events'
    )
    object_type = models.CharField(max_length=80, blank=True)
    object_id = models.CharField(max_length=80, blank=True)
    reason = models.CharField(max_length=500, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at']

    def save(self, *args, **kwargs):
        if self.pk and type(self).objects.filter(pk=self.pk).exists():
            raise ValueError('Admin audit records are append-only')
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValueError('Admin audit records are append-only')


class RazorpayWebhookEvent(models.Model):
    class Status(models.TextChoices):
        RECEIVED = 'RECEIVED', 'Received'
        PROCESSING = 'PROCESSING', 'Processing'
        PROCESSED = 'PROCESSED', 'Processed'
        FAILED = 'FAILED', 'Failed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event_id = models.CharField(max_length=160, unique=True)
    event_type = models.CharField(max_length=80)
    payload = models.JSONField(default=dict)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.RECEIVED)
    attempt_count = models.PositiveSmallIntegerField(default=0)
    error_message = models.CharField(max_length=500, blank=True)
    received_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-received_at']

    publish_count = models.PositiveSmallIntegerField(default=0)
    next_attempt_at = models.DateTimeField(null=True, blank=True, db_index=True)
    processing_token = models.UUIDField(null=True, blank=True)


class WebhookEndpoint(models.Model):
    """Registered outbound webhook endpoint for sending events to external systems."""
    class EventType(models.TextChoices):
        PAYMENT_CREATED = "payment.created", "Payment Created"
        PAYMENT_PAID = "payment.paid", "Payment Paid"
        PAYMENT_FAILED = "payment.failed", "Payment Failed"
        PAYMENT_REFUNDED = "payment.refunded", "Payment Refunded"
        SUBSCRIPTION_CREATED = "subscription.created", "Subscription Created"
        SUBSCRIPTION_ACTIVATED = "subscription.activated", "Subscription Activated"
        SUBSCRIPTION_SUSPENDED = "subscription.suspended", "Subscription Suspended"
        SUBSCRIPTION_CANCELLED = "subscription.cancelled", "Subscription Cancelled"
        SUBSCRIPTION_CHURNED = "subscription.churned", "Subscription Churned"
        INVOICE_CREATED = "invoice.created", "Invoice Created"
        INVOICE_PAID = "invoice.paid", "Invoice Paid"
        INVOICE_OVERDUE = "invoice.overdue", "Invoice Overdue"
        COMPANY_CREATED = "company.created", "Company Created"
        COMPANY_SUSPENDED = "company.suspended", "Company Suspended"
        ALL = "all", "All Events"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120, help_text="Human-readable name for this webhook endpoint")
    url = models.URLField(max_length=500, help_text="Target URL to receive webhook payloads")
    secret = models.CharField(max_length=128, help_text="Signing secret for payload verification (HMAC-SHA256)")
    event_types = models.JSONField(default=list, help_text="List of event types to subscribe to; empty = all")
    is_active = models.BooleanField(default=True)
    is_test_mode = models.BooleanField(default=False, help_text="If true, sends test payloads only")
    headers = models.JSONField(default=dict, blank=True, help_text="Additional headers to include")
    timeout_seconds = models.PositiveSmallIntegerField(default=10, help_text="Request timeout in seconds")
    max_retries = models.PositiveSmallIntegerField(default=3, help_text="Maximum retry attempts for failed deliveries")
    retry_backoff_seconds = models.PositiveSmallIntegerField(default=60, help_text="Base backoff seconds between retries (exponential)")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="created_webhooks")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.name} ({'active' if self.is_active else 'inactive'})"


class WebhookDelivery(models.Model):
    """Delivery attempt log for webhook endpoints."""
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        SENT = "SENT", "Sent"
        SUCCESS = "SUCCESS", "Success"
        FAILED = "FAILED", "Failed"
        EXHAUSTED = "EXHAUSTED", "Exhausted (retries exhausted)"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    webhook = models.ForeignKey(WebhookEndpoint, on_delete=models.CASCADE, related_name="deliveries")
    event_type = models.CharField(max_length=80)
    payload = models.JSONField(default=dict)
    attempt = models.PositiveSmallIntegerField(default=1)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    response_status = models.PositiveSmallIntegerField(null=True, blank=True)
    response_body = models.TextField(blank=True)
    error_message = models.CharField(max_length=500, blank=True)
    duration_ms = models.PositiveIntegerField(null=True, blank=True)
    requested_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    next_retry_at = models.DateTimeField(null=True, blank=True, db_index=True)

    class Meta:
        ordering = ["-requested_at"]
        indexes = [
            models.Index(fields=["webhook", "status", "next_retry_at"]),
        ]

    def __str__(self):
        return f"{self.webhook.name} - {self.event_type} - {self.status}"


class WebhookEndpointAudit(models.Model):
    """Audit trail for webhook endpoint changes."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    webhook = models.ForeignKey(WebhookEndpoint, on_delete=models.CASCADE, related_name="audit_log")
    changed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    action = models.CharField(max_length=50, choices=[
        ("CREATED", "Created"),
        ("ENABLED", "Enabled"),
        ("DISABLED", "Disabled"),
        ("UPDATED", "Updated"),
        ("DELETED", "Deleted"),
        ("SECRET_ROTATED", "Secret Rotated"),
    ])
    before = models.JSONField(default=dict, blank=True)
    after = models.JSONField(default=dict, blank=True)
    reason = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.webhook.name} - {self.action}"


class SystemHealthObservation(models.Model):
    service = models.CharField(max_length=32, primary_key=True)
    checked_at = models.DateTimeField()


class SystemHealthIncident(models.Model):
    service = models.CharField(max_length=32)
    started_at = models.DateTimeField(db_index=True)
    recovered_at = models.DateTimeField(null=True, blank=True)
    persistence_alerted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["service"], condition=models.Q(recovered_at__isnull=True),
                                    name="admin_health_one_open_per_service"),
        ]


class SystemHealthAlert(models.Model):
    class Kind(models.TextChoices):
        PERSISTING = "persisting", "Persisting"
        RECOVERED = "recovered", "Recovered"

    incident = models.ForeignKey(SystemHealthIncident, on_delete=models.CASCADE)
    recipient = models.ForeignKey(AdminStaff, on_delete=models.CASCADE)
    kind = models.CharField(max_length=12, choices=Kind.choices)
    created_at = models.DateTimeField()
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["incident", "recipient", "kind"], name="admin_health_alert_once"),
        ]


class PaymentRefund(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        PROCESSED = 'PROCESSED', 'Processed'
        FAILED = 'FAILED', 'Failed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.PROTECT, related_name='admin_refunds')
    payment = models.ForeignKey(Payment, on_delete=models.PROTECT, related_name='refunds')
    razorpay_refund_id = models.CharField(max_length=120, unique=True)
    amount = models.PositiveBigIntegerField(help_text='Amount in paise')
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    reason = models.CharField(max_length=500)
    raw_gateway_payload = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']


class RefundIntent(models.Model):
    class Status(models.TextChoices):
        RESERVED = 'RESERVED', 'Reserved'
        SUBMITTING = 'SUBMITTING', 'Submitting'
        UNKNOWN = 'UNKNOWN', 'Provider outcome unknown'
        PENDING = 'PENDING', 'Pending'
        PROCESSED = 'PROCESSED', 'Processed'
        FAILED = 'FAILED', 'Failed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    payment = models.ForeignKey(Payment, on_delete=models.PROTECT, related_name='refund_intents')
    request_key = models.UUIDField()
    requested_amount = models.PositiveBigIntegerField(null=True)
    amount = models.PositiveBigIntegerField()
    reason = models.CharField(max_length=500)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.RESERVED)
    refund = models.OneToOneField(PaymentRefund, null=True, blank=True, on_delete=models.PROTECT)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    attempted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['payment', 'request_key'], name='uniq_billing_refund_intent'),
            models.CheckConstraint(condition=models.Q(amount__gt=0), name='refund_intent_positive'),
        ]


class InvitationDelivery(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        PROCESSING = 'PROCESSING', 'Processing'
        SUBMITTED = 'SUBMITTED', 'Submitted to email provider'
        CONSOLE_ONLY = 'CONSOLE_ONLY', 'Console only'
        FAILED = 'FAILED', 'Failed'
        CANCELLED = 'CANCELLED', 'Cancelled'

    invitation = models.OneToOneField('accounts.Invitation', on_delete=models.CASCADE, related_name='delivery')
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING, db_index=True)
    encrypted_token = models.TextField(blank=True)
    attempt_count = models.PositiveSmallIntegerField(default=0)
    next_attempt_at = models.DateTimeField(default=timezone.now, db_index=True)
    processing_token = models.UUIDField(null=True, blank=True)
    error_message = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=["status", "next_attempt_at"])]


class APIKey(models.Model):
    """API key for programmatic access to the platform API."""
    class Scope(models.TextChoices):
        COMPANIES_READ = "companies:read", "Companies Read"
        COMPANIES_WRITE = "companies:write", "Companies Write"
        BILLING_READ = "billing:read", "Billing Read"
        BILLING_WRITE = "billing:write", "Billing Write"
        WEBHOOKS_READ = "webhooks:read", "Webhooks Read"
        WEBHOOKS_WRITE = "webhooks:write", "Webhooks Write"
        FEATURES_READ = "features:read", "Features Read"
        FEATURES_WRITE = "features:write", "Features Write"
        ANALYTICS_READ = "analytics:read", "Analytics Read"
        PAYMENTS_READ = "payments:read", "Payments Read"
        PAYMENTS_WRITE = "payments:write", "Payments Write"
        SUBSCRIPTIONS_READ = "subscriptions:read", "Subscriptions Read"
        SUBSCRIPTIONS_WRITE = "subscriptions:write", "Subscriptions Write"
        ALL = "all", "Full Access"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120, help_text="Human-readable name for this API key")
    key_prefix = models.CharField(max_length=12, help_text="Prefix for key identification (e.g., 'kriyo_live_')")
    key_hash = models.CharField(max_length=128, help_text="SHA256 hash of the full API key")
    scopes = models.JSONField(default=list, help_text="List of scope strings this key has access to")
    rate_limit_per_minute = models.PositiveIntegerField(default=60, help_text="Maximum requests per minute")
    ip_allowlist = models.JSONField(default=list, blank=True, help_text="List of allowed IP addresses/CIDRs; empty = all")
    expires_at = models.DateTimeField(null=True, blank=True, help_text="Optional expiration date")
    last_used_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="created_api_keys")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.name} ({self.key_prefix}...)"

    @property
    def is_active(self):
        if self.revoked_at:
            return False
        if self.expires_at and timezone.now() > self.expires_at:
            return False
        return True

    def record_usage(self, ip=None):
        self.last_used_at = timezone.now()
        self.save(update_fields=["last_used_at"])

    def check_rate_limit(self, current_minute_count):
        return current_minute_count < self.rate_limit_per_minute

    def check_ip_allowed(self, ip):
        if not self.ip_allowlist:
            return True
        return ip in self.ip_allowlist


class APIKeyAudit(models.Model):
    """Audit trail for API key changes."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    api_key = models.ForeignKey(APIKey, on_delete=models.CASCADE, related_name="audit_log")
    changed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    action = models.CharField(max_length=50, choices=[
        ("CREATED", "Created"),
        ("REVOKED", "Revoked"),
        ("ROTATED", "Rotated"),
        ("SCOPES_CHANGED", "Scopes Changed"),
        ("RATE_LIMIT_CHANGED", "Rate Limit Changed"),
        ("IP_ALLOWLIST_CHANGED", "IP Allowlist Changed"),
        ("DELETED", "Deleted"),
    ])
    before = models.JSONField(default=dict, blank=True)
    after = models.JSONField(default=dict, blank=True)
    reason = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.api_key.name} - {self.action}"


class Announcement(models.Model):
    """Platform-wide announcements from admin to companies/users."""
    class Audience(models.TextChoices):
        ALL = "ALL", "All Companies"
        ACTIVE = "ACTIVE", "Active Subscriptions"
        TRIAL = "TRIAL", "Trial Companies"
        PAST_DUE = "PAST_DUE", "Past Due Companies"
        SPECIFIC_PLANS = "SPECIFIC_PLANS", "Specific Plans"
        SPECIFIC_TENANTS = "SPECIFIC_TENANTS", "Specific Companies"
        ADMIN_STAFF = "ADMIN_STAFF", "Admin Staff"

    class Priority(models.TextChoices):
        INFO = "INFO", "Information"
        WARNING = "WARNING", "Warning"
        CRITICAL = "CRITICAL", "Critical"
        MAINTENANCE = "MAINTENANCE", "Maintenance"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=200)
    body = models.TextField(help_text="Markdown supported")
    audience = models.CharField(max_length=20, choices=Audience.choices, default=Audience.ALL)
    target_plans = models.JSONField(default=list, blank=True, help_text="Plan slugs when audience is SPECIFIC_PLANS")
    target_tenant_ids = models.JSONField(default=list, blank=True, help_text="Company UUIDs when audience is SPECIFIC_TENANTS")
    priority = models.CharField(max_length=12, choices=Priority.choices, default=Priority.INFO)
    is_active = models.BooleanField(default=True)
    publish_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(null=True, blank=True)
    action_url = models.URLField(max_length=500, blank=True, help_text="Optional CTA link")
    action_label = models.CharField(max_length=50, blank=True, help_text="CTA button text")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="created_announcements")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-publish_at"]

    def __str__(self):
        return self.title

    def is_published(self):
        return self.is_active and timezone.now() >= self.publish_at and (not self.expires_at or timezone.now() <= self.expires_at)

    def get_target_tenants(self):
        if self.audience == self.Audience.ALL:
            return Tenant.objects.filter(is_deleted=False)
        elif self.audience == self.Audience.ACTIVE:
            return Tenant.objects.filter(is_deleted=False, admin_subscriptions__status=Subscription.Status.ACTIVE).distinct()
        elif self.audience == self.Audience.TRIAL:
            return Tenant.objects.filter(is_deleted=False, admin_subscriptions__status=Subscription.Status.TRIAL).distinct()
        elif self.audience == self.Audience.PAST_DUE:
            return Tenant.objects.filter(is_deleted=False, admin_subscriptions__status__in=[Subscription.Status.PAST_DUE, Subscription.Status.GRACE_PERIOD]).distinct()
        elif self.audience == self.Audience.SPECIFIC_PLANS:
            return Tenant.objects.filter(is_deleted=False, admin_subscriptions__plan__slug__in=self.target_plans).distinct()
        elif self.audience == self.Audience.SPECIFIC_TENANTS:
            return Tenant.objects.filter(is_deleted=False, id__in=self.target_tenant_ids)
        elif self.audience == self.Audience.ADMIN_STAFF:
            return Tenant.objects.none()  # Handled separately
        return Tenant.objects.none()


class AnnouncementRead(models.Model):
    """Track which tenants/users have read an announcement."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    announcement = models.ForeignKey(Announcement, on_delete=models.CASCADE, related_name="reads")
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.CASCADE, related_name="announcement_reads")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="announcement_reads")
    read_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-read_at"]
        constraints = [
            models.UniqueConstraint(fields=["announcement", "tenant", "user"], name="uniq_announcement_read"),
        ]


class Notification(models.Model):
    """Individual notifications sent to specific tenants/users (e.g., billing alerts, feature updates)."""
    class Type(models.TextChoices):
        BILLING_ALERT = "BILLING_ALERT", "Billing Alert"
        PAYMENT_FAILED = "PAYMENT_FAILED", "Payment Failed"
        PAYMENT_RECEIVED = "PAYMENT_RECEIVED", "Payment Received"
        SUBSCRIPTION_CHANGE = "SUBSCRIPTION_CHANGE", "Subscription Change"
        TRIAL_ENDING = "TRIAL_ENDING", "Trial Ending"
        INVOICE_DUE = "INVOICE_DUE", "Invoice Due"
        FEATURE_UPDATE = "FEATURE_UPDATE", "Feature Update"
        MAINTENANCE = "MAINTENANCE", "Maintenance"
        SECURITY_ALERT = "SECURITY_ALERT", "Security Alert"
        CUSTOM = "CUSTOM", "Custom"

    class Priority(models.TextChoices):
        LOW = "LOW", "Low"
        NORMAL = "NORMAL", "Normal"
        HIGH = "HIGH", "High"
        URGENT = "URGENT", "Urgent"

    class Channel(models.TextChoices):
        IN_APP = "IN_APP", "In-App"
        EMAIL = "EMAIL", "Email"
        SMS = "SMS", "SMS"
        WHATSAPP = "WHATSAPP", "WhatsApp"
        PUSH = "PUSH", "Push"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.CASCADE, related_name="notifications")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE, related_name="notifications")
    type = models.CharField(max_length=24, choices=Type.choices)
    priority = models.CharField(max_length=12, choices=Priority.choices, default=Priority.NORMAL)
    channel = models.CharField(max_length=12, choices=Channel.choices, default=Channel.IN_APP)
    title = models.CharField(max_length=200)
    body = models.TextField()
    action_url = models.URLField(max_length=500, blank=True)
    action_label = models.CharField(max_length=50, blank=True)
    reference_id = models.CharField(max_length=100, blank=True, help_text="Related object ID (invoice, subscription, etc.)")
    reference_type = models.CharField(max_length=50, blank=True, help_text="Related object type (invoice, subscription, etc.)")
    is_read = models.BooleanField(default=False)
    read_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["tenant", "is_read", "created_at"]),
            models.Index(fields=["user", "is_read", "created_at"]),
        ]

    def __str__(self):
        return f"{self.get_type_display()}: {self.title}"

    def mark_read(self):
        if not self.is_read:
            self.is_read = True
            self.read_at = timezone.now()
            self.save(update_fields=["is_read", "read_at"])


class NotificationTemplate(models.Model):
    """Templates for creating notifications consistently."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100, unique=True)
    type = models.CharField(max_length=24, choices=Notification.Type.choices)
    priority = models.CharField(max_length=12, choices=Notification.Priority.choices, default=Notification.Priority.NORMAL)
    default_channel = models.CharField(max_length=12, choices=Notification.Channel.choices, default=Notification.Channel.IN_APP)
    subject_template = models.CharField(max_length=200, blank=True, help_text="For email/SMS subject")
    title_template = models.CharField(max_length=200, help_text="Jinja2 template for title")
    body_template = models.TextField(help_text="Jinja2 template for body")
    action_url_template = models.URLField(max_length=500, blank=True)
    action_label_template = models.CharField(max_length=50, blank=True)
    default_priority = models.CharField(max_length=12, choices=Notification.Priority.choices, default=Notification.Priority.NORMAL)
    default_channels = models.JSONField(default=list, help_text="List of channels: IN_APP, EMAIL, SMS, WHATSAPP, PUSH")
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="created_notification_templates")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    def render(self, context):
        from jinja2 import Template
        return {
            "title": Template(self.title_template).render(context),
            "body": Template(self.body_template).render(context),
            "action_url": Template(self.action_url_template).render(context) if self.action_url_template else "",
            "action_label": Template(self.action_label_template).render(context) if self.action_label_template else "",
        }




class FailedLoginAttempt(models.Model):
    """Track failed login attempts for security monitoring."""
    class FailureReason(models.TextChoices):
        INVALID_CREDENTIALS = "INVALID_CREDENTIALS", "Invalid credentials"
        MFA_REQUIRED = "MFA_REQUIRED", "MFA required but not configured"
        MFA_FAILED = "MFA_FAILED", "MFA verification failed"
        ACCOUNT_LOCKED = "ACCOUNT_LOCKED", "Account locked"
        ACCOUNT_INACTIVE = "ACCOUNT_INACTIVE", "Account inactive"
        NOT_STAFF = "NOT_STAFF", "Not an admin staff account"
        MFA_CHALLENGE_EXPIRED = "MFA_CHALLENGE_EXPIRED", "MFA challenge expired"
        MFA_CHALLENGE_INVALID = "MFA_CHALLENGE_INVALID", "MFA challenge invalid"
        RATE_LIMITED = "RATE_LIMITED", "Rate limited"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(max_length=254, db_index=True)
    ip_address = models.GenericIPAddressField(db_index=True)
    user_agent = models.TextField(blank=True)
    failure_reason = models.CharField(max_length=30, choices=FailureReason.choices)
    staff = models.ForeignKey(AdminStaff, on_delete=models.SET_NULL, null=True, blank=True, related_name="failed_login_attempts")
    mfa_challenge = models.ForeignKey("AdminMFAChallenge", on_delete=models.SET_NULL, null=True, blank=True, related_name="failed_attempts")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["email", "created_at"]),
            models.Index(fields=["ip_address", "created_at"]),
        ]

    def __str__(self):
        return f"{self.email} - {self.get_failure_reason_display()} at {self.created_at}"


class AdminSession(models.Model):
    """Track active admin sessions for security monitoring."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    staff = models.ForeignKey(AdminStaff, on_delete=models.CASCADE, related_name="sessions")
    session_key = models.CharField(max_length=64, db_index=True)
    ip_address = models.GenericIPAddressField()
    user_agent = models.TextField(blank=True)
    ip_country = models.CharField(max_length=2, blank=True)
    ip_city = models.CharField(max_length=100, blank=True)
    is_current = models.BooleanField(default=False)
    mfa_verified = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    last_activity_at = models.DateTimeField(auto_now=True)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoked_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="revoked_sessions")
    revoked_reason = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["staff", "created_at"]),
            models.Index(fields=["session_key"]),
        ]

    def __str__(self):
        return f"{self.staff.user.email} - {self.ip_address}"

    @property
    def is_active(self):
        return not self.revoked_at and timezone.now() < self.expires_at


class GDPRRequest(models.Model):
    """Track GDPR data subject requests (access, deletion, portability)."""
    class RequestType(models.TextChoices):
        ACCESS = "ACCESS", "Data Access Request"
        DELETION = "DELETION", "Data Deletion Request"
        PORTABILITY = "PORTABILITY", "Data Portability Request"
        RECTIFICATION = "RECTIFICATION", "Data Rectification Request"
        RESTRICTION = "RESTRICTION", "Processing Restriction Request"
        OBJECTION = "OBJECTION", "Objection to Processing"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        IN_PROGRESS = "IN_PROGRESS", "In Progress"
        COMPLETED = "COMPLETED", "Completed"
        REJECTED = "REJECTED", "Rejected"
        CANCELLED = "CANCELLED", "Cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.CASCADE, related_name="gdpr_requests")
    request_type = models.CharField(max_length=20, choices=RequestType.choices)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="gdpr_requests")
    assigned_to = models.ForeignKey(AdminStaff, on_delete=models.SET_NULL, null=True, blank=True, related_name="assigned_gdpr_requests")
    reason = models.TextField(blank=True)
    notes = models.TextField(blank=True)
    data_categories = models.JSONField(default=list, help_text="Categories of data requested")
    completed_at = models.DateTimeField(null=True, blank=True)
    completed_by = models.ForeignKey(AdminStaff, on_delete=models.SET_NULL, null=True, blank=True, related_name="completed_gdpr_requests")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    due_at = models.DateTimeField(help_text="Legal deadline for completion")

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["tenant", "status"]),
            models.Index(fields=["status", "due_at"]),
        ]

    def __str__(self):
        return f"{self.get_request_type_display()} for {self.tenant.name}"

    def save(self, *args, **kwargs):
        if not self.due_at and self.status == self.Status.PENDING:
            self.due_at = timezone.now() + timedelta(days=30)
        super().save(*args, **kwargs)


class SecurityAlert(models.Model):
    """Security alerts for suspicious activity."""
    class Severity(models.TextChoices):
        LOW = "LOW", "Low"
        MEDIUM = "MEDIUM", "Medium"
        HIGH = "HIGH", "High"
        CRITICAL = "CRITICAL", "Critical"

    class Type(models.TextChoices):
        BRUTE_FORCE = "BRUTE_FORCE", "Brute Force Attack"
        CREDENTIAL_STUFFING = "CREDENTIAL_STUFFING", "Credential Stuffing"
        MFA_BYPASS_ATTEMPT = "MFA_BYPASS_ATTEMPT", "MFA Bypass Attempt"
        SUSPICIOUS_IP = "SUSPICIOUS_IP", "Suspicious IP Activity"
        MULTIPLE_FAILED_MFA = "MULTIPLE_FAILED_MFA", "Multiple Failed MFA"
        ACCOUNT_TAKEOVER = "ACCOUNT_TAKEOVER", "Possible Account Takeover"
        API_ABUSE = "API_ABUSE", "API Key Abuse"
        DATA_EXFILTRATION = "DATA_EXFILTRATION", "Possible Data Exfiltration"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    alert_type = models.CharField(max_length=30, choices=Type.choices)
    severity = models.CharField(max_length=10, choices=Severity.choices, default=Severity.MEDIUM)
    title = models.CharField(max_length=200)
    description = models.TextField()
    staff = models.ForeignKey(AdminStaff, on_delete=models.SET_NULL, null=True, blank=True, related_name="security_alerts")
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    is_resolved = models.BooleanField(default=False)
    resolved_by = models.ForeignKey(AdminStaff, on_delete=models.SET_NULL, null=True, blank=True, related_name="resolved_security_alerts")
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    acknowledged_at = models.DateTimeField(null=True, blank=True)
    acknowledged_by = models.ForeignKey(AdminStaff, on_delete=models.SET_NULL, null=True, blank=True, related_name="acknowledged_security_alerts")

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["alert_type", "severity", "is_resolved"]),
            models.Index(fields=["staff", "created_at"]),
        ]

    def __str__(self):
        return f"{self.get_alert_type_display()} - {self.get_severity_display()}"
