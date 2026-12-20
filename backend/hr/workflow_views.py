from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .hr_permissions import KriyoHREntitlement
from .models import WorkflowDefinition, WorkflowNode, WorkflowConnection


class NodeInput(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    node_type = serializers.ChoiceField(choices=WorkflowNode.NodeType.choices)
    task_type = serializers.ChoiceField(choices=WorkflowNode.TaskType.choices, required=False, allow_blank=True)
    action_type = serializers.ChoiceField(choices=WorkflowNode.ActionType.choices, required=False, allow_blank=True)
    condition_field = serializers.CharField(max_length=100, required=False, allow_blank=True)
    condition_value = serializers.CharField(max_length=200, required=False, allow_blank=True)
    true_target = serializers.IntegerField(min_value=0, required=False, allow_null=True)


class WorkflowInput(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    description = serializers.CharField(max_length=500, required=False, allow_blank=True)
    trigger_type = serializers.ChoiceField(choices=WorkflowDefinition.TriggerType.choices)
    nodes = NodeInput(many=True)

    def validate_nodes(self, nodes):
        if len(nodes) < 2 or len(nodes) > 50:
            raise serializers.ValidationError('Use between 2 and 50 steps.')
        if nodes[0]['node_type'] != 'start' or nodes[-1]['node_type'] != 'end':
            raise serializers.ValidationError('The first step must be Start and the last must be End.')
        if any(n['node_type'] in ('start', 'end') for n in nodes[1:-1]):
            raise serializers.ValidationError('Start and End can only appear once.')
        for index, node in enumerate(nodes):
            if node['node_type'] == 'condition':
                target = node.get('true_target')
                if not node.get('condition_field') or target is None or not index + 1 < target < len(nodes):
                    raise serializers.ValidationError('Conditions need a field and a later true target beyond the next step.')
        return nodes


def workflow_payload(row):
    nodes = list(row.nodes.order_by('order_index'))
    positions = {node.pk: index for index, node in enumerate(nodes)}
    def node_payload(node):
        config = node.condition_config or {}
        return {
            'name': node.name, 'node_type': node.node_type, 'task_type': node.task_type,
            'action_type': node.action_type, 'condition_field': config.get('field', ''),
            'condition_value': config.get('equals', ''), 'true_target': positions.get(
                WorkflowConnection.objects.filter(from_node=node, condition__result=True)
                .values_list('to_node_id', flat=True).first()
            ) if node.node_type == 'condition' else None,
        }
    return {
        'id': row.pk, 'name': row.name, 'description': row.description,
        'trigger_type': row.trigger_type, 'status': row.status,
        'editable': row.status == 'draft' and row.entry_condition.get('builder_format') == 'linear' and not row.instances.exists(),
        'nodes': [node_payload(node) for node in nodes],
    }


class HRWorkflowBuilder(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request, workflow_id=None):
        from .workflow_execution import SUPPORTED_EVENTS
        rows = WorkflowDefinition.objects.filter(tenant=request.tenant)
        if workflow_id:
            return Response(workflow_payload(get_object_or_404(rows, pk=workflow_id)))
        return Response({
            'workflows': [workflow_payload(row) for row in rows[:200]],
            'choices': {
                'triggers': {key: label for key, label in WorkflowDefinition.TriggerType.choices if key in SUPPORTED_EVENTS},
                'nodes': dict(WorkflowNode.NodeType.choices),
                'tasks': dict(WorkflowNode.TaskType.choices),
                'actions': dict(WorkflowNode.ActionType.choices),
            },
        })

    @transaction.atomic
    def post(self, request):
        data = WorkflowInput(data=request.data)
        data.is_valid(raise_exception=True)
        if WorkflowDefinition.objects.filter(tenant=request.tenant, name=data.validated_data['name']).exists():
            return Response({'name': ['A workflow with this name already exists.']}, status=400)
        values = dict(data.validated_data)
        nodes = values.pop('nodes')
        row = WorkflowDefinition.objects.create(tenant=request.tenant, created_by=request.user,
                                                status=WorkflowDefinition.Status.DRAFT,
                                                entry_condition={'builder_format': 'linear'}, **values)
        self.save_nodes(row, nodes)
        return Response(workflow_payload(row), status=201)

    @transaction.atomic
    def patch(self, request, workflow_id):
        row = get_object_or_404(WorkflowDefinition.objects.select_for_update(),
                                tenant=request.tenant, pk=workflow_id)
        if row.status != WorkflowDefinition.Status.DRAFT or row.entry_condition.get('builder_format') != 'linear' or row.instances.exists():
            return Response({'detail': 'Only unused drafts can be edited.'}, status=409)
        data = WorkflowInput(data=request.data)
        data.is_valid(raise_exception=True)
        if WorkflowDefinition.objects.filter(tenant=request.tenant, name=data.validated_data['name']).exclude(pk=row.pk).exists():
            return Response({'name': ['A workflow with this name already exists.']}, status=400)
        values = dict(data.validated_data)
        nodes = values.pop('nodes')
        for key, value in values.items():
            setattr(row, key, value)
        row.save()
        row.nodes.all().delete()
        self.save_nodes(row, nodes)
        return Response(workflow_payload(row))

    @staticmethod
    def save_nodes(row, nodes):
        saved = []
        for index, values in enumerate(nodes):
            values = dict(values)
            field = values.pop('condition_field', '')
            equals = values.pop('condition_value', '')
            values.pop('true_target', None)
            node = WorkflowNode.objects.create(workflow_definition=row, order_index=index,
                condition_config={'field': field, 'equals': equals} if values['node_type'] == 'condition' else {}, **values)
            saved.append(node)
        for index, node in enumerate(saved[:-1]):
            if node.node_type == 'condition':
                WorkflowConnection.objects.create(from_node=node, to_node=saved[nodes[index]['true_target']], condition={'result': True})
                WorkflowConnection.objects.create(from_node=node, to_node=saved[index + 1], condition={'result': False})
            else:
                WorkflowConnection.objects.create(from_node=node, to_node=saved[index + 1], is_default=True)
