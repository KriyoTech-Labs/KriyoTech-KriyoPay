from django.urls import path
from .views import (
    Activities, Companies, CompanyDetail, CompanyResearch, Contacts, ContactDetail,
    ConvertLead, Dashboard, DashboardFunnel, DashboardPipeline, DashboardSources,
    DashboardPerformance, DashboardTimeseries, LeadBulkAssign, LeadBulkUpdate,
    LeadDetail, LeadDuplicates, LeadExport, LeadImport, LeadRescore, LeadScore,
    LeadSources, LeadSourceDetail, Leads, LeadActivities,
    Opportunities, OpportunityDetail, OpportunityStageChange,
    Pipelines, PipelineDetail, PipelineStages, PipelineStageDetail, PipelineReorder,
    Tasks, TaskDetail, TaskComplete, UpcomingTasks,
    AgentConfig, AgentExecutions,
    EmailTemplates, EmailTemplateDetail,
    Campaigns, CampaignDetail, CampaignLaunch, CampaignPause,
    CampaignRecipients, CampaignRecipientDetail, CampaignBulkApprove, CampaignAnalytics,
    Communications, CommunicationDetail, CommunicationApprove, CommunicationSend,
    CommunicationRetry, CommunicationThread,
    GenerateEmail,
    Automations, AutomationDetail, AutomationTrigger, AutomationExecutions,
    SuppressionList, SuppressionDetail,
    SettingsView, N8nWebhook,
    # AI Views
    LeadDiscovery, LeadDiscoveryHistory, LeadQualify, AssistantChat,
    # Communication Tracking Views
    CommunicationTrackOpen, CommunicationTrackClick, CommunicationTrackReply, CommunicationUnsubscribe,
)

urlpatterns = [
    # Dashboard
    path('dashboard', Dashboard.as_view()),
    path('dashboard/timeseries', DashboardTimeseries.as_view()),
    path('dashboard/funnel', DashboardFunnel.as_view()),
    path('dashboard/pipeline', DashboardPipeline.as_view()),
    path('dashboard/sources', DashboardSources.as_view()),
    path('dashboard/performance', DashboardPerformance.as_view()),

    # Leads
    path('leads', Leads.as_view()),
    path('leads/bulk-assign', LeadBulkAssign.as_view()),
    path('leads/bulk-update', LeadBulkUpdate.as_view()),
    path('leads/import', LeadImport.as_view()),
    path('leads/export', LeadExport.as_view()),
    path('leads/duplicates', LeadDuplicates.as_view()),
    path('leads/<uuid:id>', LeadDetail.as_view()),
    path('leads/<uuid:lead_id>/convert', ConvertLead.as_view()),
    path('leads/<uuid:lead_id>/activities', LeadActivities.as_view()),
    path('leads/<uuid:lead_id>/score', LeadScore.as_view()),
    path('leads/<uuid:lead_id>/rescore', LeadRescore.as_view()),
    path('leads/<uuid:lead_id>/qualify', LeadQualify.as_view()),

    # AI Lead Discovery
    path('ai/discover', LeadDiscovery.as_view()),
    path('ai/discover/history', LeadDiscoveryHistory.as_view()),

    # Lead Sources
    path('lead-sources', LeadSources.as_view()),
    path('lead-sources/<uuid:id>', LeadSourceDetail.as_view()),

    # Companies
    path('companies', Companies.as_view()),
    path('companies/<uuid:id>', CompanyDetail.as_view()),
    path('companies/<uuid:company_id>/research', CompanyResearch.as_view()),

    # Contacts
    path('contacts', Contacts.as_view()),
    path('contacts/<uuid:id>', ContactDetail.as_view()),

    # AI Lead Qualification
    path('leads/<uuid:lead_id>/qualify', LeadQualify.as_view()),

    # AI Assistant Chat
    path('ai/assistant/chat', AssistantChat.as_view()),

    # AI Email Generation
    path('ai/generate-email', GenerateEmail.as_view()),

    # Opportunities
    path('opportunities', Opportunities.as_view()),
    path('opportunities/<uuid:id>', OpportunityDetail.as_view()),
    path('opportunities/<uuid:id>/stage', OpportunityStageChange.as_view()),

    # Pipelines
    path('pipelines', Pipelines.as_view()),
    path('pipelines/<uuid:id>', PipelineDetail.as_view()),
    path('pipelines/<uuid:pipeline_id>/stages', PipelineStages.as_view()),
    path('pipelines/<uuid:pipeline_id>/stages/<uuid:id>', PipelineStageDetail.as_view()),
    path('pipelines/<uuid:pipeline_id>/reorder', PipelineReorder.as_view()),

    # Activities
    path('activities', Activities.as_view()),

    # Tasks
    path('tasks', Tasks.as_view()),
    path('tasks/<int:pk>', TaskDetail.as_view()),
    path('tasks/<int:pk>/complete', TaskComplete.as_view()),
    path('tasks/upcoming', UpcomingTasks.as_view()),

    # AI Agent Configuration
    path('agent/config', AgentConfig.as_view()),
    path('agent/executions', AgentExecutions.as_view()),

    # Email Templates
    path('email-templates', EmailTemplates.as_view()),
    path('email-templates/<uuid:id>', EmailTemplateDetail.as_view()),

    # Campaigns
    path('campaigns', Campaigns.as_view()),
    path('campaigns/<uuid:id>', CampaignDetail.as_view()),
    path('campaigns/<uuid:id>/launch', CampaignLaunch.as_view()),
    path('campaigns/<uuid:id>/pause', CampaignPause.as_view()),
    path('campaigns/<uuid:campaign_id>/recipients', CampaignRecipients.as_view()),
    path('campaigns/<uuid:campaign_id>/recipients/<uuid:id>', CampaignRecipientDetail.as_view()),
    path('campaigns/<uuid:campaign_id>/recipients/bulk-approve', CampaignBulkApprove.as_view()),
    path('campaigns/<uuid:id>/analytics', CampaignAnalytics.as_view()),

    # Communications
    path('communications', Communications.as_view()),
    path('communications/<uuid:id>', CommunicationDetail.as_view()),
    path('communications/<uuid:id>/approve', CommunicationApprove.as_view()),
    path('communications/<uuid:id>/send', CommunicationSend.as_view()),
    path('communications/<uuid:id>/retry', CommunicationRetry.as_view()),
    path('communications/thread/<str:thread_id>', CommunicationThread.as_view()),

    # Communication Tracking (public endpoints)
    path('communications/<uuid:message_id>/track/open', CommunicationTrackOpen.as_view()),
    path('communications/<uuid:message_id>/track/click', CommunicationTrackClick.as_view()),
    path('communications/track/reply', CommunicationTrackReply.as_view()),
    path('communications/unsubscribe/<uuid:token>', CommunicationUnsubscribe.as_view()),

    # AI Email Generation
    path('ai/generate-email', GenerateEmail.as_view()),

    # Automations
    path('automations', Automations.as_view()),
    path('automations/<uuid:id>', AutomationDetail.as_view()),
    path('automations/<uuid:id>/trigger', AutomationTrigger.as_view()),
    path('automations/<uuid:automation_id>/executions', AutomationExecutions.as_view()),

    # Suppression List
    path('suppression-list', SuppressionList.as_view()),
    path('suppression-list/<uuid:id>', SuppressionDetail.as_view()),

    # Settings
    path('settings', SettingsView.as_view()),

    # n8n Webhook
    path('webhooks/n8n', N8nWebhook.as_view()),
]