# KriyoHealth architecture

KriyoHealth is an opt-in workspace in the existing Next.js dashboard and a Django REST app in the existing PostgreSQL database. It serves finance and operations teams using financial evidence imported from hospital systems. The tenant is the organization boundary. Existing branch memberships scope each query and mutation. The first release uses one configured reporting currency per tenant.

| Repository capability | Healthcare use |
| --- | --- |
| Accounts, tenant memberships and branch selectors | Resolve identity, workspace status and branch access on every request |
| Admin Console Feature and tenant overrides | Pilot enablement and frontend visibility |
| Invoices, vendors, procurement PO and GRN | Supplier documents and master data stay in their existing tables |
| Universal reconciliation and supplier-invoice strategy | Three-way matching, duplicate detection, tolerance checks and run history |
| Inventory item, location, balance and warehouse lot | Expiry risk, stock valuation and first-expiry-first-out planning |
| Audit, approvals, payments, ledger, contracts | Reuse audit events now and retain ERP approval and posting boundaries |
| CRM, HR, fleet and notifications | Existing CRM stays outside the patient data boundary. Later releases extend HR and notifications. Fleet stays independent. |
| Next.js dashboard shell, API client and UI components | Navigation, session lifecycle, workspace selection and shared interaction patterns |
| Django migrations, pytest, Vitest, Docker, Nginx, AWS CI/CD | Existing delivery and test paths |

Revenue assurance stores branch-scoped financial evidence with a stable source identifier, service date, department, service category, invoice reference and decimal amounts. Rules are tenant-scoped and effective dated. Exceptions retain a snapshot of amounts and evidence. A locked workflow records review, disposition, correction approval and recovery, with a second actor required for approval. Corrections and collections remain under existing finance controls.

Phase 1 accepts bounded CSV and XLSX imports with atomic validation and replay protection. Imports are financial metadata only. Inventory uses the existing warehouse stock ledger and excludes expired or quarantined stock from FEFO suggestions. Supplier matching uses existing ERP invoices and checks both Healthcare and the ERP verification entitlement.

The executive dashboard and financial reports use live tenant, branch, and department-scoped queries. Revenue evidence dates drive revenue filters. Inventory is a current snapshot. Final insurer shortfalls use imported evidence and are reported separately from service billing leakage.

Department policies attach to existing memberships and restrict healthcare records by branch and department pair. An organization-wide owner manages these policies. Operations with shared warehouse or unclassified invoice data require broader access. The existing Celery worker generates personal scheduled reports, saving the latest snapshot with its authorization scope so exports can be rechecked against current access.

Future integrations use adapters with credential references, source identifiers, replay protection, scoped synchronization logs and read-only access by default. Production access requires deployment-specific privacy and security assessment, recovery exercises and review of external interfaces.
