with open('admin_console/models.py', 'r') as f:
    content = f.read()

# Find the second AnnouncementRead class
first = content.find('class AnnouncementRead')
second = content.find('class AnnouncementRead', first + 1)

# Find the end of the second AnnouncementRead class
end_marker = '        ]\n'
end_pos = content.find(end_marker, second)
if end_pos == -1:
    end_pos = len(content)
else:
    end_pos += len(end_marker)

# Insert after the second AnnouncementRead class
new_models = '''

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
'''

new_content = content[:end_pos] + new_models + content[end_pos:]
with open('admin_console/models.py', 'w') as f:
    f.write(new_content)

print('Models added successfully!')