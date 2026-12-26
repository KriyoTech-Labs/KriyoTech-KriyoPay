import uuid
from django.conf import settings
from django.db import models
from tenants.models import Tenant


class SalesPipeline(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_pipelines')
    name = models.CharField(max_length=120)
    is_default = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        indexes = [models.Index(fields=['tenant', 'is_default'])]
        constraints = [
            models.UniqueConstraint(
                fields=['tenant'], condition=models.Q(is_default=True), name='uniq_tenant_default_pipeline'
            )
        ]

    def __str__(self):
        return self.name


class SalesPipelineStage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    pipeline = models.ForeignKey(SalesPipeline, on_delete=models.CASCADE, related_name='stages')
    name = models.CharField(max_length=80)
    order = models.PositiveIntegerField()
    probability = models.PositiveSmallIntegerField(default=10)
    is_won = models.BooleanField(default=False)
    is_lost = models.BooleanField(default=False)
    color = models.CharField(max_length=7, default='#16734A')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['order']
        indexes = [models.Index(fields=['pipeline', 'order'])]
        constraints = [
            models.UniqueConstraint(fields=['pipeline', 'order'], name='uniq_pipeline_stage_order'),
            models.UniqueConstraint(
                fields=['pipeline'], condition=models.Q(is_won=True), name='uniq_pipeline_won_stage'
            ),
            models.UniqueConstraint(
                fields=['pipeline'], condition=models.Q(is_lost=True), name='uniq_pipeline_lost_stage'
            ),
        ]

    def __str__(self):
        return f'{self.pipeline.name} · {self.name}'


class Company(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_companies')
    name = models.CharField(max_length=200)
    industry = models.CharField(max_length=120, blank=True)
    website = models.URLField(blank=True)
    description = models.TextField(blank=True)
    city = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=100, blank=True)
    country = models.CharField(max_length=100, blank=True)
    gstin = models.CharField(max_length=15, blank=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='%(app_label)s_%(class)s_owned'
    )
    notes = models.TextField(blank=True)
    archived = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # New fields
    company_size = models.CharField(max_length=32, blank=True)
    business_category = models.CharField(max_length=80, blank=True)
    relationship_status = models.CharField(max_length=32, default='PROSPECT')
    annual_revenue = models.DecimalField(max_digits=16, decimal_places=2, null=True, blank=True)
    employee_count = models.PositiveIntegerField(null=True, blank=True)
    linkedin_url = models.URLField(blank=True)
    ai_summary = models.TextField(blank=True)
    ai_industry_classification = models.CharField(max_length=120, blank=True)
    ai_potential_needs = models.JSONField(default=list, blank=True)
    ai_evidence_urls = models.JSONField(default=list, blank=True)
    ai_last_researched_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['name']
        indexes = [
            models.Index(fields=['tenant', 'archived', 'name']),
            models.Index(fields=['tenant', 'gstin']),
            models.Index(fields=['tenant', 'relationship_status']),
        ]

    def __str__(self):
        return self.name


class Contact(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_contacts')
    company = models.ForeignKey(Company, null=True, blank=True, on_delete=models.SET_NULL, related_name='contacts')
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100, blank=True)
    title = models.CharField(max_length=120, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=40, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    # New fields
    linkedin_url = models.URLField(blank=True)
    decision_maker = models.BooleanField(default=False)
    contact_preferences = models.JSONField(default=dict, blank=True)
    is_primary = models.BooleanField(default=False)
    last_contacted_at = models.DateTimeField(null=True, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['first_name', 'last_name']
        indexes = [
            models.Index(fields=['tenant', 'email']),
            models.Index(fields=['tenant', 'company', 'is_primary']),
        ]

    def __str__(self):
        return f'{self.first_name} {self.last_name}'.strip()


class Lead(models.Model):
    class Status(models.TextChoices):
        NEW = 'NEW', 'New'
        CONTACTED = 'CONTACTED', 'Contacted'
        RESPONDED = 'RESPONDED', 'Responded'
        QUALIFIED = 'QUALIFIED', 'Qualified'
        UNQUALIFIED = 'UNQUALIFIED', 'Unqualified'
        CONVERTED = 'CONVERTED', 'Converted'
        LOST = 'LOST', 'Lost'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_leads')
    company = models.ForeignKey(Company, null=True, blank=True, on_delete=models.SET_NULL, related_name='leads')
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100, blank=True)
    company_name = models.CharField(max_length=200, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=40, blank=True)
    website = models.URLField(blank=True)
    industry = models.CharField(max_length=120, blank=True)
    city = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=100, blank=True)
    country = models.CharField(max_length=100, blank=True)
    source = models.CharField(max_length=80, blank=True)
    business_type = models.CharField(max_length=120, blank=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.NEW)
    score = models.PositiveSmallIntegerField(null=True, blank=True)
    estimated_value = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='%(app_label)s_%(class)s_owned'
    )
    notes = models.TextField(blank=True)
    next_follow_up = models.DateField(null=True, blank=True)
    last_contacted_at = models.DateTimeField(null=True, blank=True)
    archived = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # New fields
    lead_source_detail = models.JSONField(default=dict, blank=True)
    ai_score = models.PositiveSmallIntegerField(null=True, blank=True)
    ai_score_reasoning = models.TextField(blank=True)
    ai_qualification_category = models.CharField(max_length=32, blank=True)
    ai_missing_info = models.JSONField(default=list, blank=True)
    ai_recommended_action = models.TextField(blank=True)
    ai_last_scored_at = models.DateTimeField(null=True, blank=True)
    converted_from_lead = models.ForeignKey('self', null=True, blank=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'status', 'created_at']),
            models.Index(fields=['tenant', 'owner']),
            models.Index(fields=['tenant', 'email']),
            models.Index(fields=['tenant', 'ai_qualification_category']),
        ]

    def __str__(self):
        return f'{self.first_name} {self.last_name}'.strip()


class Opportunity(models.Model):
    class Stage(models.TextChoices):
        NEW = 'NEW', 'New opportunity'
        DISCOVERY = 'DISCOVERY', 'Discovery'
        REQUIREMENTS = 'REQUIREMENTS', 'Requirements collected'
        PROPOSAL = 'PROPOSAL', 'Proposal sent'
        NEGOTIATION = 'NEGOTIATION', 'Negotiation'
        WON = 'WON', 'Won'
        LOST = 'LOST', 'Lost'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_opportunities')
    name = models.CharField(max_length=200)
    company = models.ForeignKey(Company, on_delete=models.PROTECT, related_name='opportunities')
    contact = models.ForeignKey(Contact, null=True, blank=True, on_delete=models.SET_NULL)
    stage = models.CharField(max_length=16, choices=Stage.choices, default=Stage.NEW)
    value = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    probability = models.PositiveSmallIntegerField(default=10)
    expected_close = models.DateField(null=True, blank=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='%(app_label)s_%(class)s_owned'
    )
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # New fields
    service_required = models.CharField(max_length=200, blank=True)
    competitor_info = models.TextField(blank=True)
    loss_reason = models.TextField(blank=True)
    weighted_value = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    pipeline = models.ForeignKey(SalesPipeline, null=True, blank=True, on_delete=models.SET_NULL, related_name='opportunities')
    tags = models.JSONField(default=list, blank=True)

    class Meta:
        ordering = ['expected_close', 'name']
        indexes = [
            models.Index(fields=['tenant', 'stage', 'expected_close']),
            models.Index(fields=['tenant', 'pipeline', 'stage']),
            models.Index(fields=['tenant', 'owner']),
        ]

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        # If pipeline and stage are set, use stage probability
        if self.pipeline and self.stage:
            stage_obj = self.pipeline.stages.filter(name__iexact=self.stage).first()
            if stage_obj:
                self.probability = stage_obj.probability
        self.weighted_value = (self.value * self.probability) / 100
        super().save(*args, **kwargs)


class Activity(models.Model):
    KIND_CHOICES = [
        ('EMAIL_SENT', 'Email Sent'), ('EMAIL_RECEIVED', 'Email Received'),
        ('EMAIL_OPENED', 'Email Opened'), ('EMAIL_CLICKED', 'Email Clicked'),
        ('EMAIL_REPLIED', 'Email Replied'), ('EMAIL_BOUNCED', 'Email Bounced'),
        ('CALL_MADE', 'Call Made'), ('CALL_RECEIVED', 'Call Received'),
        ('MEETING_SCHEDULED', 'Meeting Scheduled'), ('MEETING_HELD', 'Meeting Held'),
        ('MEETING_CANCELLED', 'Meeting Cancelled'), ('LINKEDIN_CONNECT', 'LinkedIn Connect'),
        ('LINKEDIN_MESSAGE', 'LinkedIn Message'), ('WHATSAPP_SENT', 'WhatsApp Sent'),
        ('WHATSAPP_RECEIVED', 'WhatsApp Received'), ('NOTE', 'Note'),
        ('TASK_CREATED', 'Task Created'), ('TASK_COMPLETED', 'Task Completed'),
        ('LEAD_CREATED', 'Lead Created'), ('LEAD_CONVERTED', 'Lead Converted'),
        ('OPPORTUNITY_CREATED', 'Opportunity Created'), ('STAGE_CHANGED', 'Stage Changed'),
        ('AI_RESEARCH', 'AI Research'), ('AI_QUALIFICATION', 'AI Qualification'),
    ]

    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_activities')
    lead = models.ForeignKey(Lead, null=True, blank=True, on_delete=models.CASCADE, related_name='activities')
    company = models.ForeignKey(Company, null=True, blank=True, on_delete=models.CASCADE, related_name='activities')
    contact = models.ForeignKey(Contact, null=True, blank=True, on_delete=models.CASCADE, related_name='activities')
    opportunity = models.ForeignKey(Opportunity, null=True, blank=True, on_delete=models.CASCADE, related_name='activities')
    kind = models.CharField(max_length=32, choices=KIND_CHOICES, default='NOTE')
    subject = models.CharField(max_length=200)
    details = models.TextField(blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'created_at']),
            models.Index(fields=['tenant', 'lead', 'created_at']),
            models.Index(fields=['tenant', 'opportunity', 'created_at']),
        ]

    def __str__(self):
        return f'{self.kind} - {self.subject}'


class Task(models.Model):
    PRIORITY_CHOICES = [('LOW', 'Low'), ('MEDIUM', 'Medium'), ('HIGH', 'High'), ('URGENT', 'Urgent')]
    TYPE_CHOICES = [
        ('FOLLOW_UP', 'Follow-up'), ('CALL', 'Call'), ('MEETING', 'Meeting'),
        ('EMAIL', 'Email'), ('RESEARCH', 'Research'), ('PROPOSAL', 'Proposal'),
        ('CONTRACT', 'Contract'), ('OTHER', 'Other')
    ]

    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_tasks')
    lead = models.ForeignKey(Lead, null=True, blank=True, on_delete=models.CASCADE, related_name='tasks')
    contact = models.ForeignKey(Contact, null=True, blank=True, on_delete=models.CASCADE, related_name='tasks')
    opportunity = models.ForeignKey(Opportunity, null=True, blank=True, on_delete=models.CASCADE, related_name='tasks')
    title = models.CharField(max_length=200)
    type = models.CharField(max_length=16, choices=TYPE_CHOICES, default='FOLLOW_UP')
    priority = models.CharField(max_length=8, choices=PRIORITY_CHOICES, default='MEDIUM')
    due_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='assigned_sales_tasks'
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='created_sales_tasks'
    )
    reminder_at = models.DateTimeField(null=True, blank=True)
    is_recurring = models.BooleanField(default=False)
    recurrence_rule = models.JSONField(null=True, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['due_at', '-created_at']
        indexes = [
            models.Index(fields=['tenant', 'completed_at', 'due_at']),
            models.Index(fields=['tenant', 'assigned_to', 'due_at']),
            models.Index(fields=['tenant', 'reminder_at']),
        ]

    def __str__(self):
        return self.title


class SalesLeadSource(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_lead_sources')
    name = models.CharField(max_length=120)
    category = models.CharField(max_length=64)
    is_active = models.BooleanField(default=True)
    utm_source = models.CharField(max_length=100, blank=True)
    utm_medium = models.CharField(max_length=100, blank=True)
    utm_campaign = models.CharField(max_length=100, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']
        indexes = [models.Index(fields=['tenant', 'is_active'])]

    def __str__(self):
        return self.name


class SalesLeadScore(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    lead = models.ForeignKey(Lead, on_delete=models.CASCADE, related_name='score_history')
    score = models.PositiveSmallIntegerField()
    category = models.CharField(max_length=32)
    factors = models.JSONField(default=dict)
    reasoning = models.TextField()
    missing_info = models.JSONField(default=list)
    recommended_action = models.TextField()
    model_version = models.CharField(max_length=32, default='v1.0')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['lead', 'created_at'])]

    def __str__(self):
        return f'{self.lead} - {self.score}'


class SalesAgentConfiguration(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.OneToOneField(Tenant, on_delete=models.CASCADE, related_name='sales_agent_config')
    enabled = models.BooleanField(default=True)
    discovery_enabled = models.BooleanField(default=True)
    research_enabled = models.BooleanField(default=True)
    qualification_enabled = models.BooleanField(default=True)
    outreach_enabled = models.BooleanField(default=True)
    auto_approve_outreach = models.BooleanField(default=False)
    max_daily_discovery = models.PositiveIntegerField(default=50)
    max_daily_outreach = models.PositiveIntegerField(default=100)
    default_tone = models.CharField(max_length=32, default='PROFESSIONAL')
    approved_data_sources = models.JSONField(default=list)
    excluded_domains = models.JSONField(default=list)
    excluded_industries = models.JSONField(default=list)
    min_score_threshold = models.PositiveSmallIntegerField(default=50)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'AI Config for {self.tenant.name}'


class SalesAgentExecution(models.Model):
    TYPE_CHOICES = [
        ('DISCOVERY', 'Lead Discovery'), ('RESEARCH', 'Company Research'),
        ('QUALIFICATION', 'Lead Qualification'), ('OUTREACH', 'Outreach Generation'),
        ('ASSISTANT_QUERY', 'Assistant Query'), ('AUTOMATION', 'Automation Workflow')
    ]
    STATUS_CHOICES = [
        ('PENDING', 'Pending'), ('RUNNING', 'Running'), ('COMPLETED', 'Completed'),
        ('FAILED', 'Failed'), ('PARTIAL', 'Partial')
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_agent_executions')
    type = models.CharField(max_length=32, choices=TYPE_CHOICES)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default='PENDING')
    input_params = models.JSONField(default=dict)
    output_summary = models.JSONField(default=dict)
    leads_created = models.PositiveIntegerField(default=0)
    companies_researched = models.PositiveIntegerField(default=0)
    leads_scored = models.PositiveIntegerField(default=0)
    emails_generated = models.PositiveIntegerField(default=0)
    error_message = models.TextField(blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    triggered_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ['-started_at']
        indexes = [models.Index(fields=['tenant', 'type', 'status'])]

    def __str__(self):
        return f'{self.type} - {self.status}'


class SalesEmailTemplate(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_email_templates')
    name = models.CharField(max_length=120)
    subject = models.CharField(max_length=200)
    body_html = models.TextField()
    body_text = models.TextField(blank=True)
    variables = models.JSONField(default=list, blank=True)
    category = models.CharField(max_length=64, blank=True)
    tone = models.CharField(max_length=32, default='PROFESSIONAL')
    is_ai_generated = models.BooleanField(default=False)
    ai_prompt = models.TextField(blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        indexes = [models.Index(fields=['tenant', 'category'])]

    def __str__(self):
        return self.name


class SalesCampaign(models.Model):
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        SCHEDULED = 'SCHEDULED', 'Scheduled'
        RUNNING = 'RUNNING', 'Running'
        PAUSED = 'PAUSED', 'Paused'
        COMPLETED = 'COMPLETED', 'Completed'
        CANCELLED = 'CANCELLED', 'Cancelled'

    STATUS_CHOICES = Status.choices
    CHANNEL_CHOICES = [('EMAIL', 'Email'), ('LINKEDIN', 'LinkedIn'), ('WHATSAPP', 'WhatsApp')]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_campaigns')
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    target_audience = models.TextField(blank=True)
    industry = models.CharField(max_length=120, blank=True)
    location = models.CharField(max_length=200, blank=True)
    channel = models.CharField(max_length=16, choices=CHANNEL_CHOICES, default='EMAIL')
    email_template = models.ForeignKey(
        SalesEmailTemplate, null=True, blank=True, on_delete=models.SET_NULL, related_name='campaigns'
    )
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default='DRAFT')
    start_date = models.DateTimeField(null=True, blank=True)
    end_date = models.DateTimeField(null=True, blank=True)
    max_per_day = models.PositiveIntegerField(default=50)
    delay_between_sends = models.PositiveIntegerField(default=300)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'status'])]

    def __str__(self):
        return self.name


class SalesCampaignRecipient(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        APPROVED = 'APPROVED', 'Approved'
        SCHEDULED = 'SCHEDULED', 'Scheduled'
        SENT = 'SENT', 'Sent'
        DELIVERED = 'DELIVERED', 'Delivered'
        OPENED = 'OPENED', 'Opened'
        CLICKED = 'CLICKED', 'Clicked'
        REPLIED = 'REPLIED', 'Replied'
        BOUNCED = 'BOUNCED', 'Bounced'
        FAILED = 'FAILED', 'Failed'
        UNSUBSCRIBED = 'UNSUBSCRIBED', 'Unsubscribed'

    STATUS_CHOICES = Status.choices

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    campaign = models.ForeignKey(SalesCampaign, on_delete=models.CASCADE, related_name='recipients')
    lead = models.ForeignKey(Lead, null=True, blank=True, on_delete=models.SET_NULL)
    contact = models.ForeignKey(Contact, null=True, blank=True, on_delete=models.SET_NULL)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default='PENDING')
    personalized_content = models.TextField(blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    opened_at = models.DateTimeField(null=True, blank=True)
    clicked_at = models.DateTimeField(null=True, blank=True)
    replied_at = models.DateTimeField(null=True, blank=True)
    error_message = models.TextField(blank=True)
    external_message_id = models.CharField(max_length=200, blank=True)
    unsubscribe_token = models.UUIDField(default=uuid.uuid4, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['campaign', 'status']),
            models.Index(fields=['lead', 'status']),
            models.Index(fields=['contact', 'status']),
        ]

    def __str__(self):
        return f'{self.campaign.name} - {self.status}'


class SalesCommunication(models.Model):
    CHANNEL_CHOICES = [('EMAIL', 'Email'), ('LINKEDIN', 'LinkedIn'), ('WHATSAPP', 'WhatsApp'), ('CALL', 'Call')]
    DIRECTION_CHOICES = [('OUTBOUND', 'Outbound'), ('INBOUND', 'Inbound')]
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        APPROVED = 'APPROVED', 'Approved'
        SCHEDULED = 'SCHEDULED', 'Scheduled'
        SENT = 'SENT', 'Sent'
        DELIVERED = 'DELIVERED', 'Delivered'
        READ = 'READ', 'Read'
        REPLIED = 'REPLIED', 'Replied'
        FAILED = 'FAILED', 'Failed'
    STATUS_CHOICES = Status.choices

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_communications')
    lead = models.ForeignKey(Lead, null=True, blank=True, on_delete=models.SET_NULL)
    contact = models.ForeignKey(Contact, null=True, blank=True, on_delete=models.SET_NULL)
    opportunity = models.ForeignKey(Opportunity, null=True, blank=True, on_delete=models.SET_NULL)
    campaign = models.ForeignKey(SalesCampaign, null=True, blank=True, on_delete=models.SET_NULL)
    channel = models.CharField(max_length=16, choices=CHANNEL_CHOICES)
    direction = models.CharField(max_length=8, choices=DIRECTION_CHOICES)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default='DRAFT')
    subject = models.CharField(max_length=200, blank=True)
    body_html = models.TextField(blank=True)
    body_text = models.TextField(blank=True)
    to_email = models.EmailField(blank=True)
    to_phone = models.CharField(max_length=40, blank=True)
    from_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='sent_communications'
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='approved_communications'
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    scheduled_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    replied_at = models.DateTimeField(null=True, blank=True)
    error_message = models.TextField(blank=True)
    external_id = models.CharField(max_length=200, blank=True)
    thread_id = models.CharField(max_length=200, blank=True)
    in_reply_to = models.CharField(max_length=200, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'lead', 'created_at']),
            models.Index(fields=['tenant', 'thread_id']),
            models.Index(fields=['tenant', 'campaign', 'status']),
        ]

    def __str__(self):
        return f'{self.channel} - {self.subject or self.body_text[:50]}'


class SalesAutomation(models.Model):
    TRIGGER_CHOICES = [
        ('LEAD_CREATED', 'Lead Created'), ('LEAD_QUALIFIED', 'Lead Qualified'),
        ('OPPORTUNITY_STAGE_CHANGED', 'Opportunity Stage Changed'),
        ('EMAIL_REPLIED', 'Email Replied'), ('EMAIL_OPENED', 'Email Opened'),
        ('TASK_DUE', 'Task Due'), ('SCHEDULED', 'Scheduled'),
        ('MANUAL', 'Manual Trigger')
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_automations')
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    trigger = models.CharField(max_length=32, choices=TRIGGER_CHOICES)
    trigger_config = models.JSONField(default=dict)
    workflow_definition = models.JSONField(default=dict)
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        indexes = [models.Index(fields=['tenant', 'is_active', 'trigger'])]

    def __str__(self):
        return self.name


class SalesAutomationExecution(models.Model):
    STATUS_CHOICES = [
        ('PENDING', 'Pending'), ('RUNNING', 'Running'), ('COMPLETED', 'Completed'),
        ('FAILED', 'Failed'), ('CANCELLED', 'Cancelled')
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    automation = models.ForeignKey(SalesAutomation, on_delete=models.CASCADE, related_name='executions')
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default='PENDING')
    trigger_data = models.JSONField(default=dict)
    current_step = models.CharField(max_length=120, blank=True)
    steps_completed = models.JSONField(default=list)
    error_message = models.TextField(blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-started_at']
        indexes = [models.Index(fields=['automation', 'status'])]

    def __str__(self):
        return f'{self.automation.name} - {self.status}'


class SalesSuppressionEntry(models.Model):
    REASON_CHOICES = [
        ('UNSUBSCRIBED', 'Unsubscribed'), ('BOUNCED', 'Hard Bounced'),
        ('SPAM_COMPLAINT', 'Spam Complaint'), ('MANUAL', 'Manual Entry'),
        ('GDPR', 'GDPR Request'), ('DO_NOT_CONTACT', 'Do Not Contact')
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='sales_suppression_entries')
    email = models.EmailField()
    reason = models.CharField(max_length=32, choices=REASON_CHOICES)
    campaign = models.ForeignKey(SalesCampaign, null=True, blank=True, on_delete=models.SET_NULL)
    source_communication = models.ForeignKey(SalesCommunication, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'email'])]
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'email'], name='uniq_tenant_email_suppression')
        ]

    def __str__(self):
        return f'{self.email} - {self.reason}'
