from rest_framework import serializers
from accounts.models import Membership
from .models import (
    Activity, Company, Contact, Lead, Opportunity, Task,
    SalesPipeline, SalesPipelineStage, SalesLeadSource, SalesLeadScore,
    SalesAgentConfiguration, SalesAgentExecution,
    SalesEmailTemplate, SalesCampaign, SalesCampaignRecipient,
    SalesCommunication, SalesAutomation, SalesAutomationExecution,
    SalesSuppressionEntry,
)


class TenantSerializer(serializers.ModelSerializer):
    def _validate_related_tenant(self, attrs, field):
        value = attrs.get(field)
        if value is not None and value.tenant_id != self.context['request'].tenant.id:
            raise serializers.ValidationError({field: 'Record must belong to this workspace.'})
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        for field in ('company', 'lead', 'opportunity', 'contact', 'pipeline', 'campaign', 'email_template', 'source_communication'):
            if field in self.fields:
                self._validate_related_tenant(attrs, field)
        for field in ('owner', 'assigned_to', 'from_user'):
            user = attrs.get(field)
            if user and not Membership.objects.filter(
                tenant=self.context['request'].tenant, user=user, is_active=True,
            ).exists():
                raise serializers.ValidationError({field: 'Choose an active workspace member.'})
        return attrs


class CompanySerializer(TenantSerializer):
    class Meta:
        model = Company
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at']


class ContactSerializer(TenantSerializer):
    company_name = serializers.CharField(source='company.name', read_only=True, default='')

    class Meta:
        model = Contact
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at']


class LeadSerializer(TenantSerializer):
    owner_name = serializers.CharField(source='owner.get_full_name', read_only=True, default='')

    class Meta:
        model = Lead
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at']
        extra_kwargs = {
            'score': {'min_value': 0, 'max_value': 100},
            'ai_score': {'min_value': 0, 'max_value': 100},
        }


class OpportunitySerializer(TenantSerializer):
    company_name = serializers.CharField(source='company.name', read_only=True)
    contact_name = serializers.CharField(source='contact.__str__', read_only=True, default='')
    owner_name = serializers.CharField(source='owner.get_full_name', read_only=True, default='')

    class Meta:
        model = Opportunity
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at', 'weighted_value']
        extra_kwargs = {'probability': {'min_value': 0, 'max_value': 100}}


class ActivitySerializer(TenantSerializer):
    class Meta:
        model = Activity
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'created_by']


class TaskSerializer(TenantSerializer):
    class Meta:
        model = Task
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at', 'created_by']


# Pipeline Serializers
class SalesPipelineStageSerializer(serializers.ModelSerializer):
    class Meta:
        model = SalesPipelineStage
        fields = '__all__'
        read_only_fields = ['id', 'created_at', 'updated_at']


class SalesPipelineSerializer(TenantSerializer):
    stages = SalesPipelineStageSerializer(many=True, read_only=True)

    def validate_is_default(self, enabled):
        if enabled:
            defaults = SalesPipeline.objects.filter(tenant=self.context['request'].tenant, is_default=True)
            if self.instance:
                defaults = defaults.exclude(pk=self.instance.pk)
            if defaults.exists():
                raise serializers.ValidationError('Clear the current default pipeline first.')
        return enabled

    class Meta:
        model = SalesPipeline
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at']


class SalesPipelineStageCreateSerializer(serializers.ModelSerializer):
    def validate(self, attrs):
        rows = SalesPipelineStage.objects.filter(
            pipeline_id=self.context['view'].kwargs['pipeline_id'],
            pipeline__tenant=self.context['request'].tenant,
        )
        if self.instance:
            rows = rows.exclude(pk=self.instance.pk)
        if 'name' in attrs and rows.filter(name__iexact=attrs['name']).exists():
            raise serializers.ValidationError({'name': 'A stage with this name already exists.'})
        if 'order' in attrs and rows.filter(order=attrs['order']).exists():
            raise serializers.ValidationError({'order': 'This position is already in use.'})
        for field in ('is_won', 'is_lost'):
            if attrs.get(field) and rows.filter(**{field: True}).exists():
                raise serializers.ValidationError({field: 'A closing stage already uses this outcome.'})
        return attrs

    class Meta:
        model = SalesPipelineStage
        fields = ['id', 'name', 'order', 'probability', 'is_won', 'is_lost', 'color']
        read_only_fields = ['id', 'created_at', 'updated_at']
        extra_kwargs = {'probability': {'min_value': 0, 'max_value': 100}}


# Lead Source Serializer
class SalesLeadSourceSerializer(TenantSerializer):
    class Meta:
        model = SalesLeadSource
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at']


# Lead Score Serializer
class SalesLeadScoreSerializer(serializers.ModelSerializer):
    class Meta:
        model = SalesLeadScore
        fields = '__all__'
        read_only_fields = ['id', 'created_at']


# AI Agent Configuration Serializers
class SalesAgentConfigurationSerializer(TenantSerializer):
    class Meta:
        model = SalesAgentConfiguration
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at']


class SalesAgentExecutionSerializer(serializers.ModelSerializer):
    class Meta:
        model = SalesAgentExecution
        fields = '__all__'
        read_only_fields = ['id', 'started_at', 'completed_at']


# Email Template Serializers
class SalesEmailTemplateSerializer(TenantSerializer):
    class Meta:
        model = SalesEmailTemplate
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at']


# Campaign Serializers
class SalesCampaignRecipientSerializer(serializers.ModelSerializer):
    lead_detail = LeadSerializer(source='lead', read_only=True)
    contact_detail = ContactSerializer(source='contact', read_only=True)

    class Meta:
        model = SalesCampaignRecipient
        fields = '__all__'
        read_only_fields = ['id', 'created_at', 'updated_at', 'unsubscribe_token']
        extra_kwargs = {'campaign': {'required': False}}

    def validate(self, attrs):
        tenant = self.context['request'].tenant
        for field in ('lead', 'contact'):
            related = attrs.get(field)
            if related and related.tenant_id != tenant.id:
                raise serializers.ValidationError({field: 'Record must belong to this workspace.'})
        campaign = attrs.get('campaign')
        campaign_id = self.context['view'].kwargs['campaign_id']
        if campaign and (campaign.pk != campaign_id or campaign.tenant_id != tenant.id):
            raise serializers.ValidationError({'campaign': 'Choose the campaign from the URL.'})
        return attrs


class SalesCampaignSerializer(TenantSerializer):
    recipients = SalesCampaignRecipientSerializer(many=True, read_only=True)
    email_template_detail = SalesEmailTemplateSerializer(source='email_template', read_only=True)
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True)

    class Meta:
        model = SalesCampaign
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at']


class SalesCampaignCreateSerializer(TenantSerializer):
    class Meta:
        model = SalesCampaign
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at']


# Communication Serializers
class SalesCommunicationSerializer(TenantSerializer):
    lead_detail = LeadSerializer(source='lead', read_only=True)
    contact_detail = ContactSerializer(source='contact', read_only=True)
    opportunity_detail = OpportunitySerializer(source='opportunity', read_only=True)
    from_user_name = serializers.CharField(source='from_user.get_full_name', read_only=True)
    approved_by_name = serializers.CharField(source='approved_by.get_full_name', read_only=True)

    class Meta:
        model = SalesCommunication
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at', 'sent_at', 'delivered_at', 'read_at', 'replied_at']


class SalesCommunicationCreateSerializer(TenantSerializer):
    class Meta:
        model = SalesCommunication
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at', 'sent_at', 'delivered_at', 'read_at', 'replied_at',
                           'approved_by', 'approved_at']


# Automation Serializers
class SalesAutomationExecutionSerializer(serializers.ModelSerializer):
    class Meta:
        model = SalesAutomationExecution
        fields = '__all__'
        read_only_fields = ['id', 'started_at', 'completed_at']


class SalesAutomationSerializer(TenantSerializer):
    executions = SalesAutomationExecutionSerializer(many=True, read_only=True)
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True)

    class Meta:
        model = SalesAutomation
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at']


class SalesAutomationCreateSerializer(TenantSerializer):
    class Meta:
        model = SalesAutomation
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at', 'updated_at']


# Suppression Entry Serializer
class SalesSuppressionEntrySerializer(TenantSerializer):
    class Meta:
        model = SalesSuppressionEntry
        exclude = ['tenant']
        read_only_fields = ['id', 'created_at']


# Dashboard Serializers
class DashboardScopeSerializer(serializers.Serializer):
    owner = serializers.UUIDField(required=False)
    pipeline = serializers.UUIDField(required=False)
    start_date = serializers.DateField(required=False)
    end_date = serializers.DateField(required=False)

    def validate(self, attrs):
        start, end = attrs.get('start_date'), attrs.get('end_date')
        if start and end and start > end:
            raise serializers.ValidationError({'end_date': 'Choose an end date on or after the start date.'})
        return attrs


class DashboardMetricsSerializer(serializers.Serializer):
    total_leads = serializers.IntegerField()
    new_leads = serializers.IntegerField()
    qualified_leads = serializers.IntegerField()
    active_opportunities = serializers.IntegerField()
    pipeline_value = serializers.DecimalField(max_digits=16, decimal_places=2)
    won_deals = serializers.IntegerField()
    lost_deals = serializers.IntegerField()
    upcoming_tasks = serializers.IntegerField()
    conversion_rate = serializers.FloatField()
    avg_deal_size = serializers.DecimalField(max_digits=14, decimal_places=2, allow_null=True)


class LeadTimeseriesSerializer(serializers.Serializer):
    date = serializers.DateField()
    count = serializers.IntegerField()


class PipelineStageSerializer(serializers.Serializer):
    stage = serializers.CharField()
    count = serializers.IntegerField()
    total_value = serializers.DecimalField(max_digits=16, decimal_places=2)


class LeadSourceDistributionSerializer(serializers.Serializer):
    source = serializers.CharField()
    count = serializers.IntegerField()
    conversion_rate = serializers.FloatField()


class SalespersonPerformanceSerializer(serializers.Serializer):
    user_id = serializers.UUIDField()
    user_name = serializers.CharField()
    leads_created = serializers.IntegerField()
    leads_qualified = serializers.IntegerField()
    opportunities_created = serializers.IntegerField()
    deals_won = serializers.IntegerField()
    revenue_won = serializers.DecimalField(max_digits=16, decimal_places=2)
    activities_count = serializers.IntegerField()
