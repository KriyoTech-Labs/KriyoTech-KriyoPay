import uuid

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .hr_permissions import KriyoHREntitlement
from .models import WorkflowDefinition, WorkflowNode, WorkflowConnection, WorkflowInstance, WorkflowExecutionLog
from .workflow_actions import SUPPORTED_TASKS, execute_hr_task, workflow_author

SUPPORTED_EVENTS = {'employee_join', 'leave_request', 'onboarding_start', 'offboarding_start'}


def validate_graph(workflow):
    nodes = list(workflow.nodes.order_by('order_index'))
    positions = {node.pk: index for index, node in enumerate(nodes)}
    if not nodes or nodes[0].node_type != 'start' or nodes[-1].node_type != 'end':
        return 'A workflow must start with Start and finish with End.'
    for index, node in enumerate(nodes):
        if node.node_type not in ('start', 'end', 'condition', 'approval', 'task'):
            return 'This step type cannot run yet.'
        if node.node_type == 'task' and node.task_type not in SUPPORTED_TASKS:
            return 'Choose a supported HR task for each task step.'
        edges = list(WorkflowConnection.objects.filter(from_node=node))
        if node.node_type == 'end':
            if edges or index != len(nodes) - 1:
                return 'End must be the final step without outgoing connections.'
            continue
        if any(positions.get(edge.to_node_id, -1) <= index for edge in edges):
            return 'Connections must point to later steps in this workflow.'
        if node.node_type == 'condition':
            if not node.condition_config.get('field') or len(edges) != 2 or {
                edge.condition.get('result') for edge in edges
            } != {True, False}:
                return 'Each condition needs a field and true and false connections.'
        elif len(edges) != 1:
            return 'Each step needs one outgoing connection.'
    return None


def advance(instance):
    """Advance a locked instance until it finishes or needs a review."""
    data = instance.trigger_data.get('input', {})
    node = instance.current_node
    for _ in range(51):
        if node.node_type == 'approval':
            WorkflowExecutionLog.objects.create(workflow_instance=instance, node=node,
                step_order=node.order_index, status='pending', input_data=data)
            instance.status = 'paused'
            instance.current_node = node
            instance.save(update_fields=['status', 'current_node'])
            return
        result = None
        if node.node_type == 'task':
            try:
                output = execute_hr_task(instance, node)
            except ValueError as exc:
                WorkflowExecutionLog.objects.create(workflow_instance=instance, node=node,
                    step_order=node.order_index, status='failed', error_message=str(exc), completed_at=timezone.now())
                instance.status = 'failed'
                instance.failed_at = timezone.now()
                instance.current_node = node
                instance.save(update_fields=['status', 'failed_at', 'current_node'])
                return
        else:
            output = {}
        if node.node_type == 'condition':
            config = node.condition_config
            field = config['field']
            result = field in data and str(data[field]) == str(config.get('equals', ''))
        WorkflowExecutionLog.objects.create(workflow_instance=instance, node=node,
            step_order=node.order_index, status='completed', input_data=data,
            output_data={'result': result} if result is not None else output, completed_at=timezone.now())
        if node.node_type == 'end':
            instance.status = 'completed'
            instance.completed_at = timezone.now()
            instance.current_node = node
            instance.save(update_fields=['status', 'completed_at', 'current_node'])
            return
        edges = WorkflowConnection.objects.filter(from_node=node)
        if result is not None:
            edges = edges.filter(condition__result=result)
        node = edges.select_related('to_node').get().to_node
    raise ValueError('Workflow exceeded its step limit.')


def instance_payload(instance):
    return {
        'id': instance.pk, 'workflow_id': instance.workflow_definition_id,
        'status': instance.status, 'requested_by': instance.trigger_data.get('requested_by'),
        'current_step': instance.current_node.name if instance.current_node else '',
        'started_at': instance.started_at,
        'logs': list(instance.execution_logs.order_by('step_order').values(
            'node__name', 'status', 'output_data', 'human_approved', 'error_message')),
    }


class WorkflowInput(serializers.Serializer):
    input = serializers.DictField(required=False, default=dict)


class HRWorkflowPublish(APIView):
    permission_classes = [KriyoHREntitlement]

    @transaction.atomic
    def post(self, request, workflow_id):
        row = get_object_or_404(WorkflowDefinition.objects.select_for_update(),
                                tenant=request.tenant, pk=workflow_id)
        if row.status != 'draft' or row.entry_condition.get('builder_format') != 'linear':
            return Response({'detail': 'Only builder drafts can be published.'}, status=409)
        if row.trigger_type not in SUPPORTED_EVENTS:
            return Response({'detail': 'Choose an employee join, leave, onboarding or offboarding trigger.'}, status=400)
        error = validate_graph(row)
        if error:
            return Response({'detail': error}, status=400)
        row.status = 'active'
        row.save(update_fields=['status', 'updated_at'])
        return Response({'status': row.status})


@transaction.atomic
def start_event_workflows(tenant_id, event_type, event_id, employee_id, actor_id):
    workflows = WorkflowDefinition.objects.select_for_update().filter(
        tenant_id=tenant_id, status='active', trigger_type=event_type,
        entry_condition__builder_format='linear',
    )
    for workflow in workflows:
        if workflow.instances.filter(trigger_event=event_id).exists() or validate_graph(workflow):
            continue
        try:
            workflow_author(workflow)
        except ValueError:
            continue
        start = workflow.nodes.order_by('order_index').first()
        instance = WorkflowInstance.objects.create(tenant_id=tenant_id, workflow_definition=workflow,
            current_node=start, status='active', trigger_event=event_id,
            trigger_data={'requested_by': actor_id, 'input': {'employee_id': employee_id, 'event': event_type}})
        advance(instance)


class HRWorkflowRuns(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request, workflow_id=None):
        if workflow_id:
            return Response({'detail': 'Use POST to run a workflow.'}, status=405)
        rows = WorkflowInstance.objects.filter(tenant=request.tenant,
            workflow_definition__entry_condition__builder_format='linear').select_related('current_node')[:100]
        return Response([instance_payload(row) for row in rows])

    @transaction.atomic
    def post(self, request, workflow_id):
        data = WorkflowInput(data=request.data)
        data.is_valid(raise_exception=True)
        workflow = get_object_or_404(WorkflowDefinition.objects.select_for_update(), tenant=request.tenant, pk=workflow_id)
        if workflow.status != 'active' or workflow.entry_condition.get('builder_format') != 'linear':
            return Response({'detail': 'Publish the workflow before running it.'}, status=409)
        error = validate_graph(workflow)
        if error:
            return Response({'detail': error}, status=400)
        start = workflow.nodes.order_by('order_index').first()
        instance = WorkflowInstance.objects.create(tenant=request.tenant, workflow_definition=workflow,
            current_node=start, status='active', trigger_event=str(uuid.uuid4()),
            trigger_data={'requested_by': str(request.user.pk), 'input': data.validated_data['input']})
        advance(instance)
        return Response(instance_payload(instance), status=201)


class HRWorkflowDecision(APIView):
    permission_classes = [KriyoHREntitlement]

    @transaction.atomic
    def post(self, request, instance_id):
        decision = request.data.get('decision')
        if decision not in ('approve', 'reject'):
            return Response({'detail': 'Choose approve or reject.'}, status=400)
        instance = get_object_or_404(WorkflowInstance.objects.select_for_update(),
                                     tenant=request.tenant, pk=instance_id)
        if instance.status != 'paused' or not instance.current_node or instance.current_node.node_type != 'approval':
            return Response({'detail': 'This workflow is not awaiting approval.'}, status=409)
        if instance.trigger_data.get('requested_by') == str(request.user.pk):
            return Response({'detail': 'Another HR administrator must review this step.'}, status=403)
        log = instance.execution_logs.get(node=instance.current_node, status='pending')
        log.status = 'completed' if decision == 'approve' else 'failed'
        log.human_approved = decision == 'approve'
        log.approval_by = request.user
        log.approval_at = timezone.now()
        log.completed_at = timezone.now()
        log.save()
        if decision == 'reject':
            instance.status = 'cancelled'
            instance.cancelled_at = timezone.now()
            instance.save(update_fields=['status', 'cancelled_at'])
        else:
            instance.current_node = WorkflowConnection.objects.select_related('to_node').get(
                from_node=instance.current_node).to_node
            instance.status = 'active'
            instance.save(update_fields=['current_node', 'status'])
            advance(instance)
        return Response(instance_payload(instance))
