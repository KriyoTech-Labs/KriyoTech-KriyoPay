import uuid
from datetime import datetime, timedelta

from django.db import models
from django.conf import settings


class WorkflowEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE)
    event_type = models.CharField(max_length=50)
    event_id = models.UUIDField()
    employee_id = models.UUIDField()
    actor_id = models.UUIDField()
    status = models.CharField(max_length=12, default='pending')
    attempts = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['tenant', 'event_type', 'event_id'], name='uniq_hr_workflow_event')]
        indexes = [models.Index(fields=['status', 'created_at'])]


# ============================================================
# KRIYOHR WORKFLOW ENGINE
# ============================================================

class WorkflowDefinition(models.Model):
    """Template definition for a reusable workflow."""
    
    class TriggerType(models.TextChoices):
        EMPLOYEE_JOIN = 'employee_join', 'Employee Join'
        LEAVE_REQUEST = 'leave_request', 'Leave Request'
        PAYROLL_RUN = 'payroll_run', 'Payroll Run'
        PERFORMANCE_REVIEW = 'performance_review', 'Performance Review'
        ONBOARDING_START = 'onboarding_start', 'Onboarding Start'
        OFFBOARDING_START = 'offboarding_start', 'Offboarding Start'
        COMP_OFF_REQUEST = 'comp_off_request', 'Comp-Off Request'
        LOAN_APPLICATION = 'loan_application', 'Loan Application'
        TAX_DECLARATION = 'tax_declaration', 'Tax Declaration'
        EMPLOYEE_PROMOTION = 'employee_promotion', 'Employee Promotion'
        EMPLOYEE_TRANSFER = 'employee_transfer', 'Employee Transfer'
        ATTENDANCE_CORRECTION = 'attendance_correction', 'Attendance Correction'
        DOCUMENT_UPLOAD = 'document_upload', 'Document Upload'
        BENEFITS_ENROLMENT = 'benefits_enrolment', 'Benefits Enrolment'
        GRIEVANCE_FILED = 'grievance_filed', 'Grievance Filed'
        SURVEY_SUBMITTED = 'survey_submitted', 'Survey Submitted'
    
    class Status(models.TextChoices):
        DRAFT = 'draft', 'Draft'
        ACTIVE = 'active', 'Active'
        INACTIVE = 'inactive', 'Inactive'
        ARCHIVED = 'archived', 'Archived'
    
    class ExecutionMode(models.TextChoices):
        TRIGGER = 'trigger', 'Trigger-Based'
        SCHEDULED = 'scheduled', 'Scheduled'
        EVENT = 'event', 'Event-Based'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='workflow_definitions')
    name = models.CharField(max_length=200, help_text='Workflow name')
    description = models.CharField(max_length=500, blank=True, help_text='Workflow description')
    trigger_type = models.CharField(max_length=30, choices=TriggerType.choices, default=TriggerType.EMPLOYEE_JOIN)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)
    execution_mode = models.CharField(max_length=20, choices=ExecutionMode.choices, default=ExecutionMode.TRIGGER)
    
    # Workflow configuration
    entry_condition = models.JSONField(default=dict, blank=True, help_text='JSON condition for workflow entry')
    exit_condition = models.JSONField(default=dict, blank=True, help_text='JSON condition for workflow exit')
    
    # AI integration
    ai_support_enabled = models.BooleanField(default=True, help_text='Whether AI agent assists this workflow')
    ai_agent_task = models.CharField(max_length=50, blank=True, help_text='AI agent task for this workflow')
    
    # Timing
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='workflow_definitions_created')
    
    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'trigger_type', 'status']),
            models.Index(fields=['tenant', 'status', 'created_at']),
        ]
        constraints = [models.UniqueConstraint(fields=['tenant', 'name'], name='uniq_workflow_definition_tenant_name')]
    
    def __str__(self):
        return f'{self.name} (Tenant: {self.tenant})'


class WorkflowNode(models.Model):
    """Individual node in a workflow definition."""
    
    class NodeType(models.TextChoices):
        START = 'start', 'Start'
        TASK = 'task', 'Task'
        APPROVAL = 'approval', 'Approval'
        AI_DECISION = 'ai_decision', 'AI Decision'
        CONDITION = 'condition', 'Condition'
        DELAY = 'delay', 'Delay'
        NOTIFICATION = 'notification', 'Notification'
        ACTION = 'action', 'Action'
        END = 'end', 'End'
    
    class TaskType(models.TextChoices):
        ONBOARDING_START = 'onboarding_start', 'Create onboarding plan'
        OFFBOARDING_START = 'offboarding_start', 'Create offboarding plan'
        EMPLOYEE_CREATE = 'employee_create', 'Create Employee'
        LEAVE_REQUEST = 'leave_request', 'Submit Leave Request'
        LEAVE_APPROVE = 'leave_approve', 'Approve Leave'
        PAYROLL_PROCESS = 'payroll_process', 'Process Payroll'
        TAX_DECLARATION = 'tax_declaration', 'Submit Tax Declaration'
        DOCUMENT_UPLOAD = 'document_upload', 'Upload Document'
        REIMBURSEMENT_CREATE = 'reimbursement_create', 'Create Reimbursement'
        HELPDESK_TICKET = 'helpdesk_ticket', 'Create Helpdesk Ticket'
        GRIEVANCE_FILE = 'grievance_file', 'File Grievance'
        EMPLOYEE_NOTIFY = 'employee_notify', 'Notify Employee'
        MANAGER_NOTIFY = 'manager_notify', 'Notify Manager'
        SALARY_UPDATE = 'salary_update', 'Update Salary'
        SHIFT_ASSIGNMENT = 'shift_assignment', 'Assign Shift'
        TIMESHEET_SUBMIT = 'timesheet_submit', 'Submit Timesheet'
        TIMESHEET_APPROVE = 'timesheet_approve', 'Approve Timesheet'
        COMP_OFF_CREATE = 'comp_off_create', 'Create Comp-Off Request'
        COMP_OFF_APPROVE = 'comp_off_approve', 'Approve Comp-Off'
        LOAN_APPLY = 'loan_apply', 'Apply for Loan'
        LOAN_APPROVE = 'loan_approve', 'Approve Loan'
        CERTIFICATION_ISSUE = 'certification_issue', 'Issue Certification'
        SURVEY_SEND = 'survey_send', 'Send Survey'
        GOAL_SET = 'goal_set', 'Set Goal'
        KPI_SET = 'kpi_set', 'Set KPI'
    
    class ActionType(models.TextChoices):
        CREATE_EMPLOYEE = 'create_employee', 'Create Employee Record'
        UPDATE_EMPLOYEE = 'update_employee', 'Update Employee Record'
        SEND_EMAIL = 'send_email', 'Send Email'
        SEND_SMS = 'send_sms', 'Send SMS'
        UPDATE_STATUS = 'update_status', 'Update Status'
        ASSIGN_SHIFT = 'assign_shift', 'Assign Shift'
        UPDATE_LEAVE_BALANCE = 'update_leave_balance', 'Update Leave Balance'
        GENERATE_PAYSLIP = 'generate_payslip', 'Generate Payslip'
        CALCULATE_PAYROLL = 'calculate_payroll', 'Calculate Payroll'
        APPROVE_LEAVE = 'approve_leave', 'Approve Leave Request'
        REJECT_LEAVE = 'reject_leave', 'Reject Leave Request'
        APPROVE_COMP_OFF = 'approve_comp_off', 'Approve Comp-Off Request'
        REJECT_COMP_OFF = 'reject_comp_off', 'Reject Comp-Off Request'
        APPROVE_LOAN = 'approve_loan', 'Approve Loan Application'
        REJECT_LOAN = 'reject_loan', 'Reject Loan Application'
        UPDATE_SALARY_COMP = 'update_salary_comp', 'Update Salary Component'
        CREATE_ANNOUNCEMENT = 'create_announcement', 'Create Announcement'
        CREATE_SURVEY = 'create_survey', 'Create Survey'
        ASSIGN_GOAL = 'assign_goal', 'Assign Goal'
        UPDATE_KPI = 'update_kpi', 'Update KPI'
        UPDATE_DOCUMENT_STATUS = 'update_document_status', 'Update Document Status'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workflow_definition = models.ForeignKey('WorkflowDefinition', on_delete=models.CASCADE, related_name='nodes')
    name = models.CharField(max_length=200, help_text='Node name')
    node_type = models.CharField(max_length=20, choices=NodeType.choices, default=NodeType.TASK)
    task_type = models.CharField(max_length=30, choices=TaskType.choices, blank=True, help_text='Type of task (if node_type=TASK)')
    action_type = models.CharField(max_length=30, choices=ActionType.choices, blank=True, help_text='Type of action (if node_type=ACTION)')
    
    # Node configuration
    condition_config = models.JSONField(default=dict, blank=True, help_text='JSON condition for this node (e.g., approval rules, AI prompt)')
    delay_minutes = models.PositiveIntegerField(default=0, blank=True, help_text='Delay in minutes (if node_type=DELAY)')
    ai_prompt = models.TextField(blank=True, help_text='AI system prompt (if node_type=AI_DECISION)')
    ai_model_provider = models.CharField(max_length=20, default='nvidia', blank=True, help_text='AI model provider for AI decision node')
    ai_max_tokens = models.PositiveIntegerField(default=4000, blank=True, help_text='Max tokens for AI decision')
    ai_temperature = models.FloatField(default=0.7, blank=True, help_text='Temperature for AI decision')
    
    # Human approval
    requires_human_approval = models.BooleanField(default=False, help_text='Whether this node requires human approval')
    approval_deadline_minutes = models.PositiveIntegerField(default=1440, blank=True, help_text='Approval deadline in minutes (24h default)')
    escalation_to = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        null=True, blank=True, 
        on_delete=models.SET_NULL, 
        related_name='workflow_escalations',
        help_text='User to escalate approval to'
    )
    
    # Node ordering within workflow
    order_index = models.PositiveIntegerField(default=0, help_text='Order of execution within workflow')
    parent_node = models.ForeignKey(
        'self', 
        null=True, blank=True, 
        on_delete=models.SET_NULL, 
        related_name='child_nodes',
        help_text='Parent node for conditional branches'
    )
    
    # Audit
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        ordering = ['workflow_definition', 'order_index']
        indexes = [
            models.Index(fields=['workflow_definition', 'order_index']),
            models.Index(fields=['node_type', 'workflow_definition']),
        ]
    
    def __str__(self):
        return f'{self.name} ({self.get_node_type_display()}) - Workflow: {self.workflow_definition}'


class WorkflowConnection(models.Model):
    """Connection/edge between workflow nodes defining flow."""
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    from_node = models.ForeignKey('WorkflowNode', on_delete=models.CASCADE, related_name='outgoing_connections')
    to_node = models.ForeignKey('WorkflowNode', on_delete=models.CASCADE, related_name='incoming_connections')
    
    # Connection configuration
    condition = models.JSONField(default=dict, blank=True, help_text='JSON condition for this connection (e.g., approval result, AI output)')
    is_default = models.BooleanField(default=False, help_text='Whether this is the default connection')
    
    # Timing
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        ordering = ['from_node', 'id']
        indexes = [
            models.Index(fields=['from_node']),
            models.Index(fields=['to_node']),
        ]
        constraints = [
            models.UniqueConstraint(fields=['from_node', 'to_node'], name='uniq_workflow_connection')
        ]
    
    def __str__(self):
        return f'{self.from_node} -> {self.to_node}'


class WorkflowInstance(models.Model):
    """Running instance of a workflow definition for a specific employee/entity."""
    
    class Status(models.TextChoices):
        PENDING = 'pending', 'Pending'
        ACTIVE = 'active', 'Active'
        PAUSED = 'paused', 'Paused'
        COMPLETED = 'completed', 'Completed'
        CANCELLED = 'cancelled', 'Cancelled'
        FAILED = 'failed', 'Failed'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='workflow_instances')
    workflow_definition = models.ForeignKey('WorkflowDefinition', on_delete=models.CASCADE, related_name='instances')
    
    # Entity this workflow is for
    employee = models.ForeignKey('HREmployee', null=True, blank=True, on_delete=models.SET_NULL, related_name='workflow_instances')
    trigger_event = models.CharField(max_length=50, blank=True, help_text='The event that triggered this workflow')
    trigger_data = models.JSONField(default=dict, blank=True, help_text='JSON data from the trigger event')
    
    # Workflow state
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    current_node = models.ForeignKey(
        'WorkflowNode', 
        null=True, blank=True, 
        on_delete=models.SET_NULL, 
        related_name='active_instances',
        help_text='Currently executing node'
    )
    completed_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    failed_at = models.DateTimeField(null=True, blank=True)
    
    # Execution tracking
    started_at = models.DateTimeField(auto_now_add=True)
    completed_steps = models.JSONField(default=dict, blank=True, help_text='JSON log of completed steps')
    skipped_steps = models.JSONField(default=dict, blank=True, help_text='JSON log of skipped steps')
    failed_steps = models.JSONField(default=dict, blank=True, help_text='JSON log of failed steps')
    
    # AI tracking
    ai_output = models.JSONField(default=dict, blank=True, help_text='AI agent output at AI decision nodes')
    ai_token_usage = models.PositiveIntegerField(default=0, help_text='Total token usage for AI operations')
    
    # Human approval tracking
    human_approvals = models.JSONField(default=dict, blank=True, help_text='JSON log of human approvals (approver, decision, timestamp)')
    
    # Audit
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        ordering = ['-started_at']
        indexes = [
            models.Index(fields=['tenant', 'workflow_definition', 'status']),
            models.Index(fields=['tenant', 'employee', 'status']),
            models.Index(fields=['tenant', 'status', 'started_at']),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['tenant', 'workflow_definition', 'employee', 'trigger_event'], 
                name='uniq_workflow_instance_tenant_def_emp_event',
                condition=models.Q(status='completed') | models.Q(status='cancelled') | models.Q(status='failed')
            )
        ]
    
    def __str__(self):
        return f'Workflow Instance: {self.workflow_definition} - {self.employee} - {self.status}'


class WorkflowExecutionLog(models.Model):
    """Detailed execution log for workflow steps."""
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workflow_instance = models.ForeignKey('WorkflowInstance', on_delete=models.CASCADE, related_name='execution_logs')
    node = models.ForeignKey('WorkflowNode', on_delete=models.PROTECT, related_name='execution_logs')
    
    # Execution details
    step_order = models.PositiveIntegerField(help_text='Order of this step in the workflow')
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    
    # Input/Output
    input_data = models.JSONField(default=dict, blank=True, help_text='Input data for this step')
    output_data = models.JSONField(default=dict, blank=True, help_text='Output data from this step')
    
    # Status
    status = models.CharField(max_length=20, default='pending', choices=[
        ('pending', 'Pending'),
        ('running', 'Running'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ])
    error_message = models.TextField(blank=True, help_text='Error message if step failed')
    
    # Human approval
    human_approved = models.BooleanField(default=False, help_text='Whether human approved this step')
    approval_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='workflow_approvals')
    approval_at = models.DateTimeField(null=True, blank=True, help_text='Timestamp of human approval')
    
    # AI tracking
    ai_used = models.BooleanField(default=False, help_text='Whether AI was used for this step')
    ai_output_snapshot = models.JSONField(default=dict, blank=True, help_text='AI output snapshot')
    ai_tokens_consumed = models.PositiveIntegerField(default=0, help_text='Tokens consumed by AI for this step')
    
    # Audit
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        ordering = ['workflow_instance', 'step_order']
        indexes = [
            models.Index(fields=['workflow_instance', 'step_order']),
            models.Index(fields=['node', 'workflow_instance']),
        ]
    
    def __str__(self):
        return f'Execution Log {self.step_order}: {self.node} - {self.status}'


# ============================================================
# WORKFLOW TRIGGER HELPERS
# ============================================================

def check_workflow_trigger(trigger_type, employee=None, tenant=None, **kwargs):
    """
    Check if a workflow should be triggered based on event.
    
    Args:
        trigger_type: str - Type of trigger (from WorkflowDefinition.TriggerType)
        employee: HREmployee - Employee related to the trigger
        tenant: Tenant - Tenant instance
        **kwargs: Additional trigger-specific data
    
    Returns:
        WorkflowDefinition or None - Matching workflow definition, or None if no match
    """
    from hr.models import WorkflowDefinition
    
    if tenant is not None:
        workflows = WorkflowDefinition.objects.filter(
            tenant=tenant,
            trigger_type=trigger_type,
            status=WorkflowDefinition.Status.ACTIVE
        )
        
        for workflow in workflows:
            # Check entry condition
            entry_condition = workflow.entry_condition or {}
            if not check_condition(entry_condition, trigger_type, employee=employee, **kwargs):
                continue
            
            # Check exit condition - shouldn't trigger if already active
            exit_condition = workflow.exit_condition or {}
            if exit_condition and check_condition(exit_condition, trigger_type, employee=employee, **kwargs):
                continue
            
            return workflow
    
    return None


def check_condition(condition, trigger_type, employee=None, **kwargs):
    """Check if a condition matches the trigger event."""
    if not condition:
        return True
    
    # Simple condition checking - extend as needed
    condition_type = condition.get('type', 'and')
    
    if condition_type == 'and':
        results = []
        for key, value in condition.get('conditions', {}).items():
            result = evaluate_condition_key(key, value, employee=employee, **kwargs)
            results.append(result)
        return all(results)
    
    elif condition_type == 'or':
        results = []
        for key, value in condition.get('conditions', {}).items():
            result = evaluate_condition_key(key, value, employee=employee, **kwargs)
            results.append(result)
        return any(results)
    
    return True


def evaluate_condition_key(key, value, employee=None, **kwargs):
    """Evaluate a single condition key."""
    # This is a simplified evaluator - extend for production use
    # Example conditions: {'employee__status': 'ACTIVE', 'period_month': 5}
    
    field_parts = key.split('__')
    field_name = field_parts[-1]
    
    if len(field_parts) == 2:
        related_field = field_parts[0]
        # Related field check
        if related_field == 'employee' and employee:
            field_value = getattr(employee, field_name, None)
        else:
            return False
    else:
        if employee:
            field_value = getattr(employee, field_name, None)
        else:
            field_value = kwargs.get(field_name)
    
    if field_value is None:
        return value is None
    
    # Type comparison
    if isinstance(value, bool):
        return bool(field_value) == value
    elif isinstance(value, str):
        return str(field_value).lower() == value.lower()
    elif isinstance(value, (int, float)):
        return float(field_value) == float(value)
    elif isinstance(value, list):
        return field_value in value
    
    return str(field_value) == str(value)


# ============================================================
# WORKFLOW ENGINE UTILITIES
# ============================================================

def execute_workflow_step(workflow_instance_id, node_id, input_data=None):
    """
    Execute a single workflow step.
    
    Args:
        workflow_instance_id: UUID - The workflow instance
        node_id: UUID - The node to execute
        input_data: dict - Input data for the node
    
    Returns:
        dict - Execution result with status, output, and next nodes
    """
    from hr.models import (
        WorkflowInstance, WorkflowNode, WorkflowConnection, 
        WorkflowExecutionLog
    )
    
    try:
        instance = WorkflowInstance.objects.get(id=workflow_instance_id)
        node = WorkflowNode.objects.get(id=node_id, workflow_definition=instance.workflow_definition)
    except (WorkflowInstance.DoesNotExist, WorkflowNode.DoesNotExist):
        return {'status': 'error', 'error': 'Workflow instance or node not found'}
    
    # Create execution log
    log = WorkflowExecutionLog.objects.create(
        workflow_instance=instance,
        node=node,
        step_order=instance.completed_steps.__len__() if instance.completed_steps else 0,
        input_data=input_data or {},
        status='running',
    )
    
    # Determine next nodes based on connections
    next_nodes = WorkflowConnection.objects.filter(from_node=node)
    
    # If no connections, this is an end node
    if not next_nodes.exists():
        # Mark as completed
        instance.status = WorkflowInstance.Status.COMPLETED
        instance.completed_at = datetime.now()
        instance.save(update_fields=['status', 'completed_at'])
        
        log.status = 'completed'
        log.completed_at = datetime.now()
        log.save(update_fields=['status', 'completed_at'])
        
        return {
            'status': 'completed',
            'output_data': {},
            'next_nodes': [],
            'log_id': log.id,
        }
    
    # Determine which connection to follow based on condition
    if len(next_nodes) == 1:
        # Single connection - follow it
        connection = next_nodes[0]
        output_data = {}
        if input_data:
            # Apply connection condition
            condition = connection.condition or {}
            if condition:
                # Simple condition evaluation
                if evaluate_connection_condition(condition, input_data):
                    output_data = input_data
        
        # Log completion
        log.status = 'completed'
        log.output_data = output_data
        log.completed_at = datetime.now()
        log.save(update_fields=['status', 'output_data', 'completed_at'])
        
        return {
            'status': 'completed',
            'output_data': output_data,
            'next_nodes': [connection.to_node.id],
            'log_id': log.id,
        }
    
    # Multiple connections - need condition evaluation
    # For now, return the first available connection
    # In production, evaluate conditions to determine the path
    first_connection = next_nodes.first()
    
    output_data = {}
    if input_data:
        condition = first_connection.condition or {}
        if condition and evaluate_connection_condition(condition, input_data):
            output_data = input_data
    
    # Log completion
    log.status = 'completed'
    log.output_data = output_data
    log.completed_at = datetime.now()
    log.save(update_fields=['status', 'output_data', 'completed_at'])
    
    return {
        'status': 'completed',
        'output_data': output_data,
        'next_nodes': [first_connection.to_node.id],
        'log_id': log.id,
    }


def evaluate_connection_condition(condition, input_data):
    """Evaluate a connection condition against input data."""
    if not condition:
        return True
    
    condition_type = condition.get('type', 'and')
    
    if condition_type == 'and':
        results = []
        for key, value in condition.get('conditions', {}).items():
            result = evaluate_condition_key(key, value, **input_data)
            results.append(result)
        return all(results)
    
    elif condition_type == 'or':
        results = []
        for key, value in condition.get('conditions', {}).items():
            result = evaluate_condition_key(key, value, **input_data)
            results.append(result)
        return any(results)
    
    return True


def trigger_workflow(workflow_definition_id, employee_id=None, trigger_data=None):
    """
    Create a new workflow instance and start execution.
    
    Args:
        workflow_definition_id: UUID - The workflow definition to trigger
        employee_id: int - Employee ID (if applicable)
        trigger_data: dict - Trigger event data
    
    Returns:
        WorkflowInstance - The created workflow instance
    """
    from hr.models import (
        WorkflowDefinition, WorkflowInstance, WorkflowNode, 
        WorkflowExecutionLog
    )
    
    try:
        workflow_def = WorkflowDefinition.objects.get(id=workflow_definition_id)
    except WorkflowDefinition.DoesNotExist:
        return None
    
    # Create workflow instance
    instance = WorkflowInstance.objects.create(
        tenant=workflow_def.tenant,
        workflow_definition=workflow_def,
        employee_id=employee_id,
        trigger_event=trigger_data.get('event', '') if trigger_data else '',
        trigger_data=trigger_data or {},
        status=WorkflowInstance.Status.PENDING,
    )
    
    # Find the start node
    start_nodes = WorkflowNode.objects.filter(
        workflow_definition=workflow_def,
        node_type=WorkflowNode.NodeType.START
    )
    
    if not start_nodes.exists():
        # Mark as failed if no start node
        instance.status = WorkflowInstance.Status.FAILED
        instance.failed_at = datetime.now()
        instance.save(update_fields=['status', 'failed_at'])
        return instance
    
    # Start with the first start node
    start_node = start_nodes.first()
    instance.current_node = start_node
    instance.save(update_fields=['current_node'])
    
    # Create initial execution log
    WorkflowExecutionLog.objects.create(
        workflow_instance=instance,
        node=start_node,
        step_order=0,
        input_data=trigger_data or {},
        status='running',
    )
    
    return instance


# ============================================================
# EXPORT FOR REGISTRY
# ============================================================

# Export the model classes for use in other modules
__all__ = [
    'WorkflowDefinition',
    'WorkflowNode', 
    'WorkflowConnection',
    'WorkflowInstance',
    'WorkflowExecutionLog',
    'check_workflow_trigger',
    'trigger_workflow',
    'execute_workflow_step',
]
