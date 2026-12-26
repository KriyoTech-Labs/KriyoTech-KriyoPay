"""
AI Services for Sales CRM Module
Handles Lead Discovery, Company Research, Lead Qualification, and Sales Assistant.
"""
import json
import logging
import uuid
from dataclasses import dataclass, asdict
from typing import List, Optional, Dict, Any
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from .models import (
    Lead, Company, Contact, Opportunity, SalesAgentConfiguration,
    SalesAgentExecution, SalesLeadScore, Activity,
)

logger = logging.getLogger(__name__)


# ============================================================
# Data Classes
# ============================================================

@dataclass
class DiscoveryCriteria:
    industry: str = ""
    location: str = ""
    business_type: str = ""
    company_size: str = ""
    target_profile: str = ""
    services_offered: str = ""
    keywords: List[str] = None
    max_results: int = 50

    def __post_init__(self):
        if self.keywords is None:
            self.keywords = []


@dataclass
class DiscoveredLead:
    first_name: str = ""
    last_name: str = ""
    company_name: str = ""
    email: str = ""
    phone: str = ""
    website: str = ""
    industry: str = ""
    city: str = ""
    state: str = ""
    country: str = ""
    business_type: str = ""
    source: str = "AI_DISCOVERY"
    estimated_value: float = 0
    source_urls: List[str] = None
    discovery_metadata: Dict[str, Any] = None
    confidence_score: float = 0.0

    def __post_init__(self):
        if self.source_urls is None:
            self.source_urls = []
        if self.discovery_metadata is None:
            self.discovery_metadata = {}


@dataclass
class ResearchResult:
    summary: str = ""
    industry_classification: str = ""
    potential_needs: List[str] = None
    evidence_urls: List[str] = None
    verified_facts: Dict[str, Any] = None
    ai_hypotheses: Dict[str, Any] = None
    confidence_score: float = 0.0
    execution_id: str | None = None

    def __post_init__(self):
        if self.potential_needs is None:
            self.potential_needs = []
        if self.evidence_urls is None:
            self.evidence_urls = []
        if self.verified_facts is None:
            self.verified_facts = {}
        if self.ai_hypotheses is None:
            self.ai_hypotheses = {}


@dataclass
class QualificationResult:
    score: int = 0
    category: str = "UNQUALIFIED"
    factors: Dict[str, int] = None
    reasoning: str = ""
    missing_info: List[str] = None
    recommended_action: str = ""
    model_version: str = "v1.0"

    def __post_init__(self):
        if self.factors is None:
            self.factors = {}
        if self.missing_info is None:
            self.missing_info = []


@dataclass
class AssistantResponse:
    answer: str = ""
    sources: List[Dict] = None
    context: str = ""
    tool_calls: List[Dict] = None

    def __post_init__(self):
        if self.sources is None:
            self.sources = []
        if self.tool_calls is None:
            self.tool_calls = []


# ============================================================
# Configuration
# ============================================================

class SalesAIConfig:
    def __init__(self):
        self.nvidia_api_key = getattr(settings, 'NVIDIA_API_KEY', '')
        self.model = getattr(settings, 'NVIDIA_MODEL', 'nvidia/nemotron-3-ultra-550b-a55b')
        self.embedding_model = getattr(settings, 'KRIYO_EMBEDDING_MODEL', 'nvidia/nv-embedqa-mistral-7b-v2')
        self.temperature = float(getattr(settings, 'KRIYO_AI_TEMPERATURE', '0.7'))
        self.max_tokens = int(getattr(settings, 'KRIYO_AI_MAX_TOKENS', '4000'))
        self.timeout = int(getattr(settings, 'KRIYO_AI_TIMEOUT_SECONDS', '60'))
        self.enabled = getattr(settings, 'KRIYO_AI_ENABLED', True)
        self.llm_provider = getattr(settings, 'KRIYO_LLM_PROVIDER', 'nvidia')

    def is_available(self) -> bool:
        return self.enabled and bool(self.nvidia_api_key)


# ============================================================
# LLM Client (Wrapper around existing fleet.ai_services.LLMClient)
# ============================================================

class LLMClient:
    def __init__(self, config: SalesAIConfig = None):
        self.config = config or SalesAIConfig()

    def complete_nvidia_chat(self, messages: List[Dict], max_tokens: int = None, temperature: float = None) -> str:
        """Call NVIDIA Nemotron model via existing fleet AI service."""
        try:
            from fleet.ai_services import AIConfig, LLMClient as FleetLLMClient
            fleet_config = AIConfig.from_env()
            if fleet_config.nvidia_api_key:
                client = FleetLLMClient(fleet_config)
                return client.complete_nvidia_chat(
                    messages,
                    max_tokens=max_tokens or self.config.max_tokens,
                    temperature=temperature or self.config.temperature
                )
        except Exception as e:
            logger.warning(f"NVIDIA API call failed: {e}")

        # Fallback to template response
        return self._fallback_response(messages)

    def _fallback_response(self, messages: List[Dict]) -> str:
        return "AI service temporarily unavailable. Please try again later."


# ============================================================
# Lead Discovery Service
# ============================================================

class LeadDiscoveryService:
    def __init__(self, config: SalesAIConfig = None):
        self.config = config or SalesAIConfig()
        self.llm = LLMClient(config)

    def review_imported_leads(self, tenant, criteria, user):
        rows = Lead.objects.filter(tenant=tenant, archived=False, source='IMPORT')
        if criteria.industry:
            rows = rows.filter(industry__icontains=criteria.industry)
        if criteria.location:
            place = criteria.location
            rows = rows.filter(Q(city__icontains=place) | Q(state__icontains=place) | Q(country__icontains=place))
        if criteria.business_type:
            rows = rows.filter(business_type__icontains=criteria.business_type)
        for keyword in criteria.keywords:
            rows = rows.filter(Q(company_name__icontains=keyword) | Q(notes__icontains=keyword))
        leads = list(rows.order_by('-created_at', 'pk')[:criteria.max_results])
        SalesAgentExecution.objects.create(
            tenant=tenant, type='DISCOVERY', status='COMPLETED', input_params=asdict(criteria),
            output_summary={'source': 'IMPORT', 'matched': len(leads)}, triggered_by=user, completed_at=timezone.now(),
        )
        return leads

    def discover_leads(self, tenant, criteria: DiscoveryCriteria, user=None) -> List[DiscoveredLead]:
        """
        Discover potential leads based on criteria.
        Uses configured data sources and AI enrichment.
        """
        execution = SalesAgentExecution.objects.create(
            tenant=tenant,
            type='DISCOVERY',
            status='RUNNING',
            input_params=asdict(criteria),
            triggered_by=user,
        )

        try:
            # Get tenant's AI configuration
            agent_config, _ = SalesAgentConfiguration.objects.get_or_create(tenant=tenant)

            # Check daily limit
            today_start = timezone.now().replace(hour=0, minute=0, second=0, microsecond=0)
            today_count = SalesAgentExecution.objects.filter(
                tenant=tenant, type='DISCOVERY', started_at__gte=today_start, status='COMPLETED'
            ).aggregate(total=Sum('leads_created'))['total'] or 0

            if today_count >= agent_config.max_daily_discovery:
                execution.status = 'FAILED'
                execution.error_message = 'Daily discovery limit reached'
                execution.completed_at = timezone.now()
                execution.save()
                return []

            # Search from multiple sources
            all_leads = []

            # 1. Search imported data (user-provided)
            imported_leads = self._search_imported_data(tenant, criteria)
            all_leads.extend(imported_leads)

            # 2. Search public data sources (Google Places, etc.)
            if 'GOOGLE_PLACES' in agent_config.approved_data_sources:
                places_leads = self._search_google_places(criteria)
                all_leads.extend(places_leads)

            # 3. AI enrichment and filtering
            enriched_leads = self._enrich_with_llm(all_leads, criteria, agent_config)
            enriched_leads = enriched_leads[:criteria.max_results]

            # 4. Save as Lead records with provenance
            saved_leads = self._save_discovered_leads(tenant, enriched_leads, user)

            execution.status = 'COMPLETED'
            execution.completed_at = timezone.now()
            execution.output_summary = {
                'total_found': len(all_leads),
                'enriched': len(enriched_leads),
                'saved': len(saved_leads),
            }
            execution.leads_created = len(saved_leads)
            execution.save()

            return saved_leads

        except Exception as e:
            logger.error(f"Lead discovery failed: {e}")
            execution.status = 'FAILED'
            execution.error_message = str(e)
            execution.completed_at = timezone.now()
            execution.save()
            return []

    def _search_imported_data(self, tenant, criteria: DiscoveryCriteria) -> List[DiscoveredLead]:
        """Search user-imported business data."""
        # Placeholder: In production, this would query a dedicated imported_data table
        # For now, return empty list
        return []

    def _search_google_places(self, criteria: DiscoveryCriteria) -> List[DiscoveredLead]:
        """Search Google Places API for businesses."""
        # Placeholder: Requires Google Places API integration
        # This would call Google Places API with criteria
        return []

    def _enrich_with_llm(self, raw_leads: List[DiscoveredLead], criteria: DiscoveryCriteria, agent_config) -> List[DiscoveredLead]:
        """Use LLM to enrich and score leads."""
        if not raw_leads or not self.config.is_available():
            return raw_leads

        try:
            prompt = self._build_enrichment_prompt(raw_leads, criteria)
            messages = [
                {"role": "system", "content": "You are a B2B lead enrichment specialist. Analyze and enrich lead data."},
                {"role": "user", "content": prompt}
            ]
            response = self.llm.complete_nvidia_chat(messages, max_tokens=2000)
            # Parse response and update leads
            return self._parse_enrichment_response(raw_leads, response)
        except Exception as e:
            logger.warning(f"LLM enrichment failed: {e}")
            return raw_leads

    def _build_enrichment_prompt(self, leads: List[DiscoveredLead], criteria: DiscoveryCriteria) -> str:
        leads_json = json.dumps([asdict(l) for l in leads], indent=2)
        return f"""
        Enrich and score these leads for a {criteria.services_offered} company targeting {criteria.industry} in {criteria.location}.
        
        Leads:
        {leads_json}
        
        For each lead, provide:
        1. Confidence score (0-1)
        2. Missing information to collect
        3. Why they might need {criteria.services_offered}
        
        Return JSON array with enriched data.
        """

    def _parse_enrichment_response(self, leads: List[DiscoveredLead], response: str) -> List[DiscoveredLead]:
        try:
            enriched = json.loads(response)
            for i, lead in enumerate(leads):
                if i < len(enriched):
                    lead.confidence_score = enriched[i].get('confidence_score', 0.5)
                    lead.discovery_metadata.update(enriched[i].get('metadata', {}))
            return leads
        except json.JSONDecodeError:
            return leads

    def _save_discovered_leads(self, tenant, leads: List[DiscoveredLead], user) -> List[DiscoveredLead]:
        """Save discovered leads to database with provenance."""
        saved = []
        for lead_data in leads:
            # Check for duplicates
            existing = Lead.objects.filter(
                tenant=tenant,
                email=lead_data.email,
                archived=False
            ).first() if lead_data.email else None

            if existing:
                continue

            lead = Lead.objects.create(
                tenant=tenant,
                first_name=lead_data.first_name,
                last_name=lead_data.last_name,
                company_name=lead_data.company_name,
                email=lead_data.email,
                phone=lead_data.phone,
                website=lead_data.website,
                industry=lead_data.industry,
                city=lead_data.city,
                state=lead_data.state,
                country=lead_data.country,
                business_type=lead_data.business_type,
                source=lead_data.source,
                estimated_value=lead_data.estimated_value,
                owner=user,
                lead_source_detail={
                    'source_urls': lead_data.source_urls,
                    'discovery_metadata': lead_data.discovery_metadata,
                    'confidence_score': lead_data.confidence_score,
                    'discovered_at': timezone.now().isoformat(),
                },
            )
            saved.append(lead)

            # Create activity
            Activity.objects.create(
                tenant=tenant,
                lead=lead,
                kind='LEAD_CREATED',
                subject=f'Lead discovered via AI',
                details=f'AI-discovered lead from {lead_data.source}',
                created_by=user,
            )
        return saved


# ============================================================
# Company Research Service
# ============================================================

class CompanyResearchService:
    def __init__(self, config: SalesAIConfig = None):
        self.config = config or SalesAIConfig()
        self.llm = LLMClient(config)

    def research_company(self, tenant, company_id, user=None) -> ResearchResult:
        """Research a company using public data sources and AI."""
        company = Company.objects.filter(tenant=tenant, id=company_id).first()
        if not company:
            return ResearchResult()

        execution = SalesAgentExecution.objects.create(
            tenant=tenant,
            type='RESEARCH',
            status='RUNNING',
            input_params={'company_id': str(company_id)},
            triggered_by=user,
        )

        try:
            # Fetch public data
            public_data = self._fetch_public_data(company)

            # Analyze with LLM
            result = self._analyze_with_llm(company, public_data)
            result.execution_id = str(execution.pk)
            if not result.summary:
                raise ValueError('Research did not return a summary.')
            # The provider has no source retrieval in this workflow. Keep stored
            # company information separate from model-generated hypotheses.
            result.verified_facts = {key: value for key, value in public_data.items() if value}
            result.evidence_urls = list(company.ai_evidence_urls)

            # Update company with research results
            company.ai_summary = result.summary
            company.ai_industry_classification = result.industry_classification
            company.ai_potential_needs = result.potential_needs
            company.ai_evidence_urls = result.evidence_urls
            company.ai_last_researched_at = timezone.now()
            company.save(update_fields=[
                'ai_summary', 'ai_industry_classification', 'ai_potential_needs',
                'ai_evidence_urls', 'ai_last_researched_at', 'updated_at'
            ])

            # Create activity
            Activity.objects.create(
                tenant=tenant,
                company=company,
                kind='AI_RESEARCH',
                subject=f'AI Research completed for {company.name}',
                details=result.summary[:500],
                created_by=user,
            )

            execution.status = 'COMPLETED'
            execution.completed_at = timezone.now()
            execution.output_summary = asdict(result)
            execution.companies_researched = 1
            execution.save()

            return result

        except Exception as e:
            logger.error(f"Company research failed: {e}")
            execution.status = 'FAILED'
            execution.error_message = str(e)
            execution.completed_at = timezone.now()
            execution.save()
            return ResearchResult(execution_id=str(execution.pk))

    def _fetch_public_data(self, company: Company) -> Dict:
        """Fetch public data about the company."""
        # Placeholder: In production, integrate with:
        # - Company website scraping
        # - LinkedIn API
        # - News APIs
        # - MCA filings (India)
        # - Business registries
        return {
            'website': company.website,
            'linkedin': company.linkedin_url,
            'name': company.name,
            'industry': company.industry,
            'location': f"{company.city}, {company.state}, {company.country}",
        }

    def _analyze_with_llm(self, company: Company, public_data: Dict) -> ResearchResult:
        if not self.config.is_available():
            return ResearchResult(
                summary=f"Basic info: {company.name} in {company.industry}",
                industry_classification=company.industry,
            )

        try:
            prompt = f"""
            Research this company and provide structured analysis:
            
            Company: {company.name}
            Industry: {company.industry}
            Website: {company.website}
            LinkedIn: {company.linkedin_url}
            Location: {company.city}, {company.state}, {company.country}
            
            Provide JSON with:
            1. summary: 2-3 paragraph business summary
            2. industry_classification: Specific industry vertical
            3. potential_needs: Array of business needs relevant to logistics/transportation
            4. evidence_urls: Array of source URLs
            5. verified_facts: Object with confirmed facts
            6. ai_hypotheses: Object with AI-generated hypotheses (clearly marked)
            7. confidence_score: 0-1
            
            Distinguish clearly between verified facts and AI hypotheses.
            """
            messages = [
                {"role": "system", "content": "You are a business research analyst. Provide structured, sourced analysis."},
                {"role": "user", "content": prompt}
            ]
            response = self.llm.complete_nvidia_chat(messages, max_tokens=3000)
            return self._parse_research_response(response)
        except Exception as e:
            logger.warning(f"LLM research failed: {e}")
            return ResearchResult(
                summary=f"Basic info: {company.name} in {company.industry}",
                industry_classification=company.industry,
            )

    def _parse_research_response(self, response: str) -> ResearchResult:
        try:
            data = json.loads(response)
            return ResearchResult(
                summary=data.get('summary', ''),
                industry_classification=data.get('industry_classification', ''),
                potential_needs=data.get('potential_needs', []),
                evidence_urls=data.get('evidence_urls', []),
                verified_facts=data.get('verified_facts', {}),
                ai_hypotheses=data.get('ai_hypotheses', {}),
                confidence_score=data.get('confidence_score', 0.5),
            )
        except json.JSONDecodeError:
            return ResearchResult()


# ============================================================
# Lead Qualification Service (Explainable Scoring)
# ============================================================

class LeadQualificationService:
    def __init__(self, config: SalesAIConfig = None):
        self.config = config or SalesAIConfig()
        self.llm = LLMClient(config)

    def qualify_lead(self, tenant, lead_id, user=None) -> QualificationResult:
        """Qualify a lead using explainable scoring engine."""
        lead = Lead.objects.filter(tenant=tenant, id=lead_id).select_related('company').first()
        if not lead:
            return QualificationResult()

        execution = SalesAgentExecution.objects.create(
            tenant=tenant,
            type='QUALIFICATION',
            status='RUNNING',
            input_params={'lead_id': str(lead_id)},
            triggered_by=user,
        )

        try:
            company = lead.company
            agent_config, _ = SalesAgentConfiguration.objects.get_or_create(tenant=tenant)

            # Calculate factor scores
            factors = self._calculate_factor_scores(lead, company, agent_config)

            # Calculate weighted total
            weights = {
                'industry_relevance': 0.25,
                'geographic_relevance': 0.15,
                'business_fit': 0.20,
                'potential_demand': 0.15,
                'info_completeness': 0.10,
                'contact_accessibility': 0.10,
                'evidence_quality': 0.05,
            }
            score = int(sum(factors.get(k, 0) * w for k, w in weights.items()))

            # Determine category
            if score >= 80:
                category = "HOT"
            elif score >= 60:
                category = "WARM"
            elif score >= 40:
                category = "COLD"
            else:
                category = "UNQUALIFIED"

            # Generate reasoning
            reasoning = self._generate_explanation(factors, lead, company)

            # Identify missing info
            missing = self._identify_missing_info(lead, company)

            # Recommend action
            action = self._recommend_action(score, category, missing, factors)

            result = QualificationResult(
                score=score,
                category=category,
                factors=factors,
                reasoning=reasoning,
                missing_info=missing,
                recommended_action=action,
            )

            # Save score history
            SalesLeadScore.objects.create(
                lead=lead,
                score=score,
                category=category,
                factors=factors,
                reasoning=reasoning,
                missing_info=missing,
                recommended_action=action,
            )

            # Update lead
            lead.ai_score = score
            lead.ai_qualification_category = category
            lead.ai_score_reasoning = reasoning
            lead.ai_missing_info = missing
            lead.ai_recommended_action = action
            lead.ai_last_scored_at = timezone.now()
            lead.save(update_fields=[
                'ai_score', 'ai_qualification_category', 'ai_score_reasoning',
                'ai_missing_info', 'ai_recommended_action', 'ai_last_scored_at', 'updated_at'
            ])

            # Create activity
            Activity.objects.create(
                tenant=tenant,
                lead=lead,
                kind='AI_QUALIFICATION',
                subject=f'Lead qualified: {category} ({score}/100)',
                details=reasoning,
                created_by=user,
            )

            execution.status = 'COMPLETED'
            execution.completed_at = timezone.now()
            execution.output_summary = asdict(result)
            execution.leads_scored = 1
            execution.save()

            return result

        except Exception as e:
            logger.error(f"Lead qualification failed: {e}")
            execution.status = 'FAILED'
            execution.error_message = str(e)
            execution.completed_at = timezone.now()
            execution.save()
            return QualificationResult()

    def _calculate_factor_scores(self, lead: Lead, company: Company, config) -> Dict[str, int]:
        """Calculate individual factor scores (0-100)."""
        factors = {}

        # Industry relevance
        target_industries = getattr(config, 'target_industries', [])
        if target_industries:
            lead_industry = (lead.industry or company.industry or '').lower()
            factors['industry_relevance'] = 100 if any(t.lower() in lead_industry for t in target_industries) else 30
        else:
            factors['industry_relevance'] = 50

        # Geographic relevance
        target_locations = getattr(config, 'target_locations', [])
        if target_locations:
            lead_location = ", ".join(filter(None, [lead.city, lead.state])).lower()
            factors['geographic_relevance'] = 100 if any(t.lower() in lead_location for t in target_locations) else 40
        else:
            factors['geographic_relevance'] = 50

        # Business fit (based on company size, type)
        factors['business_fit'] = 60  # Placeholder

        # Potential demand signals
        factors['potential_demand'] = 50  # Placeholder

        # Info completeness
        completeness = 0
        if lead.email: completeness += 20
        if lead.phone: completeness += 20
        if lead.company_name: completeness += 20
        if lead.website: completeness += 20
        if lead.industry: completeness += 20
        factors['info_completeness'] = completeness

        # Contact accessibility
        factors['contact_accessibility'] = 80 if (lead.email and lead.phone) else 40

        # Evidence quality
        source_detail = lead.lead_source_detail or {}
        factors['evidence_quality'] = 80 if source_detail.get('source_urls') else 30

        return factors

    def _generate_explanation(self, factors: Dict, lead: Lead, company: Company) -> str:
        """Generate human-readable explanation for the score."""
        parts = []
        for factor, score in factors.items():
            label = factor.replace('_', ' ').title()
            parts.append(f"{label}: {score}/100")
        return f"Lead qualification based on: {', '.join(parts)}. " \
               f"Lead: {lead.first_name} {lead.last_name} at {lead.company_name or company.name if company else 'N/A'}."

    def _identify_missing_info(self, lead: Lead, company: Company) -> List[str]:
        missing = []
        if not lead.email: missing.append("Email address")
        if not lead.phone: missing.append("Phone number")
        if not lead.website: missing.append("Company website")
        if not lead.industry: missing.append("Industry classification")
        if lead.estimated_value is None: missing.append("Estimated deal value")
        if company and company.annual_revenue is None: missing.append("Company revenue")
        return missing

    def _recommend_action(self, score: int, category: str, missing: List[str], factors: Dict) -> str:
        if category == "HOT":
            return "Schedule discovery call immediately. Prepare personalized proposal."
        elif category == "WARM":
            return "Send introductory email with relevant case study. Follow up in 3 days."
        elif category == "COLD":
            return "Add to nurture campaign. Research more before outreach."
        else:
            return "Do not pursue. Focus on higher-potential leads."


# ============================================================
# Sales Assistant Service (Conversational AI)
# ============================================================

class SalesAssistantService:
    def __init__(self, config: SalesAIConfig = None):
        self.config = config or SalesAIConfig()
        self.llm = LLMClient(config)

    TOOLS = [
        {
            "name": "search_leads",
            "description": "Search leads with filters",
            "parameters": {
                "type": "object",
                "properties": {
                    "status": {"type": "string"},
                    "industry": {"type": "string"},
                    "owner_id": {"type": "string"},
                    "search": {"type": "string"},
                }
            }
        },
        {
            "name": "search_companies",
            "description": "Search companies with filters",
            "parameters": {
                "type": "object",
                "properties": {
                    "industry": {"type": "string"},
                    "relationship_status": {"type": "string"},
                    "search": {"type": "string"},
                }
            }
        },
        {
            "name": "search_opportunities",
            "description": "Search opportunities with filters",
            "parameters": {
                "type": "object",
                "properties": {
                    "stage": {"type": "string"},
                    "pipeline_id": {"type": "string"},
                    "search": {"type": "string"},
                }
            }
        },
        {
            "name": "get_lead_details",
            "description": "Get detailed lead information",
            "parameters": {
                "type": "object",
                "properties": {
                    "lead_id": {"type": "string", "description": "Lead UUID"}
                },
                "required": ["lead_id"]
            }
        },
        {
            "name": "get_dashboard_metrics",
            "description": "Get sales dashboard metrics",
            "parameters": {"type": "object", "properties": {}}
        },
        {
            "name": "get_upcoming_tasks",
            "description": "Get upcoming tasks and follow-ups",
            "parameters": {
                "type": "object",
                "properties": {
                    "days": {"type": "integer", "default": 7}
                }
            }
        },
        {
            "name": "qualify_lead",
            "description": "Run AI qualification on a lead",
            "parameters": {
                "type": "object",
                "properties": {
                    "lead_id": {"type": "string"}
                },
                "required": ["lead_id"]
            }
        },
        {
            "name": "generate_email",
            "description": "Generate personalized email for a lead",
            "parameters": {
                "type": "object",
                "properties": {
                    "lead_id": {"type": "string"},
                    "type": {"type": "string", "enum": ["INTRO", "FOLLOW_UP", "MEETING_REQUEST", "PROPOSAL"]},
                    "tone": {"type": "string", "enum": ["PROFESSIONAL", "FRIENDLY", "DIRECT", "CONSULTATIVE"]}
                },
                "required": ["lead_id", "type"]
            }
        },
        {
            "name": "create_task",
            "description": "Create a follow-up task",
            "parameters": {
                "type": "object",
                "properties": {
                    "lead_id": {"type": "string"},
                    "title": {"type": "string"},
                    "due_at": {"type": "string", "format": "date-time"},
                    "type": {"type": "string"},
                },
                "required": ["lead_id", "title"]
            }
        },
    ]

    def chat(self, tenant, user, messages: List[Dict]) -> AssistantResponse:
        """Process conversational AI query with tool calling."""
        # Build system prompt
        system_prompt = self._build_system_prompt(tenant, user)

        # Add tool definitions
        tool_messages = [
            {"role": "system", "content": system_prompt},
        ] + messages

        # For now, use a simplified approach without actual tool calling
        # In production, implement full tool calling loop
        try:
            if self.config.is_available():
                response = self.llm.complete_nvidia_chat(
                    tool_messages,
                    max_tokens=2000,
                    temperature=0.7
                )
                return AssistantResponse(answer=response)
        except Exception as e:
            logger.warning(f"Assistant chat failed: {e}")

        return AssistantResponse(
            answer="I'm here to help with your sales activities. You can ask me about leads, opportunities, tasks, or request email drafts."
        )

    def _build_system_prompt(self, tenant, user) -> str:
        return f"""
        You are KriyoConnect's AI Sales Assistant for {tenant.name}.
        You help {user.get_full_name() or user.email} manage their sales pipeline.
        
        You have access to CRM data through tools. Always use tools to fetch real data
        rather than making up information.
        
        Available tools: {', '.join(t['name'] for t in self.TOOLS)}
        
        Guidelines:
        - Be concise and actionable
        - Cite data sources when providing metrics
        - Never fabricate leads, contacts, or companies
        - Distinguish between facts and AI suggestions
        - Ask for clarification when needed
        """


# ============================================================
# Outreach Services
# ============================================================

class OutreachService:
    """Handle email/WhatsApp generation and sending."""

    def __init__(self, config: SalesAIConfig = None):
        self.config = config or SalesAIConfig()
        self.llm = LLMClient(config)

    def generate_email(self, tenant, lead_id, contact_id=None, email_type='INTRO', tone='PROFESSIONAL', user=None) -> Dict:
        """Generate personalized email using AI."""
        from .models import SalesEmailTemplate, SalesCommunication

        lead = Lead.objects.filter(tenant=tenant, id=lead_id).select_related('company').first()
        if not lead:
            return {'error': 'Lead not found'}

        # Get template if exists
        template = SalesEmailTemplate.objects.filter(
            tenant=tenant, category=email_type
        ).first()

        context = {
            'lead': lead,
            'company': lead.company,
            'contact': None,
            'services': 'logistics and transportation services',
            'sender_name': user.get_full_name() if user else 'Sales Team',
            'sender_company': tenant.name,
        }

        if contact_id:
            contact = Contact.objects.filter(tenant=tenant, id=contact_id).first()
            context['contact'] = contact

        try:
            if self.config.is_available():
                prompt = self._build_email_prompt(context, email_type, tone, template)
                messages = [
                    {"role": "system", "content": "You are a professional B2B sales email writer. Write personalized, concise emails."},
                    {"role": "user", "content": prompt}
                ]
                response = self.llm.complete_nvidia_chat(messages, max_tokens=1500)
                subject, body = self._parse_email_response(response)
            else:
                subject, body = self._fallback_email(context, email_type)

            # Create draft communication
            comm = SalesCommunication.objects.create(
                tenant=tenant,
                lead=lead,
                contact=context['contact'],
                channel='EMAIL',
                direction='OUTBOUND',
                status='DRAFT',
                subject=subject,
                body_html=body,
                body_text=body,
                to_email=lead.email,
                from_user=user,
            )

            return {
                'communication_id': str(comm.id),
                'subject': subject,
                'body_html': body,
                'body_text': body,
            }

        except Exception as e:
            logger.error(f"Email generation failed: {e}")
            return {'error': str(e)}

    def _build_email_prompt(self, context, email_type, tone, template) -> str:
        lead = context['lead']
        company = context['company']
        contact = context['contact']

        type_prompts = {
            'INTRO': 'Write a cold outreach email introducing our services',
            'FOLLOW_UP': 'Write a follow-up email after initial contact',
            'MEETING_REQUEST': 'Write an email requesting a meeting/demo',
            'PROPOSAL': 'Write an email introducing a proposal',
        }

        return f"""
        {type_prompts.get(email_type, 'Write a professional sales email')}
        
        Recipient: {contact.first_name if contact else lead.first_name} {contact.last_name if contact else lead.last_name}
        Company: {company.name if company else lead.company_name}
        Industry: {lead.industry}
        Our Services: {context['services']}
        Tone: {tone}
        Sender: {context['sender_name']} from {context['sender_company']}
        
        Previous context: {lead.notes[:500] if lead.notes else 'First contact'}
        
        {f'Template reference: {template.subject}' if template else ''}
        
        Write a concise, personalized email. Include subject line.
        Format: SUBJECT: [subject]\n\n[body]
        """

    def _parse_email_response(self, response: str) -> tuple:
        lines = response.strip().split('\n')
        subject = lines[0].replace('SUBJECT:', '').strip() if lines[0].startswith('SUBJECT:') else 'Re: Our Services'
        body = '\n'.join(lines[1:]).strip() if len(lines) > 1 else response
        return subject, body

    def _fallback_email(self, context, email_type) -> tuple:
        templates = {
            'INTRO': (
                f"Introduction: {context['services']} for {context['company'].name if context['company'] else context['lead'].company_name}",
                f"Hi {context['contact'].first_name if context['contact'] else context['lead'].first_name},\n\n"
                f"I'm reaching out because {context['company'].name if context['company'] else context['lead'].company_name} "
                f"might benefit from our {context['services']}.\n\n"
                f"Would you be open to a brief call to discuss?\n\n"
                f"Best regards,\n{context['sender_name']}"
            ),
            'FOLLOW_UP': (
                f"Following up: {context['services']}",
                f"Hi {context['contact'].first_name if context['contact'] else context['lead'].first_name},\n\n"
                f"Following up on my previous note about {context['services']}.\n\n"
                f"Let me know if this is relevant.\n\n"
                f"Best,\n{context['sender_name']}"
            ),
        }
        return templates.get(email_type, templates['INTRO'])
