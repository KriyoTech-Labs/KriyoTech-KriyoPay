# KriyoConnect Sandbox Build Plan

Date: 21 December 2026. Status: proposed; no implementation work recorded.

Architecture: [KriyoConnect Sandbox Architecture](kriyoconnect-sandbox-architecture.md).

## 1. Outcome

Deliver a shared, invitation-based KriyoConnect developer sandbox that lets a partner complete a documented integration workflow with synthetic records, scoped sandbox credentials, deterministic provider behavior, and inspectable signed webhooks. Keep the environment isolated from production and make reset, revoke, replay, and cleanup operations auditable.

The existing local development stack remains the contributor environment. This plan builds the shared sandbox product and its operational controls; it does not require replacing local development with another tool.

## 2. Delivery principles

- Start with a narrow workflow and an identified integration consumer.
- Reuse established domain services, tenant isolation, API-key hashing, webhook outbox, and job contracts.
- Simulate provider outcomes explicitly and label them as simulated.
- Make environment boundaries enforceable in configuration and authentication.
- Treat documentation, examples, and operational support as part of the release.
- Mark each feature complete only after evidence exists in the target sandbox deployment.

## 3. Phases and acceptance gates

| Phase | Scope | Acceptance gate |
| --- | --- | --- |
| 0. Contract and ownership | Choose partner/workflow, publish endpoint/event inventory, classify data, name service and support owners, define quotas and retention | Product owner and engineering owner approve the first vertical slice and environment boundary checklist |
| 1. Environment foundation | Create separate sandbox configuration, database, storage, queue, domain/TLS plan, secrets, deployment pipeline, health checks, and environment marker | Sandbox deployment proves no production database, bucket, queue, signing key, or provider secret is configured |
| 2. Credentials and workspace lifecycle | Add invitation/workspace provisioning, hashed scoped keys, expiry/revocation, audit records, quotas, and workspace-scoped reset/reseed | Isolation, scope denial, revocation, reset, repeatable seed, and cleanup scenarios pass against PostgreSQL |
| 3. First API workflow | Expose the selected versioned order-to-delivery slice, stable schemas, validation, pagination, idempotency, and synthetic fixture data | A clean partner workspace can run the documented workflow from creation through delivery status and observe expected state |
| 4. Simulation and webhooks | Add explicit provider simulation scenarios, signed event subscription, bounded delivery/retry, delivery inspection, safe replay, and endpoint protections | Deterministic success/error/timeout cases behave as documented; replay remains idempotent and destination protections reject unsafe targets |
| 5. Developer experience | Publish API reference, quickstart, credential guide, runnable examples, event catalog, error/rate-limit guide, reset/replay guide, and status/support route | A developer not involved in implementation can complete the workflow from a clean account using the docs |
| 6. Pilot and release | Invite one integration partner, review logs/limits and feedback, close security findings, set retention/backup/incident runbooks, record acceptance evidence | Named owners accept the pilot; no unresolved critical isolation issue; operational readiness and rollback are documented |

Phases 1 and 2 may proceed in parallel only where infrastructure and application ownership are clear. Do not publish partner credentials before Phases 1–5 satisfy their gates.

## 4. Workstreams

### Product and API contract

- Identify the first partner and their concrete integration task.
- Inventory existing DRF endpoints, serializers, permissions, event types, and API-key scopes.
- Select the smallest useful vertical slice; document unsupported operations explicitly.
- Define stable errors, pagination, idempotency, state transitions, and version policy.
- Confirm which finance and personally identifiable fields are excluded from generated fixtures.

### Environment and deployment

- Define sandbox settings as a separate deployment profile with an allowlisted environment name.
- Provision separate database, object storage, queue/cache, DNS/TLS, and secret set.
- Add deployment-time checks that fail when sandbox configuration references production resources or live provider credentials.
- Add backups or disposable rebuild procedures according to recovery objectives; document sandbox availability expectations.
- Define rollback and credential rotation procedures.

### Application controls

- Add sandbox workspace provisioning and deterministic versioned fixtures.
- Create scoped sandbox key lifecycle operations using hashed secrets.
- Apply environment, workspace, scope, quota, and rate-limit checks centrally.
- Add safe reset and reseed operations with confirmation, audit, workspace locks, and idempotent retries.
- Ensure sandbox endpoint allowlisting is explicit and production behavior remains unchanged.

### Simulations and events

- Define simulation scenarios in configuration or fixture data; avoid hidden magic values in business payloads.
- Implement stable simulated external references and deterministic idempotency behavior.
- Reuse the durable outbox and existing bounded worker model.
- Add environment-specific signatures, delivery inspection, replay metadata, timeout, body-size, and destination protections.
- Provide a local webhook receiver recipe for local development without opening the shared environment to private-network targets.

### Documentation and support

- Publish a quickstart with base URL, key handling, first request, and complete workflow.
- Provide curl and language examples with synthetic values only.
- Document scopes, schemas, state transitions, errors, rate limits, webhook verification, replay, reset, and simulation behavior.
- Add support ownership, incident escalation, retention, and planned maintenance notes.

## 5. Initial pilot scenarios

The pilot must cover at least:

1. Provision an invited sandbox workspace and issue a scoped key.
2. Create and retrieve synthetic business records through the documented API.
3. Submit the chosen logistics workflow twice with the same idempotency key and verify one logical operation.
4. Advance the workflow through a delivery event and confirm resulting state.
5. Receive and verify a signed webhook, including a deliberate retry and bounded replay.
6. Trigger documented validation, authentication, authorization, throttling, and simulated provider failures.
7. Revoke the key, confirm access denial, reset the workspace, reseed it, and rerun the workflow.
8. Confirm logs and support tools show environment and workspace identifiers without exposing secrets.

## 6. Release blockers

- Any possibility that a sandbox credential authenticates in production, or vice versa.
- Any sandbox route that can write to live payment, government, or provider APIs without an explicitly approved provider-owned sandbox configuration.
- Tenant isolation, unsafe webhook destination, reset-scope, or secret-redaction defects.
- Undocumented published endpoint behavior or a workflow that depends on production data.
- No named owner for partner keys, abuse response, cleanup, or operational incidents.

## 7. Progress tracking

| ID | Deliverable | Status | Evidence / next action |
| --- | --- | --- | --- |
| SBX-01 | First partner and workflow selected | Not started | Name integration consumer and confirm workflow |
| SBX-02 | Environment isolation design approved | Proposed | Confirm account, hostnames, database/storage/queue ownership |
| SBX-03 | Sandbox deployment and configuration guards | In progress | Added `KRIYOCONNECT_ENVIRONMENT`, response identity, environment-specific API-key prefixes, and local Compose isolation with a fixed-route gateway; shared deployment and infrastructure checks remain |
| SBX-04 | Workspace, fixtures, and scoped key lifecycle | In progress | Seeded the local synthetic sandbox workspace/customer; optional one-time scoped API key issuance is available; reset/reseed and key expiry remain |
| SBX-05 | First versioned API slice | In progress | Added key-scoped order list/create/detail/status routes with tenant-checked customer/branch references and bounded lifecycle transitions |
| SBX-06 | Simulations and webhook delivery/replay | Not started | Implement Phase 4 with destination controls |
| SBX-07 | Public/private developer documentation | Not started | Publish after contract stabilizes |
| SBX-08 | Partner pilot acceptance | Not started | Record evidence and owner sign-off |

## 8. Dependencies and assumptions

- Existing Django/DRF tenant boundaries, hashed API keys, webhook outbox, and background-job contracts are the starting points and must be reviewed before extension.
- A shared sandbox needs a named AWS/deployment owner, budget, DNS ownership, and support contact before provisioning.
- Provider integrations remain simulated until an authorized provider sandbox, credentials, callback setup, and reconciliation expectations are separately documented.
- The exact initial API workflow is intentionally open; select it in Phase 0 rather than exposing the full internal API surface by default.

## 9. Related documents

- [KriyoConnect Sandbox Architecture](kriyoconnect-sandbox-architecture.md)
- [Transport platform build plan](transport-platform-build-plan.md)
- [Transport platform architecture](transport-platform-architecture.md)
- [Pilot acceptance runbook](pilot-acceptance-runbook.md)
