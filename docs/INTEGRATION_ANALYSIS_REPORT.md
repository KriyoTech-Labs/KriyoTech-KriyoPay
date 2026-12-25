# Integration Analysis Report: Exora + DataForge → KriyoConnect CRM

**Date:** December 23, 2026  
**Prepared by:** Senior Software Architect / AI Automation Engineer  
**Status:** Phase 1 Complete - Awaiting Approval for Phase 2

---

## Executive Summary

This report analyzes the integration of two open-source projects—**Exora** (B2B prospecting CRM) and **DataForge** (business data enrichment engine)—into the existing **KriyoConnect CRM** (Django + Next.js) to create a unified **AI Lead Generator** module.

Both projects are MIT-licensed, self-hostable, and operate without mandatory paid APIs. They complement each other:
- **Exora** excels at **discovery** from structured public sources (OSM, GLEIF, Wikidata, government registries)
- **DataForge** excels at **enrichment** from websites + government data imports (FCC, NPI, SAM.gov) with local AI

---

## 1. Existing KriyoConnect CRM Architecture Analysis

### 1.1 Technology Stack
| Layer | Technology | Version/Details |
|-------|------------|-----------------|
| **Frontend** | Next.js 14+ | TypeScript, App Router, Tailwind CSS |
| **Backend** | Django + DRF | Python 3.12, PostgreSQL 18, Redis 7 |
| **Auth** | Custom JWT | KriyoPayJWTAuthentication, workspace isolation |
| **Async** | Celery + Redis | Multiple queues (celery, default, extraction, webhook, email, reconciliation, fleet) |
| **Deployment** | Docker Compose | Nginx reverse proxy, Certbot SSL, AWS EC2 |
| **AI** | NVIDIA Nemotron | Via existing `fleet.ai_services.LLMClient` |

### 1.2 Existing CRM Module: `sales_crm`
**Models** (already implemented, do NOT duplicate):
- `Company` - UUID PK, tenant-scoped, fields: name, industry, website, description, city/state/country, GSTIN, owner, company_size, business_category, relationship_status, linkedin_url, AI fields (ai_summary, ai_industry_classification, ai_potential_needs, ai_evidence_urls, ai_last_researched_at)
- `Contact` - UUID PK, linked to Company, fields: name, title, email, phone, linkedin_url, decision_maker, is_primary, contact_preferences
- `Lead` - UUID PK, tenant-scoped, fields: name, company_name, email, phone, website, industry, location, source, business_type, status (NEW→CONTACTED→RESPONDED→QUALIFIED→CONVERTED/UNQUALIFIED/LOST), score, ai_score, ai_qualification_category, ai_score_reasoning, ai_missing_info, ai_recommended_action, ai_last_scored_at
- `Opportunity`, `Activity`, `Task`, `SalesPipeline`, `SalesPipelineStage`, `SalesLeadSource`, `SalesLeadScore`, `SalesAgentConfiguration`, `SalesAgentExecution`, `SalesEmailTemplate`, `SalesCampaign`, `SalesCommunication`, `SalesAutomation`, `SalesSuppressionEntry`

**API Conventions:**
- All endpoints under `/api/v1/sales/` (mounted via config.urls)
- Tenant isolation via `HasTenantMembership` permission + `request.tenant`
- Standard pagination: `StandardResultsSetPagination` (page_size=25, max=100)
- Base classes: `TenantListCreate`, `TenantDetail` for CRUD
- Serializers exclude `tenant` field, use `TenantSerializer` base

**Background Processing:**
- Celery tasks in `sales_crm.tasks` (campaigns, qualification, research, discovery)
- `CELERY_BEAT_SCHEDULE` defines periodic tasks
- Existing `LeadDiscoveryService`, `CompanyResearchService`, `LeadQualificationService`, `SalesAssistantService`, `OutreachService` in `ai_services.py`

**AI Infrastructure (Existing):**
- `SalesAIConfig` reads from env: `NVIDIA_API_KEY`, `NVIDIA_MODEL`, `KRIYO_AI_ENABLED`, `KRIYO_LLM_PROVIDER`
- `LLMClient` wraps `fleet.ai_services.LLMClient`
- `LeadQualificationService` has explainable scoring with weights (industry_relevance: 25%, geographic_relevance: 15%, etc.)

---

## 2. Exora Repository Analysis

### 2.1 Overview
- **Repository:** https://github.com/Jahanzaib211/exora
- **License:** MIT ✅ (commercial use permitted)
- **Language:** Python 3.11+ (FastAPI) + TypeScript/React (frontend)
- **Status:** 5 commits, 1 star, 2 forks - early stage but functional
- **Architecture:** Single FastAPI app serving JSON API + built React SPA on port 8090

### 2.2 Discovery Sources (13 Built-in Connectors)

| Connector | Key | Source | License | API Key Required | Data Type |
|-----------|-----|--------|---------|------------------|-----------|
| OpenStreetMap | `osm` | Nominatim + Overpass | ODbL | No | Professional offices by type/city |
| GLEIF | `gleif` | api.gleif.org | CC0 | No | Legal entities by country/keyword |
| Wikidata | `wikidata` | query.wikidata.org | CC0 | No | Organisations with website, employees, founded |
| Companies House | `companies_house` | api.company-information.service.gov.uk | Open Gov | Yes (free) | UK registered companies |
| SEC Form D | `sec_formd` | sec.gov | Public Domain | No | US private fund/exempt offerings |
| NPI Registry | `npi` | npiregistry.cms.hhs.gov | Public Domain | No | US healthcare providers |
| France Registry | `france` | data.gouv.fr | Open Data | No | French company register (SIRENE) |
| Domains | `domains` | User-provided domains | N/A | No | Enrich from domain list |
| Website Crawler | `website` | Company websites | robots.txt | No | Scrapy-based enrichment |
| Job Boards | `jobs` | Greenhouse, Lever, Ashby | Site ToS | No | Hiring signals |
| News | `news` | News APIs | Varies | Optional | Mentions |
| GitHub | `github` | api.github.com | MIT/Apache | Optional | Tech companies |
| Seed Sheet | `seed-sheet` | CSV import | User data | No | User-provided data |

**Maintenance Connectors** (run on existing records):
- `verify` - DNS/MX/website/SMTP verification
- `archive` - Internet Archive snapshots
- `outreach_tick` - Bridge to outreach engine
- `contact_checks` - Email/phone validation

### 2.3 Data Model (SQLAlchemy)
Key tables: `companies`, `people`, `evidence`, `observations`, `runs`, `automations`, `signals`, `quality_checks`, `contact_checks`

**Provenance Model (Critical Differentiator):**
- `Evidence` - Raw source snapshots (HTML/API JSON) with SHA-256, archive_url
- `Observation` - Single field value + source + URL + confidence + run_id
- Every value traceable to source, timestamp, and raw evidence

### 2.4 Discovery Pipeline
```
User creates Run (via API/UI) 
    → Worker claims run (FOR UPDATE SKIP LOCKED for Postgres, atomic UPDATE for SQLite)
    → Connector.fetch(params) yields CompanyRecord objects
    → upsert_company() with deduplication (domain, LEI, company_number)
    → Auto-enrichment: queues "website" crawl for new companies with websites
    → verify_company() scores DNS, MX, SSL, email validity
    → Run marked done/failed with stats
```

### 2.5 Deployment & Operations
- **Docker Compose** included (app + optional Postgres)
- **SQLite default** (single file), Postgres for multi-replica
- **Systemd unit** provided for bare-metal
- **PM2 ecosystem.config.cjs** for always-on laptop
- **Reverse proxy required** (nginx, Caddy, Cloudflare Tunnel)
- **Environment variables** documented in `.env.example`

### 2.6 API Endpoints (Selected)
```
POST   /api/auth/login
GET    /api/auth/me
GET    /api/dashboard
GET    /api/plan
GET    /api/kpis
GET    /api/routine
GET    /api/events
GET    /api/calls
GET    /api/users          (admin)
POST   /api/users          (admin)
GET    /api/docs
GET    /api/docs/content
GET    /api/health
GET    /api/config
# Prospects API (prospects_api.py):
GET    /api/companies
POST   /api/companies
GET    /api/companies/{id}
PATCH  /api/companies/{id}
POST   /api/companies/{id}/enrich
GET    /api/people
POST   /api/runs           (create discovery run)
GET    /api/runs
GET    /api/runs/{id}
POST   /api/automations
GET    /api/automations
```

### 2.7 Licensing & Compliance
- All sources documented in `docs/ARCHITECTURE.md` with licenses
- ODbL (OSM) requires attribution, share-alike for derived DB
- CC0 sources (GLEIF, Wikidata) - no restrictions
- robots.txt obeyed, rate-limited per host, honest User-Agent
- No LinkedIn scraping, no CAPTCHA evasion

---

## 3. DataForge Repository Analysis

### 3.1 Overview
- **Repository:** https://github.com/Nuclear-Marmalade/dataforge
- **License:** MIT ✅ (commercial use permitted)
- **Language:** Python 3.10+ (stdlib-first, minimal deps)
- **Status:** 45 commits, 66 stars, 15 forks - active development
- **Architecture:** CLI tool (`forge`) + optional FastAPI dashboard + MCP server

### 3.2 Enrichment Capabilities

#### Web Scraping Track (No LLM Required)
- **Email extraction** (6 layers): mailto, regex, Cloudflare decode, JSON-LD, obfuscation decode, contact page crawl
- **Tech detection** (30+): WordPress, Shopify, React, Next.js, Stripe, Intercom, GA, Tailwind, etc.
- **SSL validation**, **site speed**, **CMS detection**
- **Performance:** ~16K records/hr with 50 async workers

#### AI Enrichment Track (Local LLM via Ollama)
- **Model:** Gemma 4:26B (recommended) via Ollama
- **Outputs:** Business summary, industry classification (20-category whitelist), health score (0-100), pain points
- **Performance:** ~7-20K records/day depending on hardware

#### Government Data Importers
| Importer | Source | Records | API Key | Key Fields |
|----------|--------|---------|---------|------------|
| FCC ULS | fcc.gov/uls | ~3M telecom licenses | No | Email, phone, name, address |
| NPI Registry | npiregistry.cms.hhs.gov | ~7M healthcare | No | NPI, authorized official (name, title, phone), taxonomy |
| SAM.gov | sam.gov | ~900K federal contractors | Yes (free) | UEI, cage code, NAICS, POC |

#### SMTP Verification
- Generates candidates (info@, contact@, admin@, etc.)
- Verifies via RCPT TO without sending mail
- Configurable EHLO domain and FROM address

#### "Who to Reach" (`forge contacts`)
- Crawls company's own public pages (about, team, contact, Impressum, partner programs)
- Extracts named people with titles, prioritizes marketing/partnerships
- Finds inboxes on company domain, contact forms, partner programs
- Infers email format ONLY when a named person's address reveals it
- Respects robots.txt, falls back to Wayback Machine for blocked sites

### 3.3 Data Model (PostgreSQL/SQLite)
Table `businesses` with 38 columns:
- Core: id, name, dba_name, phone, email, website_url, address, city, state, zip, county, lat/long
- Classification: industry, sub_industry, business_type, employee_estimate, year_established
- Enrichment: ai_summary, pain_points (JSON), opportunities (JSON), health_score
- Tech: tech_stack (JSON), cms_detected, ssl_valid, site_speed_ms, has_booking, has_chat
- NPI: npi_number, contact_name, contact_title, contact_email, contact_phone
- Tracking: email_source, all_emails (JSON), last_enriched_at, enrichment_attempts, created_at, updated_at

**Key Design:** COALESCE writes (never overwrites existing non-null data), checkpoint-based resume

### 3.4 CLI Commands
```bash
forge enrich --mode email|ai|both --workers 50 --resume
forge enrich --file leads.csv --output enriched.csv
forge import --file businesses.csv
forge export --output results.csv --format csv|json
forge discover --zip 33602 --enrich --output tampa.csv
forge contacts zyto.com eng3corp.com --output contacts.csv --people-output people.csv
forge dashboard --port 8765
forge mcp-server
forge config show|set KEY VALUE
forge status
```

### 3.5 MCP Integration
- Exposes tools: `forge_discover`, `forge_enrich_record`, `forge_stats`, `forge_search`, `forge_export`
- Configurable in `~/.claude.json` for Claude Desktop

### 3.6 Deployment
- **PostgreSQL required** (no SQLite for production enrichment)
- **Ollama** for local AI (optional but recommended)
- **Python package** installable via `pip install -e .`
- **Dashboard** via FastAPI + uvicorn + Jinja2

---

## 4. Compatibility & Licensing Report

### 4.1 License Compatibility

| Project | License | Commercial Use | Modification | Distribution | Patent Grant |
|---------|---------|----------------|--------------|--------------|--------------|
| Exora | MIT | ✅ | ✅ | ✅ | ✅ |
| DataForge | MIT | ✅ | ✅ | ✅ | ✅ |
| KriyoConnect | Proprietary | ✅ | ✅ | ✅ | N/A |

**Verdict:** Both MIT-licensed projects can be freely integrated into proprietary KriyoConnect. No copyleft concerns.

### 4.2 Data Source Licenses

| Source | License | Attribution Required | Share-Alike | Commercial OK |
|--------|---------|---------------------|-------------|---------------|
| OpenStreetMap | ODbL | ✅ | ✅ (derived DB) | ✅ |
| GLEIF | CC0 | No | No | ✅ |
| Wikidata | CC0 | No | No | ✅ |
| UK Companies House | Open Gov | ✅ | No | ✅ |
| SEC EDGAR | Public Domain | No | No | ✅ |
| NPI Registry | Public Domain | No | No | ✅ |
| France SIRENE | Open Data | ✅ | No | ✅ |
| FCC ULS | Public Domain | No | No | ✅ |
| SAM.gov | Gov Works | No | No | ✅ |

**Action Required:** OSM/ODbL requires attribution in UI and share-alike for derived database. Since we're not redistributing the DB, attribution in UI ("Data © OpenStreetMap contributors") suffices.

### 4.3 Technical Compatibility Matrix

| Aspect | Exora | DataForge | KriyoConnect | Integration Approach |
|--------|-------|-----------|--------------|---------------------|
| Language | Python 3.11+ | Python 3.10+ | Python 3.12 | ✅ Compatible |
| DB | SQLite/Postgres | SQLite/Postgres | PostgreSQL 18 | ✅ Shared Postgres |
| ORM | SQLAlchemy 2.1 | Raw SQL + psycopg2 | Django ORM | Adapter pattern |
| Async | httpx + threading | aiohttp + asyncio | Celery (sync workers) | Run as separate services |
| AI | NVIDIA Nemotron | Ollama (Gemma) | NVIDIA Nemotron | Provider abstraction |
| Deployment | Docker, systemd, PM2 | Docker, pip | Docker Compose | Separate containers |
| API | FastAPI (REST) | CLI + MCP + FastAPI (dash) | DRF (REST) | Service adapters |

---

## 5. Integration Architecture Design

### 5.1 High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        KRIYOCONNECT CRM (Existing)                      │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌────────────┐  │
│  │   Next.js    │  │    Django    │  │  PostgreSQL  │  │   Redis    │  │
│  │   Frontend   │◄─►│    Backend   │◄─►│   (Shared)   │◄─►│  (Celery)  │  │
│  └──────────────┘  └──────┬───────┘  └──────────────┘  └────────────┘  │
│                           │                                             │
│                    ┌──────▼───────┐                                    │
│                    │ sales_crm app│                                    │
│                    │ (Leads, Cos, │                                    │
│                    │  Contacts...)│                                    │
│                    └──────┬───────┘                                    │
└───────────────────────────│────────────────────────────────────────────┘
                            │
              ┌─────────────┼─────────────┐
              ▼             ▼             ▼
┌─────────────────────┐ ┌─────────────────────┐ ┌─────────────────────┐
│   EXORA SERVICE     │ │   DATAFORGE SERVICE │ │  AI LEAD GENERATOR  │
│   (Discovery)       │ │   (Enrichment)      │ │  (Orchestration)    │
│                     │ │                     │ │                     │
│ • FastAPI on :8090  │ │ • PostgreSQL        │ │ • Django app:       │
│ • SQLite/Postgres   │ │   (shared or own)   │ │   ai_lead_generator │
│ • 13 connectors     │ │ • Ollama (local)    │ │ • Service adapters  │
│ • Provenance tracking│ │ • CLI + MCP        │ │ • Background jobs   │
│ • Auto-enrichment   │ │ • Gov data imports  │ │ • Lead scoring      │
└─────────────────────┘ └─────────────────────┘ └─────────────────────┘
```

### 5.2 Service Adapter Pattern

```
backend/
  apps/
    ai_lead_generator/
      models.py              # Supporting models only (jobs, scores, imports)
      serializers.py
      views.py
      urls.py
      permissions.py
      tasks.py               # Celery tasks for async operations
      services/
        __init__.py
        source_registry.py   # DiscoverySource enum, provider config
        exora_adapter.py     # HTTP client → Exora API
        dataforge_adapter.py # CLI subprocess / HTTP → DataForge dashboard
        lead_scoring.py      # Configurable scoring engine
        duplicate_detection.py
        crm_import.py        # Import into sales_crm models
        enrichment_orchestrator.py  # Coordinates Exora + DataForge
```

### 5.3 Data Flow

#### Discovery Flow (Exora)
```
User submits search criteria (industry, location, keywords)
    │
    ▼
POST /api/ai-leads/search/ → Creates LeadGenerationJob (PENDING)
    │
    ▼
Celery task: discover_leads_async(job_id)
    │
    ├─► ExoraAdapter.create_run(source="osm", params={segment, city, country})
    ├─► ExoraAdapter.create_run(source="gleif", params={country, query})
    ├─► ExoraAdapter.create_run(source="wikidata", params={segment, country})
    ├─► ExoraAdapter.create_run(source="npi", params={state})  [if healthcare]
    ├─► ExoraAdapter.create_run(source="companies_house", ...) [if UK]
    └─► ExoraAdapter.create_run(source="sec_formd", ...)       [if US finance]
    │
    ▼
Poll Exora /api/runs/{id} until status="done"
    │
    ▼
ExoraAdapter.fetch_companies(run_ids) → Normalize to DiscoveredCompany[]
    │
    ▼
Save to DiscoveredCompany model (tenant-scoped, provenance: source, source_url, run_id)
    │
    ▼
Trigger Enrichment Flow (async)
```

#### Enrichment Flow (DataForge)
```
For each DiscoveredCompany (batch):
    │
    ├─► DataForgeAdapter.enrich_company(website_url)  [web scraping track]
    │       → emails, tech_stack, cms, ssl, site_speed
    │
    ├─► DataForgeAdapter.enrich_company_ai(company_data)  [AI track]
    │       → ai_summary, industry, health_score, pain_points
    │
    ├─► DataForgeAdapter.verify_email(email_candidates)  [SMTP verification]
    │       → verified_email, verification_details
    │
    ├─► DataForgeAdapter.find_contacts(website_url)  ["who to reach"]
    │       → named people, titles, inboxes, partner programs
    │
    └─► Government data match (if applicable)
            → FCC ULS (telecom), NPI (healthcare), SAM.gov (contractors)
    │
    ▼
Save to DiscoveredContact, update DiscoveredCompany
    │
    ▼
Trigger Lead Scoring
```

#### Scoring & Import Flow
```
LeadScoringService.score(discovered_company, discovered_contacts)
    │
    ├─► Industry relevance (25%)
    ├─► Geographic relevance (15%)
    ├─► Website credibility (15%)
    ├─► Contact availability (15%)
    ├─► Description relevance (15%)
    └─► Info completeness (15%)
    │
    ▼
LeadScore model (0-100, category, factors, reasoning, missing_info)
    │
    ▼
User reviews in UI → Select → POST /api/ai-leads/bulk-import/
    │
    ▼
DuplicateDetectionService.check(website, email, name)
    │
    ├─► If duplicate: link to existing Company/Contact/Lead
    └─► If new: CRMLeadImportService.import()
            → Create Company, Contact, Lead in sales_crm
            → Link DiscoveredCompany/Contact to CRM records
            → Create Activity (LEAD_CREATED, AI_RESEARCH, AI_QUALIFICATION)
```

---

## 6. Required Database Changes

### 6.1 New Models (in `ai_lead_generator/models.py`)

```python
# LeadGenerationJob - Tracks discovery searches
class LeadGenerationJob(models.Model):
    id = UUIDField(pk=True, default=uuid4)
    tenant = FK(Tenant)
    name = CharField(200)
    criteria = JSONField()  # industry, location, keywords, sources, max_results
    status = CharField(choices=[PENDING, RUNNING, COMPLETED, FAILED, PARTIAL])
    sources_requested = JSONField(default=list)  # ["osm", "gleif", ...]
    total_discovered = PositiveIntegerField(default=0)
    total_enriched = PositiveIntegerField(default=0)
    total_qualified = PositiveIntegerField(default=0)
    total_imported = PositiveIntegerField(default=0)
    error_message = TextField(blank=True)
    created_by = FK(User)
    created_at, started_at, completed_at = DateTimeFields
    # Indexes: tenant+status+created_at, tenant+created_by

# DiscoveredCompany - Raw discovery output (before enrichment)
class DiscoveredCompany(models.Model):
    id = UUIDField(pk=True, default=uuid4)
    tenant = FK(Tenant)
    job = FK(LeadGenerationJob, related_name='discovered_companies')
    # Core fields (from Exora CompanyRecord)
    name = CharField(300)
    domain = CharField(253, blank=True)  # registrable domain
    website = URLField(blank=True)
    country = CharField(2, blank=True)
    city = CharField(120, blank=True)
    state = CharField(100, blank=True)
    address = TextField(blank=True)
    segment = CharField(48, blank=True)  # Exora segment
    phone = CharField(32, blank=True)
    general_email = EmailField(blank=True)
    linkedin_url = URLField(blank=True)
    description = TextField(blank=True)
    socials = JSONField(default=dict)
    tech_stack = JSONField(default=list)
    email_provider = CharField(48, blank=True)
    email_security = CharField(32, blank=True)
    domain_created_on = DateField(null=True)
    employees = PositiveIntegerField(null=True)
    founded = PositiveIntegerField(null=True)
    lei = CharField(20, blank=True)
    company_number = CharField(32, blank=True)
    registry_status = CharField(32, blank=True)
    size_band = CharField(32, blank=True)
    # Exora provenance
    source = CharField(48)  # osm, gleif, wikidata, etc.
    source_url = URLField()  # Exora evidence URL
    source_run_id = CharField(32)  # Exora run ID
    confidence = FloatField(default=0.5)
    # Enrichment status
    enrichment_status = CharField(choices=[PENDING, RUNNING, COMPLETED, FAILED, SKIPPED], default=PENDING)
    enrichment_error = TextField(blank=True)
    enriched_at = DateTimeField(null=True)
    # Duplicate detection
    duplicate_of = FK('Company', null=True, blank=True, on_delete=SET_NULL)
    is_duplicate = BooleanField(default=False)
    # Timestamps
    created_at, updated_at = DateTimeFields

# DiscoveredContact - Enriched contacts from DataForge
class DiscoveredContact(models.Model):
    id = UUIDField(pk=True, default=uuid4)
    tenant = FK(Tenant)
    company = FK(DiscoveredCompany, related_name='discovered_contacts')
    name = CharField(200)
    title = CharField(300, blank=True)
    seniority = CharField(24, blank=True)  # owner, c_level, director, manager, etc.
    email = EmailField(blank=True)
    email_status = CharField(24, blank=True)  # published, role, verified, invalid_domain, built
    phone = CharField(32, blank=True)
    linkedin_url = URLField(blank=True)
    source = CharField(48)  # dataforge_contacts, dataforge_smtp, npi_official, etc.
    source_url = URLField(blank=True)
    confidence = FloatField(default=0.5)
    # Duplicate detection
    duplicate_of = FK('Contact', null=True, blank=True, on_delete=SET_NULL)
    is_duplicate = BooleanField(default=False)
    created_at, updated_at = DateTimeFields

# EnrichmentJob - Tracks DataForge enrichment runs
class EnrichmentJob(models.Model):
    id = UUIDField(pk=True, default=uuid4)
    tenant = FK(Tenant)
    discovered_company = FK(DiscoveredCompany)
    mode = CharField(choices=[EMAIL, AI, BOTH, CONTACTS, SMTP, GOV_DATA])
    status = CharField(choices=[PENDING, RUNNING, COMPLETED, FAILED])
    input_data = JSONField(default=dict)
    output_data = JSONField(default=dict)
    error_message = TextField(blank=True)
    created_at, started_at, completed_at = DateTimeFields

# LeadScore - Explainable scoring (extends existing SalesLeadScore)
class LeadScore(models.Model):
    id = UUIDField(pk=True, default=uuid4)
    tenant = FK(Tenant)
    discovered_company = FK(DiscoveredCompany, null=True, blank=True)
    lead = FK('sales_crm.Lead', null=True, blank=True, on_delete=CASCADE)
    score = PositiveSmallIntegerField()  # 0-100
    category = CharField(32)  # HIGH_PRIORITY, MEDIUM_PRIORITY, LOW_PRIORITY, UNQUALIFIED
    factors = JSONField(default=dict)  # {industry_relevance: 80, ...}
    reasoning = TextField()
    missing_info = JSONField(default=list)
    recommended_action = TextField()
    weights_used = JSONField(default=dict)  # snapshot of weights at scoring time
    model_version = CharField(32, default='v1.0')
    created_at = DateTimeField(auto_now_add=True)

# LeadImportHistory - Audit trail for imports
class LeadImportHistory(models.Model):
    id = UUIDField(pk=True, default=uuid4)
    tenant = FK(Tenant)
    job = FK(LeadGenerationJob, null=True, blank=True)
    discovered_company = FK(DiscoveredCompany)
    discovered_contacts = JSONField(default=list)  # IDs imported
    action = CharField(choices=[IMPORTED, REJECTED, SKIPPED_DUPLICATE, UPDATED_EXISTING])
    crm_company = FK('sales_crm.Company', null=True, blank=True)
    crm_contact = FK('sales_crm.Contact', null=True, blank=True)
    crm_lead = FK('sales_crm.Lead', null=True, blank=True)
    performed_by = FK(User)
    notes = TextField(blank=True)
    created_at = DateTimeField(auto_now_add=True)

# DiscoveryProvider - Configurable source registry
class DiscoveryProvider(models.Model):
    id = UUIDField(pk=True, default=uuid4)
    tenant = FK(Tenant)
    key = CharField(48)  # osm, gleif, wikidata, etc.
    name = CharField(120)
    description = TextField(blank=True)
    is_enabled = BooleanField(default=True)
    requires_api_key = BooleanField(default=False)
    api_key_setting = CharField(100, blank=True)  # env var name
    default_params = JSONField(default=dict)
    rate_limit_per_minute = PositiveIntegerField(default=60)
    priority = PositiveIntegerField(default=100)
    created_at, updated_at = DateTimeFields
```

### 6.2 Indexes & Constraints
```python
# DiscoveredCompany
Index(fields=['tenant', 'job', 'enrichment_status'])
Index(fields=['tenant', 'domain'])  # for duplicate detection
Index(fields=['tenant', 'source', 'source_run_id'])
UniqueConstraint(fields=['tenant', 'source', 'source_run_id', 'name'], name='unique_discovery_record')

# DiscoveredContact
Index(fields=['tenant', 'company', 'email'])
Index(fields=['tenant', 'email'])  # cross-company duplicate detection

# LeadScore
Index(fields=['tenant', 'discovered_company'])
Index(fields=['tenant', 'lead', 'created_at'])

# LeadImportHistory
Index(fields=['tenant', 'job', 'created_at'])
Index(fields=['tenant', 'crm_lead'])
```

---

## 7. API Design (Following Existing Conventions)

### 7.1 Endpoints (under `/api/v1/sales/ai-leads/`)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `search/` | Start new discovery job |
| GET | `jobs/` | List discovery jobs (paginated) |
| GET | `jobs/{id}/` | Get job details + progress |
| GET | `discovered/` | List discovered companies (filterable) |
| GET | `discovered/{id}/` | Company detail + contacts + score |
| POST | `enrich/` | Trigger enrichment for discovered companies |
| POST | `score/` | Trigger scoring for discovered companies |
| POST | `import/` | Import single discovered company |
| POST | `bulk-import/` | Bulk import selected companies |
| GET | `history/` | Import history (paginated) |
| GET | `statistics/` | Dashboard statistics |
| GET | `providers/` | List available discovery providers |
| PATCH | `providers/{id}/` | Enable/disable/configure provider |

### 7.2 Request/Response Examples

**POST /api/v1/sales/ai-leads/search/**
```json
{
  "name": "Logistics companies in Pune",
  "criteria": {
    "industry": "transportation logistics",
    "country": "IN",
    "state": "MH",
    "city": "Pune",
    "keywords": ["fleet", "transport", "logistics", "warehousing"],
    "business_type": "B2B",
    "company_size": "10-500",
    "sources": ["osm", "gleif", "wikidata", "npi"],
    "max_results": 100
  }
}
```

**Response:**
```json
{
  "job_id": "uuid",
  "status": "PENDING",
  "message": "Discovery job queued"
}
```

**GET /api/v1/sales/ai-leads/discovered/?job_id=uuid&enrichment_status=COMPLETED&min_score=60**
```json
{
  "count": 42,
  "next": "...",
  "previous": null,
  "results": [{
    "id": "uuid",
    "name": "Pune Logistics Pvt Ltd",
    "domain": "punelogistics.com",
    "website": "https://punelogistics.com",
    "industry": "transportation logistics",
    "city": "Pune",
    "state": "MH",
    "country": "IN",
    "phone": "+91-20-XXXXXXXX",
    "general_email": "info@punelogistics.com",
    "source": "osm",
    "source_url": "https://www.openstreetmap.org/way/12345",
    "confidence": 0.85,
    "enrichment_status": "COMPLETED",
    "contacts_count": 3,
    "lead_score": {
      "score": 78,
      "category": "MEDIUM_PRIORITY",
      "factors": {"industry_relevance": 90, "geographic_relevance": 100, ...},
      "reasoning": "Strong industry match in target location...",
      "missing_info": ["annual_revenue", "decision_maker_phone"]
    }
  }]
}
```

---

## 8. Frontend Implementation Plan

### 8.1 Navigation Integration
```
CRM
 ├── Dashboard
 ├── Leads
 ├── Companies
 ├── Contacts
 ├── AI Lead Generator        ← NEW
 │    ├── Discover Leads      ← Search form + progress
 │    ├── Enriched Leads      ← Results table with filters
 │    ├── Lead Scoring        ← Score visualization + breakdown
 │    ├── Import History      ← Audit log
 │    └── Search History      ← Past jobs
 └── Activities
```

### 8.2 Key Pages (using existing design system)

| Page | Components (Reuse) | New Components |
|------|-------------------|----------------|
| **Discover Leads** | `Card`, `Form`, `Select`, `MultiSelect`, `Button`, `Tabs` | `DiscoveryCriteriaForm`, `SourceSelector`, `JobProgressWidget` |
| **Enriched Leads** | `DataTable`, `FilterBar`, `Pagination`, `Badge`, `Tooltip` | `EnrichedLeadRow`, `EnrichmentStatusBadge`, `ProvenanceTooltip` |
| **Company Detail** | `Card`, `Tabs`, `Accordion`, `Avatar`, `Link` | `CompanyIntelligencePanel`, `ContactList`, `SourceEvidencePanel` |
| **Lead Scoring** | `ProgressBar`, `Chart`, `Card`, `Alert` | `ScoreBreakdownChart`, `FactorWeightEditor`, `QualificationReasons` |
| **Bulk Import** | `DataTable` (with selection), `Modal`, `Form`, `Select` | `ImportPreviewModal`, `DuplicateResolutionPanel`, `AssignOwnerSelect` |
| **Search History** | `DataTable`, `DateRangePicker`, `Badge` | `JobSummaryCard`, `JobMetricsDisplay` |
| **Settings** | `Form`, `Switch`, `TextField`, `Select` | `ProviderConfigForm`, `WeightConfigForm`, `ApiKeyInput` |

### 8.3 State Management
- Use existing `hooks/api/` for data fetching
- New hooks: `useDiscoveryJobs`, `useDiscoveredLeads`, `useLeadScoring`, `useImportHistory`
- Leverage existing `contexts/ui/` for modals/drawers

---

## 9. Deployment Architecture

### 9.1 Docker Compose Extensions

```yaml
# Additional services in docker-compose.yml
services:
  # Exora Discovery Service
  exora:
    build:
      context: ./exora
      dockerfile: Dockerfile
    container_name: kriyo-exora
    environment:
      - PROSPECTOR_DATABASE_URL=postgresql://kriyopay:${POSTGRES_PASSWORD}@postgres:5432/kriyopay_exora
      - PROSPECTOR_SECRET_KEY=${EXORA_SECRET_KEY}
      - PROSPECTOR_ORG_NAME=KriyoConnect
      - PROSPECTOR_OPERATOR_TIMEZONE=Asia/Kolkata
      - PROSPECTOR_CONTACT_EMAIL=info@kriyotechlabs.com
      - PROSPECTOR_COMPANIES_HOUSE_KEY=${COMPANIES_HOUSE_KEY}
      - PROSPECTOR_COOKIE_SECURE=true
      - PROSPECTOR_WORKER_ENABLED=true
      - PROSPECTOR_SCHEDULER_ENABLED=true
      - PROSPECTOR_ENGINE_ENABLED=false  # We don't use Exora's outreach engine
    volumes:
      - exora_data:/data
    ports:
      - "8090:8090"
    depends_on:
      postgres:
        condition: service_healthy
    networks:
      - kriyopay-network
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "-q", "--spider", "http://localhost:8090/api/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  # DataForge Enrichment Service
  dataforge:
    build:
      context: ./dataforge
      dockerfile: Dockerfile
    container_name: kriyo-dataforge
    environment:
      - FORGE_DB_HOST=postgres
      - FORGE_DB_PORT=5432
      - FORGE_DB_USER=kriyopay
      - FORGE_DB_PASSWORD=${POSTGRES_PASSWORD}
      - FORGE_DB_NAME=kriyopay_dataforge
      - FORGE_DB_BACKEND=postgresql
      - ANTHROPIC_API_KEY=${ANTHROPIC_API_KEY}  # Optional: for Haiku audit
      - OLLAMA_URL=http://ollama:11434
      - OLLAMA_MODEL=gemma4:26b
      - SAM_GOV_API_KEY=${SAM_GOV_API_KEY}
      - FORGE_SMTP_FROM=verify@kriyotechlabs.com
      - FORGE_SMTP_EHLO=kriyotechlabs.com
    volumes:
      - dataforge_data:/data
      - ./dataforge/data:/app/data:ro  # FCC/NPI/SAM data files
    depends_on:
      postgres:
        condition: service_healthy
      ollama:
        condition: service_started
    networks:
      - kriyopay-network
    restart: unless-stopped
    command: >
      sh -c "forge enrich --mode both --workers 50 --resume"

  # Ollama for Local AI (DataForge)
  ollama:
    image: ollama/ollama:latest
    container_name: kriyo-ollama
    volumes:
      - ollama_data:/root/.ollama
    ports:
      - "11434:11434"
    networks:
      - kriyopay-network
    restart: unless-stopped
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]

volumes:
  exora_data:
  dataforge_data:
  ollama_data:
```

### 9.2 Nginx Routing Additions
```nginx
# In nginx/conf.d/kriyoconnect.conf
location /api/exora/ {
    proxy_pass http://exora:8090/api/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location /api/dataforge/ {
    proxy_pass http://dataforge:8765/;  # If dashboard enabled
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
}
```

### 9.3 Environment Variables Template (.env.ai-lead-generator)
```bash
# Exora
EXORA_SECRET_KEY=                    # Generate: openssl rand -hex 32
EXORA_API_URL=http://exora:8090
COMPANIES_HOUSE_KEY=                 # Free from developer.company-information.service.gov.uk

# DataForge
ANTHROPIC_API_KEY=                   # Optional: for Haiku audit agent
SAM_GOV_API_KEY=                     # Free from api.data.gov
FORGE_SMTP_FROM=verify@kriyotechlabs.com
FORGE_SMTP_EHLO=kriyotechlabs.com

# AI Lead Generator
AI_LEAD_GENERATOR_ENABLED=true
AI_LEAD_GENERATOR_DEFAULT_SOURCES=osm,gleif,wikidata,npi
AI_LEAD_GENERATOR_MAX_DAILY_DISCOVERY=100
AI_LEAD_GENERATOR_SCORING_WEIGHTS='{"industry_relevance":25,"geographic_relevance":15,"website_credibility":15,"contact_availability":15,"description_relevance":15,"info_completeness":15}'
```

---

## 10. Implementation Phases

### Phase 1: Repository Analysis & Compatibility Verification ✅ **COMPLETE**
- [x] Inspect KriyoConnect architecture
- [x] Analyze Exora (sources, API, data model, licensing)
- [x] Analyze DataForge (enrichment, CLI, gov data, licensing)
- [x] Produce this report

### Phase 2: Architecture Design & Integration Plan 📋 **READY FOR APPROVAL**
- [ ] Finalize service adapter interfaces
- [ ] Define database migration strategy
- [ ] Design API contracts
- [ ] Plan Docker/Compose integration
- [ ] Get stakeholder approval

### Phase 3: Exora Discovery Integration
- [ ] Add Exora as Docker service
- [ ] Create `ExoraAdapter` service class
- [ ] Implement discovery job orchestration (Celery task)
- [ ] Create `DiscoveredCompany` model + migrations
- [ ] Build discovery API endpoints
- [ ] Basic UI: Search form + job progress

### Phase 4: DataForge Enrichment Integration
- [ ] Add DataForge + Ollama as Docker services
- [ ] Create `DataForgeAdapter` service class
- [ ] Implement enrichment pipeline (web + AI + SMTP + contacts)
- [ ] Create `DiscoveredContact`, `EnrichmentJob` models
- [ ] Government data importers (FCC, NPI, SAM) as periodic tasks
- [ ] Build enrichment API endpoints

### Phase 5: Lead Scoring & Duplicate Detection
- [ ] Implement configurable `LeadScoringService`
- [ ] Create `LeadScore` model
- [ ] Implement `DuplicateDetectionService` (website, email, name+location)
- [ ] Score breakdown UI with factor weights editor

### Phase 6: CRM Import Integration
- [ ] Implement `CRMLeadImportService`
- [ ] Create `LeadImportHistory` audit model
- [ ] Bulk import with preview + duplicate resolution
- [ ] Link to existing `sales_crm` models (Company, Contact, Lead)
- [ ] Activity logging (LEAD_CREATED, AI_RESEARCH, AI_QUALIFICATION)

### Phase 7: Frontend UI
- [ ] Navigation integration
- [ ] Discover Leads page
- [ ] Enriched Leads table with filters
- [ ] Company detail with provenance
- [ ] Lead scoring visualization
- [ ] Bulk import modal
- [ ] Search history page
- [ ] Settings (providers, weights, API keys)

### Phase 8: Testing & Security Review
- [ ] Unit tests for adapters
- [ ] Integration tests for API endpoints
- [ ] Duplicate detection test cases
- [ ] Lead scoring accuracy tests
- [ ] Import idempotency tests
- [ ] Security: SSRF protection, input sanitization, rate limiting
- [ ] Load testing with 1000+ discoveries

### Phase 9: Docker & AWS Deployment
- [ ] Finalize docker-compose.yml
- [ ] Health checks for all services
- [ ] Persistent volumes configuration
- [ ] Backup/restore procedures
- [ ] Logging aggregation (Loki/Grafana)
- [ ] Deploy to staging → production

---

## 11. Risk Assessment & Mitigation

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Exora API changes (early project) | Medium | High | Pin Exora version, adapter pattern isolates changes |
| DataForge CLI output parsing breaks | Low | Medium | Use DataForge as library (import forge) not CLI subprocess |
| OSM/Overpass rate limits | High | Medium | Implement exponential backoff, cache Nominatim results, use own Overpass instance |
| Ollama GPU requirements | Medium | High | Provide CPU fallback (smaller model), document GPU requirement |
| Duplicate detection false positives | Medium | High | Conservative matching, human review before import, audit log |
| Data quality from free sources | High | Medium | Confidence scores, provenance tracking, verification layer |
| PostgreSQL connection pooling contention | Medium | Medium | Separate DB schemas, PgBouncer, connection limits per service |
| ODbL share-alike compliance | Low | High | Legal review, attribution in UI, no DB redistribution |

---

## 12. Resource Requirements

### 12.1 Infrastructure (Additional)
| Service | CPU | RAM | Storage | GPU |
|---------|-----|-----|---------|-----|
| Exora | 1-2 vCPU | 2-4 GB | 10 GB | No |
| DataForge (workers) | 4-8 vCPU | 8-16 GB | 50 GB | No |
| Ollama (Gemma 26B) | 8+ vCPU | 32+ GB | 20 GB | **Yes (24GB VRAM)** |
| **Total Additional** | **13-18 vCPU** | **42-52 GB** | **80 GB** | **1 GPU** |

### 12.2 Development Effort Estimate
| Phase | Backend (days) | Frontend (days) | DevOps (days) |
|-------|----------------|-----------------|---------------|
| Phase 3: Exora Integration | 5 | 3 | 2 |
| Phase 4: DataForge Integration | 7 | 2 | 2 |
| Phase 5: Scoring & Dedup | 4 | 2 | 1 |
| Phase 6: CRM Import | 4 | 3 | 1 |
| Phase 7: Full Frontend | 2 | 8 | 1 |
| Phase 8: Testing | 3 | 2 | 1 |
| Phase 9: Deployment | 1 | 0 | 3 |
| **Total** | **26** | **20** | **11** |

**Estimated Timeline:** 8-10 weeks with 2 backend + 1 frontend + 1 DevOps engineer

---

## 13. Approval Request

### Requesting Approval For:
1. **Proceed to Phase 2** - Finalize technical design documents
2. **Infrastructure Provisioning** - GPU-enabled instance for Ollama (or CPU fallback decision)
3. **Third-party API Keys** - Companies House (free), SAM.gov (free), Anthropic (optional)
4. **Database Strategy** - Separate schemas in shared Postgres vs. separate DB instances

### Decisions Needed:
- [ ] **Ollama Deployment:** GPU instance (recommended) vs. CPU-only with smaller model (gemma4:2b)?
- [ ] **DataForge Database:** Shared PostgreSQL (separate schema `dataforge`) vs. separate DB instance?
- [ ] **Exora Database:** Shared PostgreSQL (separate schema `exora`) vs. SQLite on volume?
- [ ] **Scoring Weights:** Use proposed defaults or customize per tenant?
- [ ] **UI Framework:** Extend existing Next.js app vs. separate micro-frontend?

---

## Appendix A: Exora Connector Parameter Reference

```python
# Example: Creating an OSM discovery run via Exora API
POST /api/runs
{
  "source": "osm",
  "params": {
    "segment": "Law",           # Law, CPA, MSP, Healthcare
    "city": "Pune",
    "country": "IN",
    "limit": 200
  }
}

# GLEIF
{
  "source": "gleif",
  "params": {
    "country": "IN",
    "query": "logistics",
    "segment": "KSA SME",
    "limit": 200
  }
}

# Wikidata
{
  "source": "wikidata",
  "params": {
    "segment": "Healthcare",    # Law, CPA, Healthcare
    "country": "IN",
    "limit": 500
  }
}
```

---

## Appendix B: DataForge Enrichment Modes

```bash
# Web scraping only (emails, tech, SSL, speed)
forge enrich --mode email --workers 50 --resume

# AI only (summary, industry, health, pain points) - requires Ollama
forge enrich --mode ai

# Both tracks in parallel
forge enrich --mode both --workers 50

# Government data imports (run periodically)
python -m forge.importers.fcc_uls --data-dir /data/fcc
python -m forge.importers.npi_registry --all-states
python -m forge.importers.sam_gov --api-key $SAM_GOV_API_KEY
python -m forge.importers.smtp_verifier --workers 10

# Contact discovery ("who to reach")
forge contacts company1.com company2.com --output contacts.csv --people-output people.csv
```

---

**End of Report**

*This report represents the completion of Phase 1. Awaiting approval to proceed with Phase 2 (Architecture Design & Integration Plan).*