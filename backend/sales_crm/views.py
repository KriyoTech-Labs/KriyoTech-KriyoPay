from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.db import transaction
from django.db.models import Q, Sum, Count, Avg
from django.http import HttpResponse, HttpResponseRedirect
from django.utils import timezone
from rest_framework import generics, permissions, status
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import HasTenantMembership
from .models import (
    Activity, Company, Contact, Lead, Opportunity, Task,
    SalesPipeline, SalesPipelineStage, SalesLeadSource, SalesLeadScore,
    SalesAgentConfiguration, SalesAgentExecution,
    SalesEmailTemplate, SalesCampaign, SalesCampaignRecipient,
    SalesCommunication, SalesAutomation, SalesAutomationExecution,
    SalesSuppressionEntry,
)
from .serializers import (
    ActivitySerializer, CompanySerializer, ContactSerializer, LeadSerializer, OpportunitySerializer, TaskSerializer,
    SalesPipelineSerializer, SalesPipelineStageSerializer, SalesPipelineStageCreateSerializer,
    SalesLeadSourceSerializer, SalesLeadScoreSerializer,
    SalesAgentConfigurationSerializer, SalesAgentExecutionSerializer,
    SalesEmailTemplateSerializer,
    SalesCampaignSerializer, SalesCampaignCreateSerializer, SalesCampaignRecipientSerializer,
    SalesCommunicationSerializer, SalesCommunicationCreateSerializer,
    SalesAutomationSerializer, SalesAutomationCreateSerializer, SalesAutomationExecutionSerializer,
    SalesSuppressionEntrySerializer,
    DashboardMetricsSerializer, LeadTimeseriesSerializer, PipelineStageSerializer,
    LeadSourceDistributionSerializer, SalespersonPerformanceSerializer,
)

from .ai_services import (
    SalesAIConfig,
    LeadDiscoveryService,
    DiscoveryCriteria,
    CompanyResearchService,
    LeadQualificationService,
    SalesAssistantService,
    OutreachService,
)


class StandardResultsSetPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = 'page_size'
    max_page_size = 100


class TenantListCreate(generics.ListCreateAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        return self.model.objects.filter(tenant=self.request.tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.tenant)


class TenantDetail(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    lookup_field = 'id'

    def get_queryset(self):
        return self.model.objects.filter(tenant=self.request.tenant)

    def perform_destroy(self, instance):
        if hasattr(instance, 'archived'):
            instance.archived = True
            instance.save(update_fields=['archived', 'updated_at'])
        else:
            instance.delete()


# --- Leads ---
class Leads(TenantListCreate):
    model = Lead
    serializer_class = LeadSerializer

    def get_queryset(self):
        rows = super().get_queryset()
        rows = rows.filter(archived=False)
        for field in ('status', 'industry', 'source', 'owner', 'business_type', 'city', 'state', 'ai_qualification_category'):
            value = self.request.query_params.get(field)
            if value:
                rows = rows.filter(**{field: value})
        search = self.request.query_params.get('search')
        if search:
            rows = rows.filter(Q(first_name__icontains=search) | Q(last_name__icontains=search) |
                             Q(company_name__icontains=search) | Q(email__icontains=search))
        return rows.select_related('company', 'owner')


class LeadDetail(TenantDetail):
    model = Lead
    serializer_class = LeadSerializer


class ConvertLead(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request, lead_id):
        lead = generics.get_object_or_404(Lead.objects.select_for_update(), tenant=request.tenant, id=lead_id)
        if lead.status != Lead.Status.QUALIFIED:
            return Response({'detail': 'Only qualified leads can be converted.'}, status=400)
        company = lead.company
        if company is None:
            company = Company.objects.create(
                tenant=request.tenant,
                name=lead.company_name or f'{lead.first_name} {lead.last_name}'.strip(),
                industry=lead.industry,
                website=lead.website,
                city=lead.city,
                state=lead.state,
                country=lead.country,
                owner=lead.owner,
                notes=lead.notes,
            )
        contact = Contact.objects.create(
            tenant=request.tenant,
            company=company,
            first_name=lead.first_name,
            last_name=lead.last_name,
            email=lead.email,
            phone=lead.phone,
            is_primary=True,
        )
        # Get or create default pipeline
        pipeline = SalesPipeline.objects.filter(tenant=request.tenant, is_default=True).first()
        opportunity = Opportunity.objects.create(
            tenant=request.tenant,
            company=company,
            contact=contact,
            owner=lead.owner,
            name=f'{company.name} opportunity',
            value=lead.estimated_value or 0,
            pipeline=pipeline,
            description=f'Converted from lead {lead.id}',
        )
        lead.company = company
        lead.status = Lead.Status.CONVERTED
        lead.save(update_fields=['company', 'status', 'updated_at'])
        Activity.objects.create(
            tenant=request.tenant,
            lead=lead,
            company=company,
            contact=contact,
            opportunity=opportunity,
            kind='LEAD_CONVERTED',
            subject='Lead converted',
            details='Created company, contact, and opportunity.',
            created_by=request.user,
        )
        return Response({
            'lead_id': str(lead.id),
            'company_id': str(company.id),
            'contact_id': str(contact.id),
            'opportunity_id': str(opportunity.id),
        }, status=201)


class LeadBulkAssign(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request):
        lead_ids = request.data.get('lead_ids', [])
        owner_id = request.data.get('owner_id')
        if not lead_ids:
            return Response({'detail': 'lead_ids required'}, status=400)
        leads = Lead.objects.filter(tenant=request.tenant, id__in=lead_ids)
        updated = leads.update(owner_id=owner_id, updated_at=timezone.now())
        return Response({'updated': updated})


class LeadBulkUpdate(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request):
        lead_ids = request.data.get('lead_ids', [])
        status_value = request.data.get('status')
        if not lead_ids or not status_value:
            return Response({'detail': 'lead_ids and status required'}, status=400)
        if status_value not in Lead.Status.values:
            return Response({'detail': 'Invalid status'}, status=400)
        leads = Lead.objects.filter(tenant=request.tenant, id__in=lead_ids)
        updated = leads.update(status=status_value, updated_at=timezone.now())
        return Response({'updated': updated})


class LeadImport(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        import csv
        import io

        file = request.FILES.get('file')
        if not file:
            return Response({'detail': 'File required'}, status=400)

        decoded = file.read().decode('utf-8')
        reader = csv.DictReader(io.StringIO(decoded))

        created = 0
        errors = []
        for i, row in enumerate(reader):
            try:
                Lead.objects.create(
                    tenant=request.tenant,
                    first_name=row.get('first_name', ''),
                    last_name=row.get('last_name', ''),
                    company_name=row.get('company_name', ''),
                    email=row.get('email', ''),
                    phone=row.get('phone', ''),
                    website=row.get('website', ''),
                    industry=row.get('industry', ''),
                    city=row.get('city', ''),
                    state=row.get('state', ''),
                    country=row.get('country', ''),
                    source=row.get('source', 'IMPORT'),
                    business_type=row.get('business_type', ''),
                    status=row.get('status', Lead.Status.NEW),
                    estimated_value=row.get('estimated_value') or None,
                    notes=row.get('notes', ''),
                    owner_id=row.get('owner_id') or None,
                )
                created += 1
            except Exception as e:
                errors.append({'row': i + 1, 'error': str(e)})

        return Response({'created': created, 'errors': errors})


class LeadExport(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request):
        import csv
        from django.http import HttpResponse

        response = HttpResponse(content_type='text/csv')
        response['Content-Disposition'] = 'attachment; filename="leads.csv"'

        writer = csv.writer(response)
        writer.writerow([
            'id', 'first_name', 'last_name', 'company_name', 'email', 'phone',
            'website', 'industry', 'city', 'state', 'country', 'source',
            'business_type', 'status', 'score', 'estimated_value', 'owner_id',
            'notes', 'created_at'
        ])

        leads = Lead.objects.filter(tenant=request.tenant, archived=False).values_list(
            'id', 'first_name', 'last_name', 'company_name', 'email', 'phone',
            'website', 'industry', 'city', 'state', 'country', 'source',
            'business_type', 'status', 'score', 'estimated_value', 'owner_id',
            'notes', 'created_at'
        )
        for lead in leads:
            writer.writerow(lead)

        return response


class LeadDuplicates(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request):
        # Find leads with same email or phone
        from django.db.models import Count
        duplicates = Lead.objects.filter(
            tenant=request.tenant, archived=False
        ).values('email', 'phone').annotate(
            count=Count('id')
        ).filter(count__gt=1)

        results = []
        for dup in duplicates:
            leads = Lead.objects.filter(
                tenant=request.tenant, archived=False,
                email=dup['email'], phone=dup['phone']
            ).values('id', 'first_name', 'last_name', 'company_name', 'email', 'phone', 'created_at')
            results.append({
                'email': dup['email'],
                'phone': dup['phone'],
                'count': dup['count'],
                'leads': list(leads)
            })

        return Response({'duplicates': results})


class LeadActivities(generics.ListCreateAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = ActivitySerializer

    def get_queryset(self):
        lead_id = self.kwargs['lead_id']
        return Activity.objects.filter(tenant=self.request.tenant, lead_id=lead_id).select_related('created_by')

    def perform_create(self, serializer):
        lead_id = self.kwargs['lead_id']
        lead = generics.get_object_or_404(Lead, tenant=self.request.tenant, id=lead_id)
        serializer.save(tenant=self.request.tenant, created_by=self.request.user, lead=lead)


class LeadScore(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request, lead_id):
        lead = generics.get_object_or_404(Lead, tenant=request.tenant, id=lead_id)
        scores = SalesLeadScore.objects.filter(lead=lead).order_by('-created_at')
        serializer = SalesLeadScoreSerializer(scores, many=True)
        return Response({
            'current_score': lead.ai_score,
            'category': lead.ai_qualification_category,
            'reasoning': lead.ai_score_reasoning,
            'missing_info': lead.ai_missing_info,
            'recommended_action': lead.ai_recommended_action,
            'last_scored_at': lead.ai_last_scored_at,
            'history': serializer.data
        })


class LeadRescore(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def post(self, request, lead_id):
        lead = generics.get_object_or_404(Lead, tenant=request.tenant, id=lead_id)
        service = LeadQualificationService()
        result = service.qualify_lead(request.tenant, lead_id, request.user)
        return Response({
            'detail': 'Re-scoring completed',
            'lead_id': str(lead.id),
            'score': result.score,
            'category': result.category,
            'reasoning': result.reasoning,
        })


# --- AI Lead Discovery ---
class LeadDiscovery(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def post(self, request):
        """Discover new leads using AI based on criteria."""
        try:
            criteria = DiscoveryCriteria(
                industry=request.data.get('industry', ''),
                location=request.data.get('location', ''),
                business_type=request.data.get('business_type', ''),
                company_size=request.data.get('company_size', ''),
                target_profile=request.data.get('target_profile', ''),
                services_offered=request.data.get('services_offered', ''),
                keywords=request.data.get('keywords', []),
                max_results=request.data.get('max_results', 50),
            )

            service = LeadDiscoveryService()
            leads = service.discover_leads(request.tenant, criteria, request.user)

            return Response({
                'leads_found': len(leads),
                'leads': [
                    {
                        'id': str(l.id),
                        'first_name': l.first_name,
                        'last_name': l.last_name,
                        'company_name': l.company_name,
                        'email': l.email,
                        'phone': l.phone,
                        'industry': l.industry,
                        'city': l.city,
                        'state': l.state,
                        'confidence_score': l.lead_source_detail.get('confidence_score', 0) if l.lead_source_detail else 0,
                    }
                    for l in leads
                ]
            })
        except Exception as e:
            logger.error(f"Lead discovery failed: {e}")
            return Response({'detail': str(e)}, status=500)


class LeadDiscoveryHistory(generics.ListAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = SalesAgentExecutionSerializer
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        return SalesAgentExecution.objects.filter(
            tenant=self.request.tenant, type='DISCOVERY'
        ).select_related('triggered_by')


# --- AI Company Research ---
class CompanyResearch(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request, company_id):
        company = generics.get_object_or_404(Company, tenant=request.tenant, id=company_id)
        service = CompanyResearchService()
        result = service.research_company(request.tenant, company_id, request.user)
        return Response({
            'summary': result.summary,
            'industry_classification': result.industry_classification,
            'potential_needs': result.potential_needs,
            'evidence_urls': result.evidence_urls,
            'verified_facts': result.verified_facts,
            'ai_hypotheses': result.ai_hypotheses,
            'confidence_score': result.confidence_score,
        })


# --- AI Lead Qualification ---
class LeadQualify(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def post(self, request, lead_id):
        lead = generics.get_object_or_404(Lead, tenant=request.tenant, id=lead_id)
        service = LeadQualificationService()
        result = service.qualify_lead(request.tenant, lead_id, request.user)
        return Response({
            'score': result.score,
            'category': result.category,
            'factors': result.factors,
            'reasoning': result.reasoning,
            'missing_info': result.missing_info,
            'recommended_action': result.recommended_action,
        })

    def get(self, request, lead_id):
        lead = generics.get_object_or_404(Lead, tenant=request.tenant, id=lead_id)
        scores = SalesLeadScore.objects.filter(lead=lead).order_by('-created_at')
        serializer = SalesLeadScoreSerializer(scores, many=True)
        return Response({
            'current_score': lead.ai_score,
            'category': lead.ai_qualification_category,
            'reasoning': lead.ai_score_reasoning,
            'missing_info': lead.ai_missing_info,
            'recommended_action': lead.ai_recommended_action,
            'last_scored_at': lead.ai_last_scored_at,
            'history': serializer.data
        })


# --- AI Assistant Chat ---
class AssistantChat(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def post(self, request):
        messages = request.data.get('messages', [])
        if not messages:
            return Response({'detail': 'messages required'}, status=400)

        service = SalesAssistantService()
        result = service.chat(request.tenant, request.user, messages)
        return Response({
            'answer': result.answer,
            'sources': result.sources,
            'context': result.context,
            'tool_calls': result.tool_calls,
        })


# --- AI Email Generation ---
class GenerateEmail(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def post(self, request):
        lead_id = request.data.get('lead_id')
        contact_id = request.data.get('contact_id')
        email_type = request.data.get('type', 'INTRO')
        tone = request.data.get('tone', 'PROFESSIONAL')

        if not lead_id:
            return Response({'detail': 'lead_id required'}, status=400)

        service = OutreachService()
        result = service.generate_email(
            request.tenant, lead_id, contact_id, email_type, tone, request.user
        )
        return Response(result)


# --- Companies ---
class Companies(TenantListCreate):
    model = Company
    serializer_class = CompanySerializer

    def get_queryset(self):
        rows = super().get_queryset()
        rows = rows.filter(archived=False)
        for field in ('industry', 'relationship_status', 'owner', 'city', 'state'):
            value = self.request.query_params.get(field)
            if value:
                rows = rows.filter(**{field: value})
        search = self.request.query_params.get('search')
        if search:
            rows = rows.filter(Q(name__icontains=search) | Q(gstin__icontains=search))
        return rows.select_related('owner')


class CompanyDetail(TenantDetail):
    model = Company
    serializer_class = CompanySerializer


class CompanyResearch(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request, company_id):
        company = generics.get_object_or_404(Company, tenant=request.tenant, id=company_id)
        # Placeholder for AI research trigger
        execution = SalesAgentExecution.objects.create(
            tenant=request.tenant,
            type='RESEARCH',
            status='RUNNING',
            input_params={'company_id': str(company.id)},
            triggered_by=request.user,
        )
        # TODO: Call AI research service
        execution.status = 'COMPLETED'
        execution.completed_at = timezone.now()
        execution.output_summary = {'message': 'Research completed (placeholder)'}
        execution.companies_researched = 1
        execution.save()
        return Response({'detail': 'Research triggered', 'execution_id': str(execution.id)})


# --- Contacts ---
class Contacts(TenantListCreate):
    model = Contact
    serializer_class = ContactSerializer

    def get_queryset(self):
        rows = super().get_queryset()
        company_id = self.request.query_params.get('company')
        if company_id:
            rows = rows.filter(company_id=company_id)
        search = self.request.query_params.get('search')
        if search:
            rows = rows.filter(Q(first_name__icontains=search) | Q(last_name__icontains=search) | Q(email__icontains=search))
        return rows.select_related('company')


class ContactDetail(TenantDetail):
    model = Contact
    serializer_class = ContactSerializer


# --- Opportunities ---
class Opportunities(TenantListCreate):
    model = Opportunity
    serializer_class = OpportunitySerializer

    def get_queryset(self):
        rows = super().get_queryset()
        for field in ('stage', 'pipeline', 'owner', 'company'):
            value = self.request.query_params.get(field)
            if value:
                rows = rows.filter(**{field: value})
        search = self.request.query_params.get('search')
        if search:
            rows = rows.filter(Q(name__icontains=search))
        return rows.select_related('company', 'contact', 'owner', 'pipeline')


class OpportunityDetail(TenantDetail):
    model = Opportunity
    serializer_class = OpportunitySerializer


class OpportunityStageChange(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def patch(self, request, id):
        opportunity = generics.get_object_or_404(Opportunity, tenant=request.tenant, id=id)
        new_stage = request.data.get('stage')
        if not new_stage:
            return Response({'detail': 'stage required'}, status=400)

        valid_stages = [s[0] for s in Opportunity.Stage.choices]
        if new_stage not in valid_stages:
            return Response({'detail': 'Invalid stage'}, status=400)

        old_stage = opportunity.stage
        opportunity.stage = new_stage

        # Update probability based on pipeline stage if available
        if opportunity.pipeline:
            stage_obj = opportunity.pipeline.stages.filter(name__iexact=new_stage).first()
            if stage_obj:
                opportunity.probability = stage_obj.probability

        opportunity.save(update_fields=['stage', 'probability', 'updated_at'])

        Activity.objects.create(
            tenant=request.tenant,
            opportunity=opportunity,
            company=opportunity.company,
            kind='STAGE_CHANGED',
            subject=f'Stage changed: {old_stage} → {new_stage}',
            details=f'Opportunity moved from {old_stage} to {new_stage}',
            created_by=request.user,
        )

        return Response(OpportunitySerializer(opportunity).data)


# --- Pipelines ---
class Pipelines(TenantListCreate):
    model = SalesPipeline
    serializer_class = SalesPipelineSerializer


class PipelineDetail(TenantDetail):
    model = SalesPipeline
    serializer_class = SalesPipelineSerializer


class PipelineStages(generics.ListCreateAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = SalesPipelineStageCreateSerializer

    def get_queryset(self):
        pipeline_id = self.kwargs['pipeline_id']
        return SalesPipelineStage.objects.filter(pipeline_id=pipeline_id, pipeline__tenant=self.request.tenant)

    def perform_create(self, serializer):
        pipeline_id = self.kwargs['pipeline_id']
        pipeline = generics.get_object_or_404(SalesPipeline, tenant=self.request.tenant, id=pipeline_id)
        serializer.save(pipeline=pipeline)


class PipelineStageDetail(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = SalesPipelineStageCreateSerializer
    lookup_field = 'id'

    def get_queryset(self):
        pipeline_id = self.kwargs['pipeline_id']
        return SalesPipelineStage.objects.filter(pipeline_id=pipeline_id, pipeline__tenant=self.request.tenant)


class PipelineReorder(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request, pipeline_id):
        pipeline = generics.get_object_or_404(SalesPipeline, tenant=request.tenant, id=pipeline_id)
        stage_orders = request.data.get('stage_orders', [])  # [{'id': uuid, 'order': int}, ...]

        for item in stage_orders:
            stage_id = item.get('id')
            order = item.get('order')
            if stage_id and order is not None:
                SalesPipelineStage.objects.filter(pipeline=pipeline, id=stage_id).update(order=order)

        return Response({'detail': 'Stages reordered'})


# --- Lead Sources ---
class LeadSources(TenantListCreate):
    model = SalesLeadSource
    serializer_class = SalesLeadSourceSerializer


class LeadSourceDetail(TenantDetail):
    model = SalesLeadSource
    serializer_class = SalesLeadSourceSerializer


# --- Activities ---
class Activities(TenantListCreate):
    model = Activity
    serializer_class = ActivitySerializer

    def get_queryset(self):
        rows = super().get_queryset()
        for field in ('kind', 'lead', 'company', 'opportunity', 'contact'):
            value = self.request.query_params.get(field)
            if value:
                rows = rows.filter(**{field: value})
        return rows.select_related('lead', 'company', 'opportunity', 'contact', 'created_by')

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.tenant, created_by=self.request.user)


# --- Tasks ---
class Tasks(TenantListCreate):
    model = Task
    serializer_class = TaskSerializer

    def get_queryset(self):
        rows = super().get_queryset()
        for field in ('lead', 'opportunity', 'contact', 'assigned_to', 'type', 'priority'):
            value = self.request.query_params.get(field)
            if value:
                rows = rows.filter(**{field: value})
        status = self.request.query_params.get('status')
        if status == 'pending':
            rows = rows.filter(completed_at__isnull=True)
        elif status == 'completed':
            rows = rows.filter(completed_at__isnull=False)
        due_before = self.request.query_params.get('due_before')
        if due_before:
            rows = rows.filter(due_at__lte=due_before)
        return rows.select_related('lead', 'opportunity', 'contact', 'assigned_to', 'created_by')


class TaskDetail(TenantDetail):
    model = Task
    serializer_class = TaskSerializer


class TaskComplete(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request, pk):
        task = generics.get_object_or_404(Task, tenant=request.tenant, pk=pk)
        if task.completed_at:
            return Response({'detail': 'Task already completed'}, status=400)
        task.completed_at = timezone.now()
        task.save(update_fields=['completed_at', 'updated_at'])
        Activity.objects.create(
            tenant=request.tenant,
            lead=task.lead,
            opportunity=task.opportunity,
            contact=task.contact,
            kind='TASK_COMPLETED',
            subject=f'Task completed: {task.title}',
            details='',
            created_by=request.user,
        )
        return Response(TaskSerializer(task).data)


class UpcomingTasks(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request):
        days = int(request.query_params.get('days', 7))
        due_before = timezone.now() + timezone.timedelta(days=days)
        tasks = Task.objects.filter(
            tenant=request.tenant,
            completed_at__isnull=True,
            due_at__lte=due_before
        ).select_related('lead', 'opportunity', 'contact', 'assigned_to').order_by('due_at')[:50]
        return Response(TaskSerializer(tasks, many=True).data)


# --- AI Agent Configuration ---
class AgentConfig(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request):
        config, _ = SalesAgentConfiguration.objects.get_or_create(tenant=request.tenant)
        return Response(SalesAgentConfigurationSerializer(config).data)

    def patch(self, request):
        config, _ = SalesAgentConfiguration.objects.get_or_create(tenant=request.tenant)
        serializer = SalesAgentConfigurationSerializer(config, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class AgentExecutions(generics.ListAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = SalesAgentExecutionSerializer
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        return SalesAgentExecution.objects.filter(tenant=self.request.tenant).select_related('triggered_by')


# --- Email Templates ---
class EmailTemplates(TenantListCreate):
    model = SalesEmailTemplate
    serializer_class = SalesEmailTemplateSerializer


class EmailTemplateDetail(TenantDetail):
    model = SalesEmailTemplate
    serializer_class = SalesEmailTemplateSerializer


# --- Campaigns ---
class Campaigns(TenantListCreate):
    serializer_class = SalesCampaignSerializer

    def get_queryset(self):
        rows = SalesCampaign.objects.filter(tenant=self.request.tenant)
        status = self.request.query_params.get('status')
        if status:
            rows = rows.filter(status=status)
        return rows.select_related('email_template', 'created_by').prefetch_related('recipients')


class CampaignDetail(TenantDetail):
    model = SalesCampaign
    serializer_class = SalesCampaignSerializer


class CampaignLaunch(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request, id):
        campaign = generics.get_object_or_404(SalesCampaign, tenant=request.tenant, id=id)
        if campaign.status != SalesCampaign.Status.DRAFT:
            return Response({'detail': 'Only draft campaigns can be launched'}, status=400)
        campaign.status = SalesCampaign.Status.SCHEDULED
        campaign.start_date = campaign.start_date or timezone.now()
        campaign.save(update_fields=['status', 'start_date', 'updated_at'])
        # TODO: Trigger campaign sending task
        return Response({'detail': 'Campaign scheduled', 'status': campaign.status})


class CampaignPause(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def post(self, request, id):
        campaign = generics.get_object_or_404(SalesCampaign, tenant=request.tenant, id=id)
        if campaign.status not in [SalesCampaign.Status.RUNNING, SalesCampaign.Status.SCHEDULED]:
            return Response({'detail': 'Cannot pause campaign in current status'}, status=400)
        campaign.status = SalesCampaign.Status.PAUSED
        campaign.save(update_fields=['status', 'updated_at'])
        return Response({'detail': 'Campaign paused', 'status': campaign.status})


class CampaignRecipients(generics.ListCreateAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = SalesCampaignRecipientSerializer

    def get_queryset(self):
        campaign_id = self.kwargs['campaign_id']
        return SalesCampaignRecipient.objects.filter(campaign_id=campaign_id, campaign__tenant=self.request.tenant)

    def perform_create(self, serializer):
        campaign_id = self.kwargs['campaign_id']
        campaign = generics.get_object_or_404(SalesCampaign, tenant=self.request.tenant, id=campaign_id)
        serializer.save(campaign=campaign)


class CampaignRecipientDetail(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = SalesCampaignRecipientSerializer
    lookup_field = 'id'

    def get_queryset(self):
        campaign_id = self.kwargs['campaign_id']
        return SalesCampaignRecipient.objects.filter(campaign_id=campaign_id, campaign__tenant=self.request.tenant)


class CampaignBulkApprove(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request, campaign_id):
        campaign = generics.get_object_or_404(SalesCampaign, tenant=request.tenant, id=campaign_id)
        recipient_ids = request.data.get('recipient_ids', [])
        if not recipient_ids:
            return Response({'detail': 'recipient_ids required'}, status=400)
        recipients = SalesCampaignRecipient.objects.filter(campaign=campaign, id__in=recipient_ids)
        updated = recipients.update(status=SalesCampaignRecipient.Status.APPROVED)
        return Response({'approved': updated})


class CampaignAnalytics(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request, id):
        campaign = generics.get_object_or_404(SalesCampaign, tenant=request.tenant, id=id)
        recipients = campaign.recipients.all()

        total = recipients.count()
        sent = recipients.filter(status__in=[
            SalesCampaignRecipient.Status.SENT,
            SalesCampaignRecipient.Status.DELIVERED,
            SalesCampaignRecipient.Status.OPENED,
            SalesCampaignRecipient.Status.CLICKED,
            SalesCampaignRecipient.Status.REPLIED,
        ]).count()
        delivered = recipients.filter(status=SalesCampaignRecipient.Status.DELIVERED).count()
        opened = recipients.filter(status=SalesCampaignRecipient.Status.OPENED).count()
        clicked = recipients.filter(status=SalesCampaignRecipient.Status.CLICKED).count()
        replied = recipients.filter(status=SalesCampaignRecipient.Status.REPLIED).count()
        bounced = recipients.filter(status=SalesCampaignRecipient.Status.BOUNCED).count()
        failed = recipients.filter(status=SalesCampaignRecipient.Status.FAILED).count()
        unsubscribed = recipients.filter(status=SalesCampaignRecipient.Status.UNSUBSCRIBED).count()

        return Response({
            'total_recipients': total,
            'sent': sent,
            'delivery_rate': round(delivered / sent * 100, 2) if sent else 0,
            'open_rate': round(opened / delivered * 100, 2) if delivered else 0,
            'click_rate': round(clicked / delivered * 100, 2) if delivered else 0,
            'reply_rate': round(replied / delivered * 100, 2) if delivered else 0,
            'bounce_rate': round(bounced / sent * 100, 2) if sent else 0,
            'failed': failed,
            'unsubscribed': unsubscribed,
            'status_breakdown': {
                status: recipients.filter(status=status).count()
                for status, _ in SalesCampaignRecipient.Status.choices
            }
        })


# --- Communications ---
class Communications(generics.ListCreateAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = SalesCommunicationSerializer
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        rows = SalesCommunication.objects.filter(tenant=self.request.tenant)
        for field in ('channel', 'direction', 'status', 'lead', 'contact', 'opportunity', 'campaign'):
            value = self.request.query_params.get(field)
            if value:
                rows = rows.filter(**{field: value})
        return rows.select_related('lead', 'contact', 'opportunity', 'campaign', 'from_user', 'approved_by')

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.tenant, from_user=self.request.user)


class CommunicationDetail(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = SalesCommunicationSerializer
    lookup_field = 'id'

    def get_queryset(self):
        return SalesCommunication.objects.filter(tenant=self.request.tenant)


class CommunicationApprove(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request, id):
        comm = generics.get_object_or_404(SalesCommunication, tenant=request.tenant, id=id)
        if comm.status != SalesCommunication.Status.DRAFT:
            return Response({'detail': 'Only draft communications can be approved'}, status=400)
        comm.status = SalesCommunication.Status.APPROVED
        comm.approved_by = request.user
        comm.approved_at = timezone.now()
        comm.save(update_fields=['status', 'approved_by', 'approved_at', 'updated_at'])
        return Response({'detail': 'Communication approved'})


class CommunicationSend(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request, id):
        comm = generics.get_object_or_404(SalesCommunication, tenant=request.tenant, id=id)
        if comm.status not in [SalesCommunication.Status.APPROVED, SalesCommunication.Status.SCHEDULED]:
            return Response({'detail': 'Communication must be approved or scheduled to send'}, status=400)

        # Check suppression list
        if comm.to_email:
            suppressed = SalesSuppressionEntry.objects.filter(tenant=request.tenant, email=comm.to_email).exists()
            if suppressed:
                return Response({'detail': 'Recipient is on suppression list'}, status=400)

        # Check if scheduled for future
        if comm.scheduled_at and comm.scheduled_at > timezone.now():
            comm.status = SalesCommunication.Status.SCHEDULED
            comm.save(update_fields=['status', 'updated_at'])
            return Response({'detail': 'Communication scheduled', 'scheduled_at': comm.scheduled_at})

        # Send email
        try:
            if comm.channel == 'EMAIL' and comm.to_email:
                self._send_email(comm)
            elif comm.channel == 'WHATSAPP' and comm.to_phone:
                # TODO: Implement WhatsApp sending via provider
                pass
            elif comm.channel == 'LINKEDIN':
                # TODO: Implement LinkedIn sending via provider
                pass
            elif comm.channel == 'CALL':
                # Calls are logged but not "sent" via API
                pass
            else:
                return Response({'detail': 'Unsupported channel or missing recipient'}, status=400)

            comm.status = SalesCommunication.Status.SENT
            comm.sent_at = timezone.now()
            comm.external_id = f'msg_{comm.id}'
            comm.save(update_fields=['status', 'sent_at', 'external_id', 'updated_at'])

            # Create activity
            Activity.objects.create(
                tenant=request.tenant,
                lead=comm.lead,
                contact=comm.contact,
                opportunity=comm.opportunity,
                kind='EMAIL_SENT' if comm.channel == 'EMAIL' else 'WHATSAPP_SENT' if comm.channel == 'WHATSAPP' else 'CALL_MADE',
                subject=f'Sent: {comm.subject}',
                details=f'Sent to {comm.to_email or comm.to_phone}',
                created_by=request.user,
            )

            return Response({'detail': 'Communication sent', 'external_id': comm.external_id})

        except Exception as e:
            logger.error(f"Failed to send communication {id}: {e}")
            comm.status = SalesCommunication.Status.FAILED
            comm.error_message = str(e)
            comm.save(update_fields=['status', 'error_message', 'updated_at'])
            return Response({'detail': f'Failed to send: {str(e)}'}, status=500)

    def _send_email(self, comm):
        """Send email using Django's EmailMultiAlternatives."""
        from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@kriyoconnect.com')
        
        email = EmailMultiAlternatives(
            subject=comm.subject,
            body=comm.body_text or '',
            from_email=from_email,
            to=[comm.to_email],
        )
        
        if comm.body_html:
            email.attach_alternative(comm.body_html, "text/html")
        
        # Add tracking headers
        email.extra_headers = {
            'X-Kriyo-Message-ID': str(comm.id),
            'X-Kriyo-Thread-ID': comm.thread_id or '',
            'List-Unsubscribe': f'<mailto:unsubscribe@kriyoconnect.com?subject=unsubscribe_{comm.id}>',
        }
        
        email.send(fail_silently=False)
        
        # Update external_id with actual message ID if available
        # In production, you'd get this from the email backend


class CommunicationRetry(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request, id):
        comm = generics.get_object_or_404(SalesCommunication, tenant=request.tenant, id=id)
        if comm.status != SalesCommunication.Status.FAILED:
            return Response({'detail': 'Only failed communications can be retried'}, status=400)
        comm.status = SalesCommunication.Status.APPROVED
        comm.error_message = ''
        comm.save(update_fields=['status', 'error_message', 'updated_at'])
        return Response({'detail': 'Communication reset for retry'})


class CommunicationThread(generics.ListAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = SalesCommunicationSerializer

    def get_queryset(self):
        thread_id = self.kwargs['thread_id']
        return SalesCommunication.objects.filter(tenant=self.request.tenant, thread_id=thread_id).order_by('created_at')


# --- Communication Tracking (Public endpoints for email tracking) ---
class CommunicationTrackOpen(APIView):
    """Track email open via tracking pixel."""
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, message_id):
        comm = generics.get_object_or_404(SalesCommunication, id=message_id)
        if comm.status in [SalesCommunication.Status.SENT, SalesCommunication.Status.DELIVERED]:
            comm.status = SalesCommunication.Status.READ
            comm.read_at = timezone.now()
            comm.save(update_fields=['status', 'read_at', 'updated_at'])
            
            Activity.objects.create(
                tenant=comm.tenant,
                lead=comm.lead,
                contact=comm.contact,
                opportunity=comm.opportunity,
                kind='EMAIL_OPENED',
                subject=f'Opened: {comm.subject}',
                details=f'Opened by recipient',
                created_by=comm.from_user,
            )
        
        # Return 1x1 transparent pixel
        from django.http import HttpResponse
        pixel = b'GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;'
        return HttpResponse(pixel, content_type='image/gif')


class CommunicationTrackClick(APIView):
    """Track link clicks in emails."""
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, message_id):
        comm = generics.get_object_or_404(SalesCommunication, id=message_id)
        url = request.query_params.get('url')
        
        if url:
            Activity.objects.create(
                tenant=comm.tenant,
                lead=comm.lead,
                contact=comm.contact,
                opportunity=comm.opportunity,
                kind='EMAIL_CLICKED',
                subject=f'Clicked: {comm.subject}',
                details=f'Clicked link: {url}',
                created_by=comm.from_user,
                metadata={'url': url},
            )
            
            if comm.status == SalesCommunication.Status.READ:
                comm.status = SalesCommunication.Status.CLICKED
                comm.clicked_at = timezone.now()
                comm.save(update_fields=['status', 'clicked_at', 'updated_at'])
        
        # Redirect to the actual URL
        from django.http import HttpResponseRedirect
        return HttpResponseRedirect(url or '/')


class CommunicationTrackReply(APIView):
    """Track email replies (webhook endpoint for email provider)."""
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        # Expected payload from email provider webhook
        message_id = request.data.get('message_id')  # Our tracking ID
        in_reply_to = request.data.get('in_reply_to')  # Original message ID
        body_text = request.data.get('body_text', '')
        body_html = request.data.get('body_html', '')
        from_email = request.data.get('from_email', '')
        
        if not message_id:
            return Response({'detail': 'message_id required'}, status=400)
        
        try:
            original_comm = SalesCommunication.objects.get(id=message_id)
        except SalesCommunication.DoesNotExist:
            return Response({'detail': 'Original message not found'}, status=404)
        
        # Create reply communication
        reply_comm = SalesCommunication.objects.create(
            tenant=original_comm.tenant,
            lead=original_comm.lead,
            contact=original_comm.contact,
            opportunity=original_comm.opportunity,
            channel='EMAIL',
            direction='INBOUND',
            status=SalesCommunication.Status.REPLIED,
            subject=f'Re: {original_comm.subject}',
            body_text=body_text,
            body_html=body_html,
            to_email=original_comm.from_email if hasattr(original_comm, 'from_email') else '',
            from_user=None,
            thread_id=original_comm.thread_id or str(original_comm.id),
            in_reply_to=str(original_comm.id),
            external_id=request.data.get('external_id', ''),
            metadata={'webhook_data': request.data},
        )
        
        # Update original communication
        original_comm.status = SalesCommunication.Status.REPLIED
        original_comm.replied_at = timezone.now()
        original_comm.save(update_fields=['status', 'replied_at', 'updated_at'])
        
        Activity.objects.create(
            tenant=original_comm.tenant,
            lead=original_comm.lead,
            contact=original_comm.contact,
            opportunity=original_comm.opportunity,
            kind='EMAIL_REPLIED',
            subject=f'Replied: {original_comm.subject}',
            details=f'Reply from {from_email}',
            created_by=None,
        )
        
        return Response({'detail': 'Reply tracked', 'reply_id': str(reply_comm.id)})


class CommunicationUnsubscribe(APIView):
    """Handle unsubscribe requests."""
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, token):
        try:
            suppression = SalesSuppressionEntry.objects.get(unsubscribe_token=token)
            # The entry existing means they're already suppressed - no status field on model
            return Response({
                'detail': 'Successfully unsubscribed',
                'email': suppression.email,
            })
        except SalesSuppressionEntry.DoesNotExist:
            return Response({'detail': 'Invalid unsubscribe token'}, status=404)

    def post(self, request, token):
        return self.get(request, token)


# --- AI Email Generation ---
class GenerateEmail(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def post(self, request):
        # Placeholder for AI email generation
        lead_id = request.data.get('lead_id')
        contact_id = request.data.get('contact_id')
        template_type = request.data.get('type', 'INTRO')  # INTRO, FOLLOW_UP, MEETING_REQUEST, PROPOSAL
        tone = request.data.get('tone', 'PROFESSIONAL')

        context = {}
        if lead_id:
            lead = generics.get_object_or_404(Lead, tenant=request.tenant, id=lead_id)
            context['lead'] = LeadSerializer(lead).data
        if contact_id:
            contact = generics.get_object_or_404(Contact, tenant=request.tenant, id=contact_id)
            context['contact'] = ContactSerializer(contact).data

        # TODO: Call AI service
        return Response({
            'subject': f'[AI Generated] {template_type} email',
            'body_html': f'<p>AI-generated {template_type} email for {context.get("lead", {}).get("first_name", "prospect")}</p>',
            'body_text': f'AI-generated {template_type} email',
            'variables_used': list(context.keys()),
        })


# --- Automations ---
class Automations(TenantListCreate):
    serializer_class = SalesAutomationSerializer

    def get_queryset(self):
        rows = SalesAutomation.objects.filter(tenant=self.request.tenant)
        is_active = self.request.query_params.get('is_active')
        if is_active is not None:
            rows = rows.filter(is_active=is_active.lower() == 'true')
        trigger = self.request.query_params.get('trigger')
        if trigger:
            rows = rows.filter(trigger=trigger)
        return rows.select_related('created_by')


class AutomationDetail(TenantDetail):
    model = SalesAutomation
    serializer_class = SalesAutomationSerializer


class AutomationTrigger(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    @transaction.atomic
    def post(self, request, id):
        automation = generics.get_object_or_404(SalesAutomation, tenant=request.tenant, id=id)
        if not automation.is_active:
            return Response({'detail': 'Automation is not active'}, status=400)

        execution = SalesAutomationExecution.objects.create(
            automation=automation,
            status='RUNNING',
            trigger_data=request.data,
            current_step='start',
        )

        # TODO: Execute workflow via n8n or internal executor
        execution.status = 'COMPLETED'
        execution.completed_at = timezone.now()
        execution.steps_completed = ['start', 'placeholder_step']
        execution.save()

        return Response({'execution_id': str(execution.id), 'status': execution.status})


class AutomationExecutions(generics.ListAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = SalesAutomationExecutionSerializer
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        automation_id = self.kwargs['automation_id']
        return SalesAutomationExecution.objects.filter(automation_id=automation_id, automation__tenant=self.request.tenant)


# --- Suppression List ---
class SuppressionList(generics.ListCreateAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = SalesSuppressionEntrySerializer

    def get_queryset(self):
        return SalesSuppressionEntry.objects.filter(tenant=self.request.tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.tenant)


class SuppressionDetail(generics.RetrieveDestroyAPIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]
    serializer_class = SalesSuppressionEntrySerializer
    lookup_field = 'id'

    def get_queryset(self):
        return SalesSuppressionEntry.objects.filter(tenant=self.request.tenant)


# --- Dashboard ---
class Dashboard(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request):
        leads = Lead.objects.filter(tenant=request.tenant, archived=False)
        opportunities = Opportunity.objects.filter(tenant=request.tenant)
        tasks = Task.objects.filter(tenant=request.tenant)

        total_leads = leads.count()
        new_leads = leads.filter(status=Lead.Status.NEW).count()
        qualified_leads = leads.filter(status=Lead.Status.QUALIFIED).count()
        active_opportunities = opportunities.exclude(stage__in=[Opportunity.Stage.WON, Opportunity.Stage.LOST]).count()
        pipeline_value = opportunities.exclude(stage__in=[Opportunity.Stage.WON, Opportunity.Stage.LOST]).aggregate(total=Sum('value'))['total'] or 0
        won_deals = opportunities.filter(stage=Opportunity.Stage.WON).count()
        lost_deals = opportunities.filter(stage=Opportunity.Stage.LOST).count()
        upcoming_tasks = tasks.filter(completed_at__isnull=True).count()

        # Conversion rate
        converted_leads = leads.filter(status=Lead.Status.CONVERTED).count()
        conversion_rate = round(converted_leads / total_leads * 100, 2) if total_leads else 0

        # Average deal size
        avg_deal = opportunities.filter(stage=Opportunity.Stage.WON).aggregate(avg=Avg('value'))['avg']

        data = {
            'total_leads': total_leads,
            'new_leads': new_leads,
            'qualified_leads': qualified_leads,
            'active_opportunities': active_opportunities,
            'pipeline_value': pipeline_value,
            'won_deals': won_deals,
            'lost_deals': lost_deals,
            'upcoming_tasks': upcoming_tasks,
            'conversion_rate': conversion_rate,
            'avg_deal_size': avg_deal,
        }
        return Response(DashboardMetricsSerializer(data).data)


class DashboardTimeseries(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request):
        days = int(request.query_params.get('days', 30))
        start_date = timezone.now().date() - timezone.timedelta(days=days)

        # Leads over time
        leads_data = Lead.objects.filter(
            tenant=request.tenant, archived=False, created_at__date__gte=start_date
        ).extra({'date': "DATE(created_at)"}).values('date').annotate(count=Count('id')).order_by('date')

        # Opportunities won over time
        won_data = Opportunity.objects.filter(
            tenant=request.tenant, stage=Opportunity.Stage.WON, updated_at__date__gte=start_date
        ).extra({'date': "DATE(updated_at)"}).values('date').annotate(
            count=Count('id'),
            revenue=Sum('value')
        ).order_by('date')

        return Response({
            'leads_over_time': list(leads_data),
            'deals_won_over_time': list(won_data),
        })


class DashboardFunnel(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request):
        leads = Lead.objects.filter(tenant=request.tenant, archived=False)
        total = leads.count()
        new = leads.filter(status=Lead.Status.NEW).count()
        contacted = leads.filter(status=Lead.Status.CONTACTED).count()
        responded = leads.filter(status=Lead.Status.RESPONDED).count()
        qualified = leads.filter(status=Lead.Status.QUALIFIED).count()
        converted = leads.filter(status=Lead.Status.CONVERTED).count()
        lost = leads.filter(status=Lead.Status.LOST).count()

        funnel = [
            {'stage': 'Total Leads', 'count': total, 'rate': 100},
            {'stage': 'New', 'count': new, 'rate': round(new / total * 100, 2) if total else 0},
            {'stage': 'Contacted', 'count': contacted, 'rate': round(contacted / total * 100, 2) if total else 0},
            {'stage': 'Responded', 'count': responded, 'rate': round(responded / total * 100, 2) if total else 0},
            {'stage': 'Qualified', 'count': qualified, 'rate': round(qualified / total * 100, 2) if total else 0},
            {'stage': 'Converted', 'count': converted, 'rate': round(converted / total * 100, 2) if total else 0},
            {'stage': 'Lost', 'count': lost, 'rate': round(lost / total * 100, 2) if total else 0},
        ]
        return Response(funnel)


class DashboardPipeline(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request):
        pipeline_id = request.query_params.get('pipeline_id')
        pipelines = SalesPipeline.objects.filter(tenant=request.tenant)
        if pipeline_id:
            pipelines = pipelines.filter(id=pipeline_id)

        result = []
        for pipeline in pipelines:
            stages = pipeline.stages.all().order_by('order')
            stage_data = []
            for stage in stages:
                opps = Opportunity.objects.filter(tenant=request.tenant, pipeline=pipeline, stage=stage.name)
                count = opps.count()
                total_value = opps.aggregate(total=Sum('value'))['total'] or 0
                stage_data.append({
                    'stage': stage.name,
                    'count': count,
                    'total_value': total_value,
                    'probability': stage.probability,
                    'is_won': stage.is_won,
                    'is_lost': stage.is_lost,
                    'color': stage.color,
                })
            result.append({
                'pipeline_id': str(pipeline.id),
                'pipeline_name': pipeline.name,
                'stages': stage_data,
            })
        return Response(result)


class DashboardSources(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request):
        leads = Lead.objects.filter(tenant=request.tenant, archived=False).exclude(source='').values('source').annotate(
            count=Count('id'),
            qualified=Count('id', filter=Q(status=Lead.Status.QUALIFIED)),
            converted=Count('id', filter=Q(status=Lead.Status.CONVERTED)),
        ).order_by('-count')

        sources = []
        for item in leads:
            sources.append({
                'source': item['source'],
                'count': item['count'],
                'qualified': item['qualified'],
                'converted': item['converted'],
                'conversion_rate': round(item['converted'] / item['count'] * 100, 2) if item['count'] else 0,
            })
        return Response(sources)


class DashboardPerformance(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request):
        from accounts.models import User

        sales_users = User.objects.filter(
            memberships__tenant=request.tenant,
            memberships__is_active=True,
            memberships__role__in=['OWNER', 'FINANCE', 'FLEET']
        ).distinct()

        result = []
        for user in sales_users:
            leads_created = Lead.objects.filter(tenant=request.tenant, owner=user).count()
            leads_qualified = Lead.objects.filter(tenant=request.tenant, owner=user, status=Lead.Status.QUALIFIED).count()
            opps_created = Opportunity.objects.filter(tenant=request.tenant, owner=user).count()
            deals_won = Opportunity.objects.filter(tenant=request.tenant, owner=user, stage=Opportunity.Stage.WON).count()
            revenue_won = Opportunity.objects.filter(tenant=request.tenant, owner=user, stage=Opportunity.Stage.WON).aggregate(total=Sum('value'))['total'] or 0
            activities_count = Activity.objects.filter(tenant=request.tenant, created_by=user).count()

            result.append({
                'user_id': str(user.id),
                'user_name': user.get_full_name() or user.email,
                'leads_created': leads_created,
                'leads_qualified': leads_qualified,
                'opportunities_created': opps_created,
                'deals_won': deals_won,
                'revenue_won': revenue_won,
                'activities_count': activities_count,
            })
        return Response(result)


# --- Settings ---
class SettingsView(APIView):
    permission_classes = [permissions.IsAuthenticated, HasTenantMembership]

    def get(self, request):
        # Return all settings in one response
        pipelines = SalesPipelineSerializer(SalesPipeline.objects.filter(tenant=request.tenant), many=True).data
        lead_sources = SalesLeadSourceSerializer(SalesLeadSource.objects.filter(tenant=request.tenant), many=True).data
        email_templates = SalesEmailTemplateSerializer(SalesEmailTemplate.objects.filter(tenant=request.tenant), many=True).data
        agent_config = AgentConfig().get(request).data

        return Response({
            'pipelines': pipelines,
            'lead_sources': lead_sources,
            'email_templates': email_templates,
            'agent_config': agent_config,
        })


# --- n8n Webhook ---
class N8nWebhook(APIView):
    authentication_classes = []  # n8n will call with signature
    permission_classes = [AllowAny]

    def post(self, request):
        # TODO: Verify webhook signature
        # TODO: Process n8n workflow callbacks
        return Response({'status': 'received'})