# ADR 0011 AWS deployment architecture for KriyoConnect

## Status

Proposed

## Context

KriyoConnect (CollectFlow) runs a Next.js web app, a Django API, Celery background jobs, PostgreSQL, and Redis. The Expo driver app consumes the API and has its own release pipeline. This design assumes a single-region SaaS launch with separate staging and production environments. AWS Mumbai (`ap-south-1`) matches the region in the repository's Terraform and deployment workflow. [AWS region codes](https://docs.aws.amazon.com/global-infrastructure/latest/regions/aws-region-billing-codes.html)

## Decision

Run staging and production in separate AWS accounts. Give each environment its own VPC, database, broker, storage, secrets, and Terraform state. Use two Availability Zones with a public Application Load Balancer (ALB), private application subnets for ECS Fargate, and isolated data subnets for PostgreSQL and Redis. Production starts with two web tasks, two API tasks, two worker tasks, and one Celery Beat task. Size each service using staging load tests.

```mermaid
flowchart LR
    Browser["Web users"] --> Edge["Route 53, ACM, WAF and public ALB"]
    Clients["Driver app and webhook providers"] --> Edge
    subgraph AWS["AWS Mumbai · one stack per environment"]
        Edge -->|Web hostname| Web["Next.js · ECS Fargate"]
        Edge -->|API hostname| API["Django ASGI · ECS Fargate"]
        API --> DB[("RDS PostgreSQL")]
        API --> Queue[("ElastiCache · Celery broker")]
        API --> Cache[("ElastiCache · cache and Channels")]
        Queue --- Worker["Celery workers · ECS Fargate"]
        Beat["Celery Beat · one active task"] --> Queue
        Beat --> DB
        Worker --> DB
        Worker --> S3[("Private S3 · documents and evidence")]
        API --> S3
        Migration["One-off ECS migration task"] --> DB
    end
    Worker --> Providers["Enabled integrations"]
```

| Layer | Design |
| --- | --- |
| Ingress | Use an HTTPS ALB with ACM certificates and WAF. Route the web and API hostnames to separate target groups. Use `app.kriyopay.com` and `api.kriyopay.com` as proposed production hosts, and distinct staging hosts. Verify domain ownership, allowed origins, provider callbacks, and DNS before cutover. Expose only the routes required by each surface, and restrict internal admin routes to authorized staff. |
| Runtime | Deploy Next.js, Django, and Celery workers as independently scalable ECS services. Serve Django with ASGI for fleet WebSockets and mobile realtime. Run one active Beat task per environment with stop-before-start replacement. Schedule outbound webhook delivery and make payment, reconciliation, and other retried jobs safe to replay. |
| Data | Use encrypted RDS PostgreSQL with Multi-AZ failover, automated backups, and point-in-time recovery in production. Use a private Redis-compatible ElastiCache broker with TLS, authentication, failover, and a no-eviction policy. Use a separate ElastiCache deployment for Django cache and Channels so cache load cannot evict queued work. Persist payment and webhook state in PostgreSQL and test recovery of pending work after broker failover. [RDS backup and restore](https://docs.aws.amazon.com/AmazonRDS/latest/gettingstartedguide/managing-backup-restore.html) |
| Documents | Use private, encrypted, versioned S3 storage for invoice documents, proof-of-delivery files, and financial evidence. Use ECS task roles and application authorization for access. Preserve the authorized download API for original settlement reports and bank statements. Package Django static files separately from private uploads. |
| Access and egress | Scope task roles and Secrets Manager access per service and environment. Allow the ALB to reach only the web and API target ports. Restrict database and broker ingress to the services that need them. Use a private S3 endpoint and plan resilient outbound access for enabled third-party integrations. Keep production credentials and encryption keys out of source, images, and build logs. |
| Operations | Collect ECS and ALB logs and metrics in CloudWatch, redact financial and personal data, and route actionable alerts to an owner. Monitor API errors and latency, PostgreSQL connections and storage, Redis memory and failover, Celery queue age, scheduler heartbeat, and failed payment webhooks. Test restore of the database, matching S3 object versions, and the keys needed to decrypt stored data. |

## Repository changes required before launch

| Finding | Required change |
| --- | --- |
| Terraform contains task, IAM, and alarm definitions, but the root references undeclared network and data resources, repeats outputs, and resolves ECS templates under the wrong directory. | Complete the Terraform roots and decide ownership of shared resources, ECS service configuration, and release revisions. Inventory any existing AWS resources before the first apply. Produce a clean staging plan, then review the production plan independently. [Terraform root](../../aws/terraform/main.tf) · [Outputs](../../aws/terraform/outputs.tf) |
| Current ECS API tasks also start a worker and a Beat scheduler. The worker queue list also differs from Compose. | Create independent API, worker, Beat, and migration task definitions. Verify the deployed worker consumes every queue used by enabled features, including the default `celery` queue where applicable. Verify the Beat singleton during rollout and failover. [ECS backend task](../../aws/ecs/task-definitions/backend-production.json) · [Compose](../../docker-compose.yml) |
| Production task templates use environment names that differ from Django's settings loader and supply plain Redis URLs. The frontend template supplies its API URL only at runtime. | Select the correct Django environment explicitly, align secret and host names, and test authenticated TLS for Redis and PostgreSQL. Bake the selected API origin into each environment's frontend build and track the paired frontend image digests for each release. [Django settings loader](../../backend/config/settings/__init__.py) · [Production settings](../../backend/config/settings/production.py) · [Frontend task](../../aws/ecs/task-definitions/frontend-production.json) · [Next.js build variables](https://nextjs.org/docs/app/guides/environment-variables#bundling-environment-variables-for-the-browser) |
| Django's S3 configuration requires static credentials and financial evidence explicitly uses local filesystem storage. | Enable S3 access through ECS task roles and migrate active evidence while preserving tenant scoping. Verify that an upload accepted by one replica can be processed and downloaded through another after a restart. [Storage settings](../../backend/config/settings/base.py) · [Financial evidence storage](../../backend/settlements/storage.py) |
| The backend image starts WSGI. Current health checks also need verification with HTTPS redirects, ALB probe Host headers, and public diagnostic exposure. | Start the ASGI app, test realtime connections under load, and exercise target checks with actual ALB probe headers. Use liveness for the container, readiness for traffic, and detailed diagnostics through an operator-only path. Give concurrent cache probes independent keys. [Backend image](../../backend/Dockerfile) · [ASGI routes](../../backend/config/asgi.py) · [Health checks](../../backend/config/health.py) |
| CD depends on a job absent from its workflow, registers raw ECS templates, and starts migration after rolling out services without checking the migration exit code. The rollback job is eligible on the same manual production trigger. | Repair the CI-to-CD handoff, render complete task definitions, deploy immutable image digests, run and verify migrations first, and put rollback behind a separate explicit trigger. Use short-lived AWS credentials through GitHub Actions OIDC. [Current CD workflow](../../.github/workflows/cd.yml) · [GitHub Actions OIDC for AWS](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws) |

## Release and recovery

1. Build and test the release in CI. Publish immutable image digests. Bind each release to its backend digest and both environment-specific frontend digests.
2. Deploy to staging. Run backward-compatible Django migrations in a private one-off ECS task using the release's backend digest. Proceed only after the task stops successfully. Preserve any historical reseller schema data during database moves. [Retired reseller migration command](../../backend/partners/management/commands/migrate_partners.py)
3. Roll out the API, workers, Beat, and web tasks. Use the ECS deployment circuit breaker for rolling services. Verify login, tenant isolation, upload and retrieval across replicas, async processing, scheduler behavior, and signed sandbox payment webhooks. Exercise driver realtime and any other integrations included in the launch. [ECS deployment circuit breaker](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html)
4. Promote the tested release through a protected production deployment. Serialize deployments per environment, repeat migration and health gates, and verify the running task revisions match the release. Use the previous healthy revision for an application rollback with a compatible schema. Use a separately rehearsed restore and reconciliation procedure for data loss or corruption.

## Consequences

Web traffic and background work scale independently. PostgreSQL and S3 hold the durable business records, and each environment can be deployed and restored independently. This design covers failures within the chosen region. Set regional recovery requirements separately.

Before sizing production, confirm expected tenant count, invoice and file volumes, peak driver and realtime traffic, enabled integrations, monthly budget, and acceptable data loss and downtime. Use those inputs to price the two environments, set scaling limits, agree recovery targets, and verify them in a staging restore drill. Before exposing billing or admin workflows, resolve the applicable feature-readiness gaps documented in the [product README](../../README.md#internal-admin-control-plane).
