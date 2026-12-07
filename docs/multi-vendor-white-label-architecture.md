# KriyoConnect multi-vendor white-label architecture

**Status** Proposed for design review · 3 December 2026

Run one KriyoConnect product across multiple branded partner portals. Each company workspace keeps ownership of its branches, suppliers, trips, invoices, payments, and evidence. A partner can offer the product under its own brand and onboard multiple companies. Each company can invite multiple suppliers into a limited portal for invoice submission, status, and questions.

This design uses **partner** for the reseller or operator of a white-label portal and **supplier** for the existing invoice vendor. It assumes each workspace belongs to one partner or to KriyoConnect directly. A supplier serving two buying companies has a separate relationship and activity history in each workspace. Marketplace listings, commissions, and split settlements would need a separate commercial design.

## Architecture decision

Keep the existing Next.js, Django/DRF, PostgreSQL, Redis, and Celery stack. Add a partner and brand module to Django, a common authorization context for web/API/worker paths, and a host-aware frontend. Deploy one build per environment. Use shared PostgreSQL tables with workspace ownership and database enforcement on sensitive tables. Start on the existing cloud deployment topology and add a dedicated custom-domain ingress only when verified certificate and routing capacity requires it. [AWS deployment ADR](adr/0011-aws-deployment-architecture.md)

The earlier reseller deployment was retired. Keep its retirement and session rejection intact. The current product already has workspace membership, branch permissions, a supplier portal, a product brand profile, and company-level white-label configuration. Extend those contracts additively. The current theme endpoint can select a workspace from `X-Workspace`, and the white-label domain middleware rewrites that header. Replace those behaviors on new white-label hosts with an explicit, server-resolved site context. Keep Django identity and membership authoritative. Clerk Organizations would add a second organization directory with reconciliation work and is outside this design. [Retirement decision](KRIYOCONNECT_ONLY.md) · [Identity gateway](identity-gateway.md) · [Theme endpoint](../backend/config/whitelabel_views.py) · [Domain middleware](../backend/config/middleware.py)

```mermaid
flowchart LR
    Staff[Platform staff] --> Edge[HTTPS host routing]
    Partner[Partner staff] --> Edge
    Company[Company staff and drivers] --> Edge
    Supplier[Suppliers] --> Edge
    Edge --> Web[Next.js branded sites]
    Edge --> API[Django API]
    Web --> API
    API --> Context[Site resolution and access policy]
    Context --> Registry[(Partners, sites and brands)]
    Context --> Services[Existing fleet, purchasing and finance services]
    Services --> DB[(Workspace-owned PostgreSQL records)]
    Services --> Files[(Private document storage)]
    Services --> Outbox[Transactional outbox]
    Outbox --> Workers[Celery workers]
    Workers --> Services
    Workers --> Providers[Configured email and payment providers]
```

## Ownership and data model

| Record | Ownership and constraints |
| --- | --- |
| `PartnerAccount` | Platform-managed UUID, unique slug, lifecycle, and commercial account. Seed one internal partner for direct KriyoConnect customers. |
| `Tenant` / `Branch` | Existing company and location records. Add `Tenant.partner_id`, with one active owner per workspace. Keep workspace keys, IDs, memberships, subscriptions, and branch constraints. |
| `PartnerMembership` | Separate grant keyed by partner and Django user. Partner roles never create company memberships. |
| `PortalSite` / `PortalDomain` | Site belongs to a partner and optionally pins one workspace. A normalized hostname is globally unique. Several domains may map to one site, with one canonical active hostname. Constrain pinned workspace ownership to the same partner. |
| `BrandProfile` / `BrandRevision` | Partner default and optional site/workspace overrides. Immutable published revisions carry validated theme tokens and asset references. Store a versioned reference on outbound jobs and documents that need stable presentation. |
| `Vendor` / `SupplierContactGrant` | Reuse the workspace-owned vendor directory. Add a separate portal grant keyed by user and vendor with tenant and permitted branch scope. Keep `VendorPortalInvite` for revocable invite credentials and use it as the compatibility starting point. |
| Existing domain records | Preserve `tenant_id` and branch ownership for invoices, POs, goods receipts, trips, settlements, and evidence. Use composite foreign keys on sensitive relationships to enforce that related tenant, branch, vendor, and document IDs agree. Keep partner reporting in dedicated projections. |

Example: `portal.northstar.example` lists Northstar's workspaces for an authorized member. `pay.redwood.example` may pin Redwood Logistics, one of those workspaces. A supplier invited by Redwood sees only its Redwood relationship. If the same supplier works with another company, an independent grant admits it to that company's portal.

## Request routing and access

1. **Resolve the site.** Ingress accepts registered hosts, strips forwarded host headers supplied by clients, and forwards the verified host. Django resolves the host to an active site, partner, optional pinned workspace, and published brand. Set aside exact allowlisted platform, identity, and integration hosts. Reject unknown or inactive hosts before rendering a theme or serving business routes.
2. **Resolve the principal.** Preserve Django credentials, MFA, password recovery, and staff login. Tenant browser cookies stay host-only. Centralize Google OAuth and passkeys at a registered identity origin. For branded browser sign-in, return a short-lived, single-use code bound to the destination origin, site, initiating browser state, and audience. Redeem it server-side and issue the local session. Check workspace MFA when issuing or elevating company sessions. Keep the existing JSON JWT flow for native clients with workspace validation at the API.
3. **Resolve the workspace.** A pinned site supplies the candidate workspace. The partner-wide portal accepts an explicit workspace selection only from the user's active memberships in that partner. Reject a conflicting `X-Workspace` on a pinned site. Scope the branded chooser to that site and require explicit selection when multiple memberships apply. Apply existing branch assignments after workspace authorization. The direct host retains its current compatibility path during rollout.
4. **Authorize the operation.** Pass a typed context containing principal, site, partner, tenant, permitted branch IDs, and optional supplier scope into selectors and transactional services. Fail closed on missing or ambiguous context. Compare each route's object IDs against the resolved scope before reading, mutating, exporting, or generating signed URLs. Use distinct policies for platform, partner, workspace, and supplier routes.

| Actor | Allowed scope |
| --- | --- |
| Platform staff | Manage partners, domains, plans, and lifecycle through the internal console. Any exceptional workspace support grant is time-bound, tied to a support reason, and audited. |
| Partner owner or operator | Manage assigned partner brand, domains, company provisioning, and subscription/usage summaries. Workspace business records require a separate authorized company role. |
| Company owner and staff | Retain existing company and branch-scoped permissions. Workspace owner can manage supplier invitations and eligible company brand overrides. Payment approval continues to follow company roles. |
| Supplier contact | Submit invoices, check the status of its invoices, download allowed documents, and message the buying company under its active vendor grant. Company directories, approval notes, bank evidence, and other suppliers are outside the grant. |

Implement the policy alongside the existing membership and workspace lifecycle checks. Enable PostgreSQL row-level security in phases on sensitive tenant-owned tables. Use a non-owner runtime role without `BYPASSRLS`, a separate migration role, transaction-local scope after authorization, and default-deny policies for missing scope. Set write checks as well as read filters. Verify relation integrity and connection reuse under Celery and web workloads. Run cross-tenant summaries through explicit projections and a restricted control-plane path. [Existing membership policy](../backend/accounts/permissions.py) · [PostgreSQL 18 row security](https://www.postgresql.org/docs/18/ddl-rowsecurity.html)

## White-label experience

Apply one validated theme contract from server rendering through CSS variables and React components. Resolve platform defaults, then partner defaults, then overrides for the active site or workspace. Pre-login pages on a partner-wide host use the partner theme. An authorized workspace can apply its overrides after selection. Required contrast, focus, error, and status semantics come from the design system. [KriyoConnect design system](kriyoconnect-design-system.md)

| Surface | Design |
| --- | --- |
| Login, invite, recovery | Brand name, logo, favicon, support and legal links, and localized copy. Render the published brand before first paint. Keep host-specific callback destinations and verify them against the active registry. |
| Workspace | Apply themed navigation and actions to existing role-based dashboards, fleet, procurement, and finance screens. Show workspace and branch in the shell so users can verify the scope before acting. |
| Supplier portal | Use the buying company's name and approved theme. Prioritize **Submit invoice**, **Invoices**, and **Messages**. Show the company, supplier relationship, and permitted purchase orders during submission. Display received, under review, action required, approved, and paid states through a mapped set of public statuses. |
| Documents | Use the correct issuing company's identity on issued documents. Capture legal details, template and brand revision at issuance. Existing documents retain the original stored representation. |
| Messages and links | Resolve approved sender, reply-to, template, and canonical site URL at enqueue time. Use a verified sender domain or an approved platform sender profile. Use stored destinations and redact credentials from logs. |
| Mobile | Use runtime branding after workspace selection. Native package names, launcher icons, and store listings require a separate branded distribution release. Partition offline data by workspace and clear the active workspace on switch or logout. |

Give partners a brand editor with **Identity**, **Domains**, **Communications**, and **Publish history**. Support draft and mobile/desktop preview, semantic light/dark tokens, contrast validation, and rollback to a known revision. Serve uploaded logo and favicon assets from a dedicated origin after validation. Use tokens and controlled asset types to keep the application and its accessibility behavior consistent across brands. Keep the public theme response limited to published display data. Include site, brand revision, and locale in public cache keys. Serve authenticated workspace data with private cache policies.

### Domain activation

Create a pending host record with a DNS ownership challenge. Check ownership, DNS routing, certificate issuance, and an HTTPS probe before making the domain active. Start with managed partner subdomains on a platform-owned wildcard certificate. For custom domains on the proposed AWS topology, use ACM DNS validation and ALB certificates for the pilot, and check capacity against the expected active domain count before expanding. Preview themes on the managed hostname while verification is pending. Monitor certificate renewal and DNS drift. On removal, reject traffic and invalidate host mappings, caches, outstanding handoffs, and sessions scoped to that site. Require fresh ownership proof before reassignment. [ACM DNS validation](https://docs.aws.amazon.com/acm/latest/userguide/dns-validation.html) · [ALB HTTPS certificates](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/https-listener-certificates.html)

## Supplier and payment workflows

**Onboarding.** Platform staff create the partner, add its first operator, publish the default brand, and activate its managed hostname. A partner provisions a company through the existing onboarding service with explicit partner ownership. The company owner accepts the invitation on the company's assigned site. A company user sends a purpose-bound supplier invite that references the company, vendor and applicable branch. New invites are single-use and expire. Redeem them against the resolved site into a revocable supplier session and verify an intended recipient when issuing a persistent contact grant.

**Invoice to payment.** The supplier submits an invoice referencing its vendor relationship and an eligible PO where applicable. Reuse existing document intake, duplicate checks, extraction and matching. Derive tenant, vendor, and permitted branch server-side. Company users review evidence and approve through the existing workflow. After a verified settlement, update the supplier status and enqueue the branded notice. Use the outbox to avoid publishing a status before the business transaction commits. [Supplier portal models](../backend/phase3/models.py) · [Existing supplier directory](../backend/vendors/models.py) · [Job and event contracts](job-and-event-contracts.md)

Keep platform or partner subscription billing, supplier accounts payable, and transport customer collections in their respective ledgers and permissions. For the pilot, each company continues its configured payment workflow and reconciliation. Bind connectors to their owning workspace and purpose, with workspace-scoped secret references. Resolve every incoming provider event through a registered connection on a fixed integration host, verify its signature and account, and deduplicate within that connection before applying it. Match the stored payment intent, currency, and amount before updating financial state. Persist outbound idempotency keys and reconcile uncertain provider outcomes before retrying a money movement.

## Workers, documents and operations

- Put tenant and branch scope, purpose, and correlation ID in durable job records. On execution reload the owning workspace and integration, validate lifecycle and scope, and enforce idempotency. Handle delayed retries after suspension or a domain change according to job purpose. Financial callbacks still need reconciliation during suspension, with customer-visible access governed by workspace policy.
- Scope Redis keys, exports, search, analytics, file metadata, and WebSocket groups by workspace and relevant permissions. Use private object keys such as `tenants/<tenant_id>/documents/<document_id>/<version>` and enforce access at every download. Preserve existing storage references when migrating historical files.
- Audit partner onboarding, brand publish, domain verification, role changes, supplier grant changes, and payment commands. Record actor and target scope, outcome, timestamp, and correlation ID. Track ingress failures, domain TLS health, queue age, failed delivery, and reconciliation exceptions. Rate-limit document intake and bulk jobs per workspace and partner.
- Keep a workspace recovery runbook. Restore shared PostgreSQL and matching object versions into an isolated environment and rehearse a scoped export or repair before advertising tenant-level recovery. A partner suspension should revoke delegated administration and branded entry points while preserving database ownership and financial history. Any workspace transfer requires a separately authorized workflow that rotates site access, invite credentials, and reporting ownership.

## Delivery and release gates

| Phase | Deliverable | Release gate |
| --- | --- | --- |
| 1. Workspace ownership | Add partner, memberships and site registry. Backfill existing workspaces to the internal partner in batches, verify counts and enforce ownership. Introduce host context in shadow mode on the direct host and enforce it for pilot sites. | Direct customers keep their sign-in and workspace switching. Partner membership alone cannot access company records. Unknown or conflicting scope is denied. |
| 2. Branded company pilot | Publish partner themes on managed subdomains. Ship brand editor, auth handoff, company onboarding, and scoped partner console. Apply database policy to pilot-sensitive records after verifying web, admin, and worker paths. | Two partners and multiple companies pass negative access checks. No brand bleed on first render or cache reuse. Password, MFA, passkeys, and recovery land only on permitted destinations. |
| 3. Supplier pilot and custom domains | Add scoped supplier contact grants, branded portal and notices, verified custom domains, and immutable snapshots for new issued documents. | Two suppliers in the same company and a supplier shared across two companies pass isolation checks. The submit-to-settlement journey reconciles after replay. DNS activation/removal and TLS renewal are rehearsed. |
| 4. Operating at scale | Add partner usage projections and operational tooling. Validate storage, database, queue, and ingress capacity using observed pilot traffic. | Restore drill, incident routing, branded site offboarding, and failure recovery pass. Commercial terms and partner support responsibilities are agreed before broader onboarding. |

Test the authorization matrix across API object reads and writes, lists, exports, file downloads, lookup/search, webhooks, Celery, WebSockets, and native cache. In staging, include host/header conflicts, expired and revoked invites, stale sessions, domain removal, queued notification delivery after rebrand, duplicate invoice submission, and concurrent payment callbacks. Use feature entitlements to disable partner provisioning and branded site activation independently. Rehearse rollback with the direct hostname available, compatible migrations, and financial events retained for reconciliation.

The pilot needs decisions on partner provisioning authority, workspace-level branding overrides, customer support ownership, and whether partner or company is billed for the SaaS subscription. The tenant ownership model supports these choices without changing invoice, trip, or payment ownership.
