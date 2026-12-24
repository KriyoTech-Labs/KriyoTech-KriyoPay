"""
Sales CRM Services - Public API for Business Logic
"""
from .ai_services import (
    SalesAIConfig,
    LLMClient,
    LeadDiscoveryService,
    DiscoveryCriteria,
    DiscoveredLead,
    CompanyResearchService,
    ResearchResult,
    LeadQualificationService,
    QualificationResult,
    SalesAssistantService,
    AssistantResponse,
    OutreachService,
)
from .automation import (
    AutomationExecutor,
    executor,
    WORKFLOW_TEMPLATES,
    get_workflow_template,
    list_workflow_templates,
    create_workflow_from_template,
)

__all__ = [
    # AI Services
    'SalesAIConfig',
    'LLMClient',
    'LeadDiscoveryService',
    'DiscoveryCriteria',
    'DiscoveredLead',
    'CompanyResearchService',
    'ResearchResult',
    'LeadQualificationService',
    'QualificationResult',
    'SalesAssistantService',
    'AssistantResponse',
    'OutreachService',
    # Automation
    'AutomationExecutor',
    'executor',
    'WORKFLOW_TEMPLATES',
    'get_workflow_template',
    'list_workflow_templates',
    'create_workflow_from_template',
]