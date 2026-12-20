from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import serializers
from django.shortcuts import get_object_or_404

from .hr_permissions import KriyoHREntitlement
from .models import AIAgent, AgentTool, KnowledgeBase, AgentExecution


class AgentSerializer(serializers.ModelSerializer):
    class Meta:
        model = AIAgent
        fields = ('id', 'agent_name', 'description', 'instructions', 'model_provider', 'model_name', 'is_active', 'require_human_approval')
        read_only_fields = ('id',)


class KnowledgeSerializer(serializers.ModelSerializer):
    class Meta:
        model = KnowledgeBase
        fields = ('id', 'title', 'content', 'content_type', 'audience', 'is_published', 'is_active')
        read_only_fields = ('id',)


class ToolSerializer(serializers.ModelSerializer):
    class Meta:
        model = AgentTool
        fields = ('id', 'tool_name', 'tool_type', 'description', 'endpoint_url', 'is_active', 'requires_approval')
        read_only_fields = ('id',)


class HRAIResources(APIView):
    permission_classes = [KriyoHREntitlement]
    resources = {
        'agents': (AIAgent, AgentSerializer),
        'knowledge': (KnowledgeBase, KnowledgeSerializer),
        'tools': (AgentTool, ToolSerializer),
    }

    def resource(self, kind):
        from rest_framework.exceptions import NotFound
        if kind not in self.resources:
            raise NotFound()
        return self.resources[kind]

    def get(self, request, kind, resource_id=None):
        model, serializer = self.resource(kind)
        rows = model.objects.filter(tenant=request.tenant)
        if resource_id:
            return Response(serializer(get_object_or_404(rows, pk=resource_id)).data)
        return Response(serializer(rows[:200], many=True).data)

    def post(self, request, kind):
        model, serializer = self.resource(kind)
        data = serializer(data=request.data)
        data.is_valid(raise_exception=True)
        extras = {'tenant': request.tenant}
        if kind == 'agents':
            extras['created_by'] = request.user
        elif kind == 'knowledge':
            extras['author'] = request.user
        data.save(**extras)
        return Response(data.data, status=201)

    def patch(self, request, kind, resource_id):
        model, serializer = self.resource(kind)
        row = get_object_or_404(model, tenant=request.tenant, pk=resource_id)
        data = serializer(row, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
        return Response(data.data)


class HRAIOverview(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request):
        tenant = request.tenant
        return Response({
            'agents': list(AIAgent.objects.filter(tenant=tenant).values(
                'id', 'agent_name', 'description', 'model_name', 'execution_status', 'is_active'
            )[:200]),
            'knowledge': list(KnowledgeBase.objects.filter(tenant=tenant).values(
                'id', 'title', 'content_type', 'is_published', 'is_active'
            )[:200]),
            'tools': list(AgentTool.objects.filter(tenant=tenant).values(
                'id', 'tool_name', 'tool_type', 'is_active'
            )[:200]),
            'executions': list(AgentExecution.objects.filter(tenant=tenant).order_by('-started_at').values(
                'id', 'status', 'started_at', 'agent__agent_name'
            )[:50]),
        })
