# KriyoConnect Sandbox Architecture

Date: 21 December 2026. Status: proposed architecture; implementation not started.

## 1. Purpose

Provide an isolated, disposable environment where KriyoConnect developers and integration partners can exercise documented APIs and webhooks using synthetic logistics and finance data. The sandbox must make integration behavior observable and repeatable without accessing production tenants, credentials, payment rails, government services, or customer records.

This document describes the product-facing developer sandbox. Local development containers remain a separate concern: they help contributors run the application, while the developer sandbox provides stable test identities, API contracts, deterministic fixtures, and simulated integration outcomes.

## 2. Goals and boundaries

### Goals

- Issue sandbox-only credentials with explicit scopes and revocation.
- Provide versioned, documented API contracts and representative synthetic records.
- Support deterministic create, read, update, and lifecycle workflows for selected logistics resources.
- Deliver signed webhook events to partner endpoints and allow bounded replay of recorded deliveries.
- Simulate selected provider outcomes through adapters, including success, validation failure, timeout, and retryable failure.
- Reset sandbox data and rotate credentials without affecting another environment.
- Make environment identity obvious in responses, dashboard screens, logs, and webhook headers.

### Out of scope for the first release

- Production customer data copies or production credential reuse.
- Real money movement, live Razorpay actions, government filings, or live provider writes.
- Open self-service signup until abuse controls, support ownership, and operational limits are defined.
- A second implementation of the core domain. Sandbox requests should use the same validated application services and contracts as normal requests where safe.
- Claims of provider certification based only on simulated responses.

## 3. Environment model

The system has three distinct environment types:

| Environment | Users | Data and credentials | Intended use |
| --- | --- | --- | --- |
| Local development | Repository contributors | Local databases and developer-created fixtures | Build and debug the application |
| Shared sandbox | Internal developers and invited integration partners | Synthetic tenants, sandbox keys, simulated providers | Validate contracts, workflows, and webhook handling |
| Production | Authorized customer users and operators | Customer data and production credentials | Real business operations |

Shared sandbox and production use separate deployment configuration, database, object storage, queues, secrets, API hostnames, and provider credentials. Production credentials must not be accepted by sandbox endpoints, and sandbox keys must not authenticate in production.

Proposed hostnames are `sandbox-api.kriyoconnect.com` and `sandbox.kriyoconnect.com`; final DNS and deployment ownership are operational decisions. Local development may use the existing localhost setup.

## 4. Logical components

```mermaid
flowchart LR
    Dev[Developer or partner app] -->|Localhost or HTTPS| Edge[Fixed-route gateway]
    Edge --> Gateway[Sandbox API]
    Gateway --> Auth[Key validation and environment guard]
    Auth --> App[Shared domain services]
    App --> DB[(Sandbox PostgreSQL)]
    App --> Outbox[Webhook outbox]
    Outbox --> Worker[Bounded delivery worker]
    Worker --> Receiver[Partner webhook endpoint]
    App --> Sim[Provider simulation adapters]
    Sim --> Fixtures[Synthetic scenarios]
    Portal[Sandbox console and docs] --> Auth
    Portal --> DB
```

The diagram shows logical boundaries. The local Compose stack uses a fixed-route Nginx gateway on a host-facing bridge and keeps Django, PostgreSQL, and Redis on an internal network. The gateway can forward requests to the API but has no configurable upstream or provider credentials. Initial deployment may keep domain components in the existing Django application and worker processes; separate services are not required unless measured load or security boundaries justify them.

### API and domain layer

- Use the existing Django/DRF application and tenant-scoped domain services.
- Resolve the sandbox workspace from the validated credential, never from a caller-supplied workspace identifier alone.
- Apply normal authorization, validation, audit, idempotency, and lifecycle rules.
- Maintain an explicit allowlist of sandbox-supported resources and actions. Unsupported routes fail closed.
- Return an environment marker such as `environment: sandbox` in API metadata and expose a consistent response header.

### Credential and access layer

- Store only a hash of sandbox API secrets, following the existing hashed API-key pattern.
- Give keys a non-secret public identifier, owner, scopes, creation time, optional expiry, last-used time, and revocation state.
- Separate key namespaces and signing secrets by environment. No key material is copied between environments.
- Start with staff-issued invitations and keys. Add self-service onboarding only after rate limits, abuse handling, and support processes exist.

### Data layer

- Use a dedicated PostgreSQL database for shared sandbox. Do not point sandbox at production storage or database endpoints.
- Create isolated synthetic workspaces per partner or integration project, with ownership enforced by the same tenant boundary used elsewhere.
- Seed deterministic scenarios using versioned fixture definitions. Fixture setup must be repeatable and must not depend on production exports.
- Provide workspace-scoped reset and reseed operations with explicit confirmation and audit logging. A reset removes sandbox records and webhook history for that workspace only.
- Keep uploads in a sandbox-only object-storage bucket or local emulator. Apply size/type limits and retention cleanup.

### Provider simulation layer

- Use explicit adapters selected by sandbox configuration, never accidental fallback from a failed live call.
- Return deterministic outcomes selected by test scenario or documented request metadata. Support stable remote references and repeatable idempotency behavior.
- Record that responses are simulated in API results and audit history.
- Block live credentials and network destinations by default. Any later provider-owned sandbox connection requires its own named configuration and acceptance gate.

### Webhooks and asynchronous jobs

- Reuse the durable webhook outbox and bounded claim/retry behavior already present in the application.
- Sign sandbox events with sandbox-only secrets and identify the environment in headers and payload metadata.
- Provide delivery inspection and bounded manual replay. Preserve event identity and idempotency keys across replay; include replay metadata so receivers can distinguish retries.
- Restrict destinations to HTTPS by default and protect delivery against localhost, link-local, private-network, and cloud metadata targets. Provide an explicit safe local receiver mechanism for local development rather than weakening shared sandbox controls.
- Enforce per-workspace event, retry, and concurrency limits. Failed deliveries remain inspectable without blocking normal API requests.

## 5. Security and isolation requirements

1. Environment selection is deployment-controlled and cannot be changed by request input.
2. Sandbox and production use different signing keys, database credentials, object-storage credentials, encryption keys, queues, domains, and API keys.
3. Authentication and workspace resolution fail closed. Sandbox keys are invalid in production and production keys are invalid in sandbox.
4. Sandbox workspaces contain synthetic data only. Import paths, support tools, and admin actions must reject production data export/import into sandbox unless a separately reviewed anonymization process is defined.
5. Provider adapters default to simulation. Live outbound network access is denied unless a specific approved sandbox integration is configured.
6. Webhook URLs are validated at creation and again at delivery to reduce SSRF and DNS-rebinding risk. Redirects are disabled or revalidated; request size and timeout are bounded.
7. Sandbox records are retained only for a defined period. Cleanup is workspace-scoped, observable, and safe to retry.
8. Logs redact API secrets, tokens, personal data, and webhook signing material. Audit records capture key lifecycle, reset, replay, and configuration changes.
9. Apply rate limits and quotas by key and workspace; return stable machine-readable limit errors.
10. Keep sandbox access and documentation clearly labeled as non-production in UI and API responses.

## 6. Initial API surface

The first release exposes a narrow transport-order slice: list and create orders, retrieve an order, and advance its simulated order status. The existing tenant-scoped `TransportOrder` model and serializer are reused; sandbox API keys require explicit `transport_orders:read` or `transport_orders:write` scopes. Order numbers act as idempotency references for create retries. The sandbox-only status sequence is `OPEN → ASSIGNED → LOADING → IN_TRANSIT → DELIVERED`, with cancellation allowed before transit and partial delivery supported from transit.

Customer and branch references must resolve inside the key's workspace. New orders start in `OPEN`. Every published action remains sandbox-only and is hidden in live mode. Do not expose every internal endpoint by default.

Each published endpoint must define:

- Version and authentication scopes.
- Request and response schemas, validation errors, and pagination rules.
- Idempotency behavior for writes and retry behavior for requests.
- State transitions and which actions are simulated.
- Data ownership and reset behavior.
- Rate limits and webhook events emitted.

Initial routes:

| Method | Route | Required scope | Behavior |
| --- | --- | --- | --- |
| GET | `/api/v1/external/transport-orders` | `transport_orders:read` | List up to 100 workspace orders; optional `status` filter |
| POST | `/api/v1/external/transport-orders` | `transport_orders:write` | Create an `OPEN` order; repeated matching `order_number` returns the existing order |
| GET | `/api/v1/external/transport-orders/{order_id}` | `transport_orders:read` | Retrieve one workspace order |
| PATCH | `/api/v1/external/transport-orders/{order_id}` | `transport_orders:write` | Advance only `status` through the documented sandbox transitions |

API versioning should follow the existing `/api/v1/` convention initially. Breaking contract changes require a new version or a documented migration window.

## 7. Observability and operations

- Tag logs, metrics, jobs, audit records, and webhook deliveries with environment and sandbox workspace identifiers.
- Track request volume, latency, authentication failures, throttling, simulation outcomes, queue age, delivery success, and reset/cleanup results.
- Provide health/readiness checks that do not disclose secrets or tenant data.
- Alert on cross-environment configuration mistakes, failed cleanup, queue backlog, repeated abusive traffic, and webhook delivery failures.
- Publish a support runbook for workspace creation, key revocation, reset, delivery replay, incident isolation, and retention cleanup.

## 8. Decisions and open questions

| Topic | Proposed direction | Decision needed before implementation |
| --- | --- | --- |
| Hosting | Dedicated shared sandbox deployment and database | AWS account/environment owner and cost limits |
| Access | Staff-issued invitation and scoped keys first | Named operator and partner onboarding process |
| API slice | Logistics order-to-delivery plus one finance read/write flow | Which first integration partner and workflow |
| Provider behavior | Deterministic simulations first | Which provider scenarios are essential |
| Data lifetime | Automatic expiry plus workspace reset | Retention duration and support expectations |
| Public docs | Versioned API reference and runnable examples | Documentation host and publication owner |

## 9. Related documents

- [KriyoConnect Sandbox Build Plan](kriyoconnect-sandbox-plan.md)
- [Transport platform architecture](transport-platform-architecture.md)
- [Transport platform build plan](transport-platform-build-plan.md)
- [Job and event contracts](job-and-event-contracts.md)
- [Pilot acceptance runbook](pilot-acceptance-runbook.md)
