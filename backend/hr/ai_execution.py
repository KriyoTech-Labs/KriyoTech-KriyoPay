import uuid

import requests
from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .hr_permissions import KriyoHREntitlement
from .models import AIAgent, AgentExecution


class ExecutionInput(serializers.Serializer):
    agent_id = serializers.UUIDField()
    prompt = serializers.CharField(max_length=8000)


def execution_payload(row):
    return {
        'id': row.pk, 'agent_id': row.agent_id, 'agent_name': row.agent.agent_name,
        'prompt': row.natural_language_input, 'status': row.status,
        'output': row.ai_output.get('text', ''), 'error': row.error_message,
        'requested_by': row.requested_by_id, 'approved_by': row.approved_by_id,
        'started_at': row.started_at, 'human_approved': row.human_approved,
    }


def run_completion(row):
    config = row.validated_input
    try:
        response = requests.post(
            'https://integrate.api.nvidia.com/v1/chat/completions',
            headers={'Authorization': f'Bearer {settings.NVIDIA_API_KEY}'},
            json={
                'model': config['model_name'],
                'messages': [
                    {'role': 'system', 'content': config['instructions']},
                    {'role': 'user', 'content': row.natural_language_input},
                ],
                'max_tokens': min(config['max_tokens'], 8192),
                'temperature': max(0, min(config['temperature'], 2)),
            },
            timeout=60,
            allow_redirects=False,
        )
        response.raise_for_status()
        result = response.json()
        text = result['choices'][0]['message']['content']
        if not isinstance(text, str) or not text.strip():
            raise ValueError('Empty response')
        row.ai_output = {'text': text}
        usage = result.get('usage') or {}
        row.input_tokens = max(0, int(usage.get('prompt_tokens') or 0))
        row.output_tokens = max(0, int(usage.get('completion_tokens') or 0))
        row.total_tokens = row.input_tokens + row.output_tokens
        row.status = 'completed'
    except (requests.RequestException, ValueError, KeyError, IndexError, TypeError):
        row.status = 'failed'
        row.error_message = 'The model provider could not complete this request.'
        row.error_type = 'provider_error'
    row.completed_at = timezone.now()
    row.save()


def provider_ready(agent):
    return agent.model_provider == AIAgent.ModelProviderChoices.NVIDIA and bool(settings.NVIDIA_API_KEY.strip())


class HRAIExecutions(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request):
        rows = AgentExecution.objects.filter(tenant=request.tenant).select_related('agent', 'requested_by', 'approved_by')[:100]
        return Response([execution_payload(row) for row in rows])

    def post(self, request):
        data = ExecutionInput(data=request.data)
        data.is_valid(raise_exception=True)
        agent = get_object_or_404(AIAgent, tenant=request.tenant, pk=data.validated_data['agent_id'], is_active=True)
        if not provider_ready(agent):
            return Response({'detail': 'Configure an NVIDIA agent and NVIDIA_API_KEY to run requests.'}, status=400)
        row = AgentExecution.objects.create(
            tenant=request.tenant, agent=agent, requested_by=request.user,
            task_id=str(uuid.uuid4()), natural_language_input=data.validated_data['prompt'],
            validated_input={'model_name': agent.model_name, 'instructions': agent.instructions,
                             'max_tokens': agent.max_tokens, 'temperature': agent.temperature},
            status='pending' if agent.require_human_approval else 'running',
        )
        if row.status == 'running':
            run_completion(row)
        return Response(execution_payload(row), status=201)


class HRAIExecutionDecision(APIView):
    permission_classes = [KriyoHREntitlement]

    def post(self, request, execution_id):
        decision = request.data.get('decision')
        if decision not in ('approve', 'reject'):
            return Response({'detail': 'Choose approve or reject.'}, status=400)
        with transaction.atomic():
            row = get_object_or_404(AgentExecution.objects.select_for_update().select_related('agent'),
                                    tenant=request.tenant, pk=execution_id)
            if row.status != 'pending':
                return Response({'detail': 'This request is no longer pending.'}, status=409)
            if row.requested_by_id == request.user.pk:
                return Response({'detail': 'Another HR administrator must review this request.'}, status=403)
            if decision == 'approve' and (not row.agent.is_active or not provider_ready(row.agent)):
                return Response({'detail': 'The agent or provider is unavailable.'}, status=400)
            row.approved_by = request.user
            row.approval_timestamp = timezone.now()
            row.human_approved = decision == 'approve'
            row.status = 'running' if decision == 'approve' else 'cancelled'
            if decision == 'reject':
                row.completed_at = timezone.now()
            row.save()
        if decision == 'approve':
            run_completion(row)
        return Response(execution_payload(row))
