import uuid
import json
import base64
from datetime import datetime, timedelta

from django.db import models
from django.conf import settings
from django.contrib.contenttypes.models import ContentType
from django.contrib.contenttypes.fields import GenericForeignKey


# ============================================================
# VOICE ASSISTANT CONFIGURATION
# ============================================================

class VoiceAssistantConfiguration(models.Model):
    """
    Voice Assistant configuration per tenant-organisation.
    
    Configures STT/TTS providers, consent management,
    and voice assistant settings.
    """
    
    class STTProvider(models.TextChoices):
        OPENAI = 'openai', 'OpenAI Whisper'
        AZURE = 'azure', 'Azure Speech Services'
        GOOGLE = 'google', 'Google Cloud Speech'
        LOCAL = 'local', 'Local Model (LLaMA Speech)'
    
    class TTSProvider(models.TextChoices):
        OPENAI = 'openai', 'OpenAI TTS'
        AZURE = 'azure', 'Azure Text-to-Speech'
        GOOGLE = 'google', 'Google Cloud Text-to-Speech'
        LOCAL = 'local', 'Local Model (Edge-TTS/LLaMA)'
    
    class ConsentStatus(models.TextChoices):
        OPT_IN = 'opt_in', 'Opt-In Required'
        OPT_OUT = 'opt_out', 'Opt-Out Allowed'
        DISABLED = 'disabled', 'Disabled'
    
    class Language(models.TextChoices):
        EN_IN = 'en-IN', 'English (India)'
        EN_US = 'en-US', 'English (US)'
        HI_IN = 'hi-IN', 'Hindi (India)'
        EN = 'en', 'English'
        HI = 'hi', 'Hindi'
        TE = 'te', 'Telugu'
        TA = 'ta', 'Tamil'
        MR = 'mr', 'Marathi'
        BN = 'bn', 'Bengali'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='voice_assistant_config')
    
    # Provider configuration
    stt_provider = models.CharField(max_length=20, choices=STTProvider.choices, default=STTProvider.OPENAI)
    tts_provider = models.CharField(max_length=20, choices=TTSProvider.choices, default=TTSProvider.OPENAI)
    
    # Language settings
    primary_language = models.CharField(max_length=10, choices=Language.choices, default=Language.EN_IN)
    fallback_language = models.CharField(max_length=10, choices=Language.choices, default=Language.EN_US)
    
    # Consent management
    consent_status = models.CharField(max_length=20, choices=ConsentStatus.choices, default=ConsentStatus.OPT_IN)
    consent_text = models.TextField(blank=True, help_text='Consent text shown to employees')
    consent_recorded_at = models.DateTimeField(null=True, blank=True)
    
    # Voice assistant settings
    wake_word = models.CharField(max_length=50, blank=True, help_text='Wake word for activation (e.g., "Kriyo")')
    listening_timeout_seconds = models.PositiveIntegerField(default=5, help_text='Max listening duration')
    max_conversation_history = models.PositiveIntegerField(default=20, help_text='Max turns in conversation history')
    
    # Privacy and data retention
    store_audio_recordings = models.BooleanField(default=False, help_text='Whether to store audio recordings')
    data_retention_days = models.PositiveIntegerField(default=30, help_text='Days to retain voice data')
    encrypt_recordings_at_rest = models.BooleanField(default=True, help_text='Encrypt audio at rest')
    encrypt_recordings_in_transit = models.BooleanField(default=True, help_text='Encrypt audio in transit')
    
    # Audit
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        null=True, blank=True, 
        on_delete=models.SET_NULL, 
        related_name='voice_assistant_configs_created'
    )
    
    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'stt_provider']),
            models.Index(fields=['tenant', 'tts_provider']),
            models.Index(fields=['tenant', 'is_active']),
        ]
        constraints = [
            models.UniqueConstraint(fields=['tenant'], name='uniq_voice_assistant_config_tenant')
        ]
    
    def __str__(self):
        return f'Voice Assistant Config - {self.tenant}'


# ============================================================
# VOICE ASSISTANT SESSIONS
# ============================================================

class VoiceAssistantSession(models.Model):
    """
    Active voice assistant session for an employee.
    
    Tracks active voice sessions with context and permissions.
    """
    
    class SessionStatus(models.TextChoices):
        ACTIVE = 'active', 'Active'
        PAUSED = 'paused', 'Paused'
        ENDED = 'ended', 'Ended'
        ERROR = 'error', 'Error'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='voice_sessions')
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='voice_sessions')
    
    # Session state
    status = models.CharField(max_length=20, choices=SessionStatus.choices, default=SessionStatus.ACTIVE)
    started_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    
    # Conversation context
    conversation_history = models.JSONField(default=dict, blank=True, help_text='Turn-by-turn conversation history')
    current_context = models.JSONField(default=dict, blank=True, help_text='Current context (leave balance, payslip, etc.)')
    intent = models.CharField(max_length=100, blank=True, help_text='Detected intent')
    entities = models.JSONField(default=dict, blank=True, help_text='Extracted entities')
    
    # Audio data (references, not full storage if config says don't store)
    audio_reference = models.CharField(max_length=255, blank=True, help_text='Reference to stored audio')
    audio_duration_seconds = models.PositiveIntegerField(default=0, blank=True)
    
    # Permissions
    permission_checked = models.BooleanField(default=False, help_text='Whether permissions were verified')
    last_permission_check = models.DateTimeField(null=True, blank=True)
    
    # Audit
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        ordering = ['-started_at']
        indexes = [
            models.Index(fields=['tenant', 'employee', 'status']),
            models.Index(fields=['tenant', 'status', 'started_at']),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['tenant', 'employee'], 
                name='uniq_voice_session_tenant_employee'
            )
        ]
    
    def __str__(self):
        return f'Voice Session: {self.employee} - {self.status}'


# ============================================================
# VOICE ASSISTANT INTENTS
# ============================================================

class VoiceAssistantIntent(models.Model):
    """
    Record of voice assistant intents for analytics and improvement.
    
    Tracks what employees are asking the voice assistant,
    helping improve the NLP models and intent recognition.
    """
    
    class IntentCategory(models.TextChoices):
        LEAVE = 'leave', 'Leave-related'
        ATTENDANCE = 'attendance', 'Attendance-related'
        PAYROLL = 'payroll', 'Payroll-related'
        EMPLOYEE_SELF_SERVICE = 'self_service', 'Employee Self-Service'
        POLICY = 'policy', 'Policy-related'
        ANNOUNCEMENT = 'announcement', 'Announcement-related'
        PERFORMANCE = 'performance', 'Performance-related'
        HR_HELPDESK = 'helpdesk', 'HR Helpdesk-related'
        GENERAL = 'general', 'General inquiry'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='voice_intents')
    employee = models.ForeignKey('HREmployee', null=True, blank=True, on_delete=models.SET_NULL, related_name='voice_intents')
    
    # Intent details
    intent_category = models.CharField(max_length=20, choices=IntentCategory.choices)
    intent_text = models.TextField(help_text='The original voice query text')
    resolved_intent = models.CharField(max_length=100, blank=True, help_text='Resolved intent after NLP processing')
    confidence_score = models.FloatField(default=0.0, help_text='NLP confidence score (0-1)')
    
    # Entities extracted
    entities = models.JSONField(default=dict, blank=True, help_text='Extracted entities (leave types, dates, employee IDs, etc.)')
    
    # Action taken
    action_taken = models.CharField(max_length=50, blank=True, help_text='Action performed (e.g., "leave_requested", "payslip_viewed")')
    success = models.BooleanField(default=False, help_text='Whether the action was completed successfully')
    
    # Timing
    recorded_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)
    
    # Audit
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        ordering = ['-recorded_at']
        indexes = [
            models.Index(fields=['tenant', 'intent_category']),
            models.Index(fields=['tenant', 'recorded_at']),
            models.Index(fields=['employee', 'intent_category']),
        ]
    
    def __str__(self):
        return f'Voice Intent: {self.intent_category} - {self.resolved_intent}'


# ============================================================
# VOICE ASSISTANT RESPONSE TEMPLATES
# ============================================================

class VoiceResponseTemplate(models.Model):
    """
    Response templates for voice assistant outputs.
    
    Stores the text responses that the voice assistant
    can deliver to employees, with text-to-speech optimization.
    """
    
    class ResponseType(models.TextChoices):
        LEAVE_BALANCE = 'leave_balance', 'Leave Balance'
        LEAVE_REQUEST_CONFIRMED = 'leave_request_confirmed', 'Leave Request Confirmed'
        PAYSLIP_VIEWED = 'payslip_viewed', 'Payslip Viewed'
        ATTENDANCE_SUMMARY = 'attendance_summary', 'Attendance Summary'
        POLICY_INFO = 'policy_info', 'Policy Information'
        ANNOUNCEMENT = 'announcement', 'Announcement'
        ERROR = 'error', 'Error'
        HELP = 'help', 'Help'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='voice_response_templates')
    
    # Response identification
    response_type = models.CharField(max_length=30, choices=ResponseType.choices)
    language = models.CharField(max_length=10, default='en-IN', help_text='Language code for TTS')
    
    # Response text (for TTS generation)
    response_text = models.TextField(help_text='Text to be spoken by TTS')
    
    # TTS optimization
    voice_name = models.CharField(max_length=50, blank=True, help_text='Specific voice name for TTS')
    speech_rate = models.FloatField(default=1.0, help_text='Speech rate (1.0 = normal)')
    pitch = models.FloatField(default=1.0, help_text='Pitch modifier (1.0 = normal)')
    volume = models.FloatField(default=1.0, help_text='Volume modifier (1.0 = normal)')
    
    # Context data placeholders
    context placeholders = models.JSONField(default=dict, blank=True, help_text='JSON with placeholder replacements')
    
    # Usage tracking
    times_used = models.PositiveIntegerField(default=0, help_text='Number of times this response has been used')
    last_used_at = models.DateTimeField(null=True, blank=True)
    
    # Audit
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        ordering = ['response_type', 'language']
        indexes = [
            models.Index(fields=['tenant', 'response_type', 'language']),
            models.Index(fields=['tenant', 'is_active']),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['tenant', 'response_type', 'language'], 
                name='uniq_voice_response_template'
            )
        ]
    
    def __str__(self):
        return f'Voice Response: {self.response_type} ({self.language})'


# ============================================================
# VOICE ASSISTANT UTILITY FUNCTIONS
# ============================================================

def check_voice_assistant_permission(employee, required_permission='hr.voice_assistant.view'):
    """
    Check if an employee has permission to use the voice assistant.
    
    Args:
        employee: HREmployee - The employee to check
        required_permission: str - Required permission string
    
    Returns:
        bool - Whether the employee has permission
    """
    # Check employee status and permissions
    if not employee or not employee.user or not employee.user.is_active:
        return False
    
    # Check MFA and account status
    # ... permission logic would go here
    return True


def process_voice_query(employee, query_text, config=None):
    """
    Process a voice assistant query.
    
    Args:
        employee: HREmployee - The employee making the query
        query_text: str - The voice query text
        config: VoiceAssistantConfiguration - Optional config override
    
    Returns:
        dict - Response with action, text, and TTS data
    """
    # 1. Check permissions
    if not check_voice_assistant_permission(employee):
        return {
            'success': False,
            'error': 'Voice assistant permission denied',
            'action': 'denied'
        }
    
    # 2. Store the query in intent history
    # ... intent recording would go here
    
    # 2. Process the query using NLP
    # ... NLP processing would go here
    
    # 3. Determine intent and entities
    # ... intent recognition would go here
    
    # 4. Execute the appropriate action
    # ... action execution would go here
    
    # 5. Generate response text
    # ... response generation would go here
    
    # 5. Generate TTS audio
    # ... TTS generation would go here
    
    # 5. Store session data
    # ... session management would go here
    
    # Return response
    return {
        'success': True,
        'action': 'query_processed',
        'response_text': 'Your query has been processed',
        'tts_data': None,  # Would contain audio base64 or reference
    }


# ============================================================
# EXPORT FOR REGISTRY
# ============================================================

__all__ = [
    'VoiceAssistantConfiguration',
    'VoiceAssistantSession',
    'VoiceAssistantIntent',
    'VoiceResponseTemplate',
    'check_voice_assistant_permission',
    'process_voice_query',
]