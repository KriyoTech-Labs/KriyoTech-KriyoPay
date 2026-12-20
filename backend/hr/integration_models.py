import uuid
from django.db import models
from django.conf import settings
from django.urls import reverse

class KriyoConnectIntegration(models.Model):
    """
    KriyoHR-KriyoConnect secure integration configuration.
    
    KriyoHR and KriyoConnect remain as separate applications with separate databases.
    Integration occurs through secured REST APIs, never direct database connection.
    
    Key Features:
    - Organization-level credentials with permissions
    - Connection status and testing
    - Employee/department/synchronization
    - Field mapping between systems
    - Sync history and error handling
    - Webhook support for real-time events
    - Audit logging for compliance
    """
    
    class ConnectionStatus(models.TextChoices):
        DISCONNECTED = 'disconnected', 'Disconnected'
        CONNECTING = 'connecting', 'Connecting'
        CONNECTED = 'connected', 'Connected'
        ERROR = 'error', 'Error'
    
    class SyncStatus(models.TextChoices):
        PENDING = 'pending', 'Pending'
        IN_PROGRESS = 'in_progress', 'In Progress'
        COMPLETED = 'completed', 'Completed'
        FAILED = 'failed', 'Failed'
        CANCELLED = 'cancelled', 'Cancelled'
    
    class SyncDirection(models.TextChoices):
        HR_TO_KRIYOCONNECT = 'hr_to_kriyoconnect', 'HR to KriyoConnect'
        KRIYOCONNECT_TO_HR = 'kriyoconnect_to_hr', 'KriyoConnect to HR'
        BIDIRECTIONAL = 'bidirectional', 'Bidirectional'
    
    class IntegrationType(models.TextChoices):
        EMPLOYEE_SYNC = 'employee_sync', 'Employee Synchronization'
        DEPARTMENT_SYNC = 'department_sync', 'Department Synchronization'
        DESIGNATION_SYNC = 'designation_sync', 'Designation Synchronization'
        PAYROLL_SYNC = 'payroll_sync', 'Payroll Synchronization'
        COMPLIANCE_SYNC = 'compliance_sync', 'Compliance Data Sync'
        BENEFITS_SYNC = 'benefits_sync', 'Benefits Synchronization'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='kriyoconnect_integrations')
    
    # Connection identity
    name = models.CharField(max_length=200, help_text='Integration name')
    description = models.CharField(max_length=500, blank=True, help_text='Integration description')
    
    # Connection status
    status = models.CharField(
        max_length=20, choices=ConnectionStatus.choices, default=ConnectionStatus.DISCONNECTED
    )
    connected_at = models.DateTimeField(null=True, blank=True)
    disconnected_at = models.DateTimeField(null=True, blank=True)
    
    # API Credentials (organization-level, encrypted)
    api_base_url = models.URLField(max_length=500, help_text='KriyoConnect API base URL')
    client_id = models.CharField(max_length=100, help_text='API client identifier')
    client_secret = models.TextField(help_text='API client secret')
    access_token = models.TextField(blank=True, help_text='Current access token')
    refresh_token = models.TextField(blank=True, help_text='Refresh token for obtaining new access tokens')
    token_expires_at = models.DateTimeField(null=True, blank=True)
    
    # Synchronization configuration
    sync_direction = models.CharField(
        max_length=20, choices=SyncDirection.choices, default=SyncDirection.HR_TO_KRIYOCONNECT
    )
    sync_type = models.CharField(
        max_length=20, choices=IntegrationType.choices, default=IntegrationType.EMPLOYEE_SYNC
    )
    
    # Field mapping (KriyoHR field -> KriyoConnect field)
    employee_field_mapping = models.JSONField(
        default=dict, 
        help_text='JSON mapping of HR employee fields to KriyoConnect fields'
    )
    department_field_mapping = models.JSONField(
        default=dict, 
        help_text='JSON mapping of HR department fields to KriyoConnect fields'
    )
    designation_field_mapping = models.JSONField(
        default=dict, 
        help_text='JSON mapping of HR designation fields to KriyoConnect fields'
    )
    
    # Sync scheduling
    sync_schedule = models.CharField(
        max_length=50, blank=True, help_text='Cron expression or schedule name'
    )
    last_sync_at = models.DateTimeField(null=True, blank=True)
    next_sync_at = models.DateTimeField(null=True, blank=True)
    
    # Sync status tracking
    last_sync_status = models.CharField(
        max_length=20, default='pending'
    )
    last_sync_error = models.TextField(blank=True, help_text='Error message from last sync')
    last_sync_records_processed = models.PositiveIntegerField(default=0)
    last_sync_records_successful = models.PositiveIntegerField(default=0)
    last_sync_records_failed = models.PositiveIntegerField(default=0)
    
    # Retry configuration
    retry_enabled = models.BooleanField(default=True, help_text='Whether failed sync records are retried')
    max_retry_attempts = models.PositiveIntegerField(default=3, help_text='Maximum retry attempts')
    retry_delay_minutes = models.PositiveIntegerField(default=30, help_text='Delay between retries in minutes')
    
    # Webhook configuration
    webhook_url = models.URLField(max_length=500, blank=True, help_text='KriyoConnect webhook endpoint URL')
    webhook_secret = models.CharField(max_length=200, blank=True, help_text='Webhook signature secret for verification')
    webhook_events = models.JSONField(
        default=list, 
        help_text='List of events to subscribe to (e.g., employee_created, employee_updated)'
    )
    
    # Audit and compliance
    is_active = models.BooleanField(default=True, help_text='Whether this integration is active')
    is_verified = models.BooleanField(default=False, help_text='Whether connection has been tested and verified')
    verified_at = models.DateTimeField(null=True, blank=True)
    verification_log = models.TextField(blank=True, help_text='Log from connection verification')
    
    # Metadata
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        null=True, blank=True, 
        on_delete=models.SET_NULL, 
        related_name='kriyoconnect_integrations_created'
    )
    
    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'status']),
            models.Index(fields=['tenant', 'sync_direction', 'sync_type']),
            models.Index(fields=['tenant', 'is_active']),
        ]
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'name'], name='uniq_kriyoconnect_integration_tenant_name')
        ]
    
    def __str__(self):
        return f'{self.name} (Tenant: {self.tenant})'
    
    @property
    def can_sync(self):
        """Check if integration is configured for synchronization."""
        return self.status == self.ConnectionStatus.CONNECTED and self.is_verified
    
    def get_sync_url(self):
        """Get the API endpoint for synchronization."""
        return reverse('hr:kriyoconnect-sync', kwargs={'integration_id': self.id})


class KriyoConnectEmployeeSync(models.Model):
    """
    Individual employee synchronization records between KriyoHR and KriyoConnect.
    
    Tracks each employee sync operation with full audit trail.
    KriyoHR remains the source of truth; KriyoConnect consumes authorized data.
    """
    
    class SyncStatus(models.TextChoices):
        PENDING = 'pending', 'Pending'
        IN_PROGRESS = 'in_progress', 'In Progress'
        COMPLETED = 'completed', 'Completed'
        FAILED = 'failed', 'Failed'
        CANCELLED = 'cancelled', 'Cancelled'
    
    class SyncAction(models.TextChoices):
        CREATE = 'create', 'Create'
        UPDATE = 'update', 'Update'
        DELETE = 'delete', 'Delete'
        FAILURE = 'failure', 'Failure (no action taken)'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    integration = models.ForeignKey(
        KriyoConnectIntegration, 
        on_delete=models.CASCADE, 
        related_name='employee_syncs'
    )
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='kriyoconnect_syncs')
    
    # Sync operation details
    sync_status = models.CharField(max_length=20, choices=SyncStatus.choices, default=SyncStatus.PENDING)
    sync_action = models.CharField(max_length=20, choices=SyncAction.choices, default=SyncAction.UPDATE)
    sync_initiated_at = models.DateTimeField(auto_now_add=True)
    sync_completed_at = models.DateTimeField(null=True, blank=True)
    
    # Data snapshots
    hr_data_snapshot = models.JSONField(
        default=dict, 
        help_text='JSON snapshot of HR employee data at sync time'
    )
    kriyoconnect_data_snapshot = models.JSONField(
        default=dict, 
        blank=True, 
        help_text='JSON response from KriyoConnect API'
    )
    
    # Mapping and transformation
    field_mapping_used = models.JSONField(
        default=dict, 
        help_text='JSON record of which fields were mapped and how'
    )
    transformation_notes = models.TextField(
        blank=True, 
        help_text='Notes on data transformations applied'
    )
    
    # Error handling
    error_code = models.CharField(max_length=20, blank=True, help_text='Error code from KriyoConnect API')
    error_message = models.TextField(blank=True, help_text='Detailed error message')
    retry_count = models.PositiveIntegerField(default=0, help_text='Number of retry attempts')
    max_retry_attempts = models.PositiveIntegerField(default=3)
    
    # Audit
    synced_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        null=True, blank=True, 
        on_delete=models.SET_NULL, 
        related_name='kriyoconnect_syncs_performed'
    )
    audit_notes = models.TextField(blank=True, help_text='Audit notes for compliance')
    
    class Meta:
        ordering = ['-sync_initiated_at']
        indexes = [
            models.Index(fields=['integration', 'sync_status']),
            models.Index(fields=['employee', 'sync_status']),
            models.Index(fields=['integration', '-sync_initiated_at']),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['integration', 'employee'], 
                name='uniq_kriyoconnect_employee_sync'
            )
        ]
    
    def __str__(self):
        return f'Sync: {self.employee} - {self.integration} - {self.sync_status}'


class KriyoConnectDepartmentSync(models.Model):
    """
    Department synchronization records between KriyoHR and KriyoConnect.
    """
    
    class SyncStatus(models.TextChoices):
        PENDING = 'pending', 'Pending'
        IN_PROGRESS = 'in_progress', 'In Progress'
        COMPLETED = 'completed', 'Completed'
        FAILED = 'failed', 'Failed'
    
    class SyncAction(models.TextChoices):
        CREATE = 'create', 'Create'
        UPDATE = 'update', 'Update'
        DELETE = 'delete', 'Delete'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    integration = models.ForeignKey(
        KriyoConnectIntegration, 
        on_delete=models.CASCADE, 
        related_name='department_syncs'
    )
    department = models.ForeignKey('HRDepartment', on_delete=models.PROTECT, related_name='kriyoconnect_department_syncs')
    
    sync_status = models.CharField(max_length=20, choices=SyncStatus.choices, default=SyncStatus.PENDING)
    sync_action = models.CharField(max_length=20, choices=SyncAction.choices, default=SyncAction.UPDATE)
    sync_initiated_at = models.DateTimeField(auto_now_add=True)
    sync_completed_at = models.DateTimeField(null=True, blank=True)
    
    hr_data_snapshot = models.JSONField(default=dict, blank=True)
    kriyoconnect_data_snapshot = models.JSONField(default=dict, blank=True)
    
    field_mapping_used = models.JSONField(default=dict, blank=True)
    transformation_notes = models.TextField(blank=True)
    
    error_code = models.CharField(max_length=20, blank=True)
    error_message = models.TextField(blank=True)
    retry_count = models.PositiveIntegerField(default=0)
    
    synced_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        null=True, blank=True, 
        on_delete=models.SET_NULL, 
        related_name='kriyoconnect_department_syncs_performed'
    )
    audit_notes = models.TextField(blank=True)
    
    class Meta:
        ordering = ['-sync_initiated_at']
        indexes = [
            models.Index(fields=['integration', 'sync_status']),
            models.Index(fields=['department', 'sync_status']),
            models.Index(fields=['integration', '-sync_initiated_at']),
        ]
    
    def __str__(self):
        return f'Dept Sync: {self.department} - {self.integration} - {self.sync_status}'


class KriyoConnectDesignationSync(models.Model):
    """
    Designation synchronization records between KriyoHR and KriyoConnect.
    """
    
    class SyncStatus(models.TextChoices):
        PENDING = 'pending', 'Pending'
        IN_PROGRESS = 'in_progress', 'In Progress'
        COMPLETED = 'completed', 'Completed'
        FAILED = 'failed', 'Failed'
    
    class SyncAction(models.TextChoices):
        CREATE = 'create', 'Create'
        UPDATE = 'update', 'Update'
        DELETE = 'delete', 'Delete'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    integration = models.ForeignKey(
        KriyoConnectIntegration, 
        on_delete=models.CASCADE, 
        related_name='designation_syncs'
    )
    designation = models.ForeignKey('HRDesignation', on_delete=models.PROTECT, related_name='kriyoconnect_designation_syncs')
    
    sync_status = models.CharField(max_length=20, choices=SyncStatus.choices, default=SyncStatus.PENDING)
    sync_action = models.CharField(max_length=20, choices=SyncAction.choices, default=SyncAction.UPDATE)
    sync_initiated_at = models.DateTimeField(auto_now_add=True)
    sync_completed_at = models.DateTimeField(null=True, blank=True)
    
    hr_data_snapshot = models.JSONField(default=dict, blank=True)
    kriyoconnect_data_snapshot = models.JSONField(default=dict, blank=True)
    
    field_mapping_used = models.JSONField(default=dict, blank=True)
    transformation_notes = models.TextField(blank=True)
    
    error_code = models.CharField(max_length=20, blank=True)
    error_message = models.TextField(blank=True)
    retry_count = models.PositiveIntegerField(default=0)
    
    synced_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        null=True, blank=True, 
        on_delete=models.SET_NULL, 
        related_name='kriyoconnect_designation_syncs_performed'
    )
    audit_notes = models.TextField(blank=True)
    
    class Meta:
        ordering = ['-sync_initiated_at']
        indexes = [
            models.Index(fields=['integration', 'sync_status']),
            models.Index(fields=['designation', 'sync_status']),
            models.Index(fields=['integration', '-sync_initiated_at']),
        ]
    
    def __str__(self):
        return f'Designation Sync: {self.designation} - {self.integration} - {self.sync_status}'


# ============================================================
# INTEGRATION SERIALIZERS
# ============================================================

