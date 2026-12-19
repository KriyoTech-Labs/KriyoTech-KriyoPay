# KriyoConnect API Specification

## Overview

This document describes the REST API for the KriyoConnect platform. All APIs follow REST principles with JSON request/response bodies.

## Base URLs

| Environment | Base URL                               |
| ----------- | -------------------------------------- |
| Production  | `https://api.kriyoconnect.com`         |
| Staging     | `https://api.staging.kriyoconnect.com` |
| Development | `http://localhost:8000`                |

## Authentication

### JWT Bearer Token

All API requests require a valid JWT token in the Authorization header:

```
Authorization: Bearer <access_token>
```

### Tenant Context

Multi-tenant requests require the workspace header:

```
X-Workspace: <workspace_key>
X-Branch: <branch_id>  # Optional, for branch-scoped access
```

### Token Refresh

```
POST /api/v1/auth/refresh
Content-Type: application/json

{
  "refresh_token": "<refresh_token>"
}
```

Response:

```json
{
    "access_token": "new_access_token",
    "refresh_token": "new_refresh_token",
    "token_type": "bearer",
    "expires_in": 1800
}
```

## Error Responses

All errors follow a standard format:

```json
{
    "error": "ERROR_CODE",
    "message": "Human readable message",
    "details": {
        "field_errors": {
            "field_name": ["Error message"]
        }
    },
    "correlation_id": "uuid"
}
```

### Common Error Codes

| Code                   | HTTP Status | Description                |
| ---------------------- | ----------- | -------------------------- |
| VALIDATION_ERROR       | 422         | Request validation failed  |
| NOT_FOUND              | 404         | Resource not found         |
| CONFLICT               | 409         | Resource conflict          |
| AUTHORIZATION_ERROR    | 403         | Insufficient permissions   |
| AUTHENTICATION_ERROR   | 401         | Invalid/expired token      |
| RATE_LIMIT_EXCEEDED    | 429         | Too many requests          |
| INTERNAL_SERVER_ERROR  | 500         | Unexpected error           |
| TENANT_ISOLATION_ERROR | 403         | Cross-tenant access denied |

## Pagination

List endpoints support pagination:

```
GET /api/v1/invoices?page=1&page_size=20
```

Response:

```json
{
  "items": [...],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 150,
    "total_pages": 8,
    "has_next": true,
    "has_previous": false
  }
}
```

### Query Parameters

| Parameter  | Type    | Default | Max | Description             |
| ---------- | ------- | ------- | --- | ----------------------- |
| page       | integer | 1       | -   | Page number (1-indexed) |
| page_size  | integer | 20      | 100 | Items per page          |
| sort_by    | string  | -       | -   | Field to sort by        |
| sort_order | string  | asc     | -   | asc or desc             |

## Filtering

Use query parameters for filtering:

```
GET /api/v1/invoices?status=approved&vendor_id=uuid&date_from=2024-01-01
```

## Sorting

```
GET /api/v1/invoices?sort_by=created_at&sort_order=desc
```

## Rate Limiting

| Tier         | Requests/Minute | Burst |
| ------------ | --------------- | ----- |
| Free         | 60              | 10    |
| Starter      | 300             | 50    |
| Professional | 1000            | 200   |
| Enterprise   | 5000            | 1000  |

Headers:

```
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 999
X-RateLimit-Reset: 60
Retry-After: 60
```

## Versioning

API version in URL path: `/api/v1/`

Breaking changes require new version: `/api/v2/`

## Webhooks

### Configuration

```
POST /api/v1/webhooks
{
  "url": "https://your-app.com/webhook",
  "events": ["invoice.created", "invoice.approved"],
  "secret": "webhook_secret"
}
```

### Delivery

POST to configured URL with:

```json
{
  "event_id": "uuid",
  "event_type": "invoice.created",
  "timestamp": "2024-01-15T10:30:00Z",
  "payload": { ... },
  "signature": "hmac_sha256"
}
```

Verify signature:

```python
import hmac, hashlib
expected = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
hmac.compare_digest(expected, signature)
```

### Retry Policy

- Immediate retry
- 5 minutes
- 30 minutes
- 2 hours
- 24 hours
- Then dead letter queue

## API Endpoints by Service

### Identity Service (`/api/v1/auth`, `/api/v1/users`)

| Method | Endpoint              | Description       |
| ------ | --------------------- | ----------------- |
| POST   | `/auth/login`         | User login        |
| POST   | `/auth/register`      | User registration |
| POST   | `/auth/refresh`       | Refresh token     |
| POST   | `/auth/logout`        | User logout       |
| POST   | `/auth/mfa/setup`     | Setup MFA         |
| POST   | `/auth/mfa/verify`    | Verify MFA        |
| GET    | `/users/me`           | Current user      |
| GET    | `/users`              | List users        |
| GET    | `/users/{id}`         | Get user          |
| PUT    | `/users/{id}`         | Update user       |
| DELETE | `/users/{id}`         | Delete user       |
| GET    | `/roles`              | List roles        |
| POST   | `/roles`              | Create role       |
| POST   | `/invitations`        | Send invitation   |
| POST   | `/invitations/accept` | Accept invitation |

### Tenant Service (`/api/v1/tenants`)

| Method | Endpoint                       | Description          |
| ------ | ------------------------------ | -------------------- |
| POST   | `/tenants`                     | Create tenant        |
| GET    | `/tenants`                     | List tenants         |
| GET    | `/tenants/{id}`                | Get tenant           |
| PUT    | `/tenants/{id}`                | Update tenant        |
| GET    | `/tenants/workspace/{key}`     | Get by workspace key |
| GET    | `/tenants/{id}/branches`       | List branches        |
| POST   | `/tenants/{id}/branches`       | Create branch        |
| GET    | `/tenants/{id}/features`       | Get features         |
| PUT    | `/tenants/{id}/features/{key}` | Toggle feature       |
| GET    | `/tenants/{id}/entitlements`   | Get entitlements     |
| POST   | `/tenants/{id}/subscriptions`  | Create subscription  |

### AP Automation Service (`/api/v1/ap`)

| Method | Endpoint                 | Description           |
| ------ | ------------------------ | --------------------- |
| POST   | `/invoices`              | Create invoice        |
| GET    | `/invoices`              | List invoices         |
| GET    | `/invoices/{id}`         | Get invoice           |
| PUT    | `/invoices/{id}`         | Update invoice        |
| POST   | `/invoices/{id}/submit`  | Submit for approval   |
| POST   | `/invoices/{id}/approve` | Approve invoice       |
| POST   | `/invoices/{id}/reject`  | Reject invoice        |
| POST   | `/invoices/{id}/match`   | Run matching          |
| GET    | `/extractions`           | List extractions      |
| POST   | `/extractions`           | Create extraction     |
| GET    | `/exceptions`            | List exceptions       |
| PUT    | `/exceptions/{id}`       | Update exception      |
| POST   | `/payouts`               | Create payout         |
| GET    | `/payouts`               | List payouts          |
| POST   | `/payouts/{id}/approve`  | Approve payout        |
| POST   | `/reconciliation`        | Bank reconciliation   |
| GET    | `/exports`               | List exports          |
| POST   | `/exports/tally`         | Generate Tally export |

### Fleet Service (`/api/v1/fleet`)

| Method | Endpoint               | Description          |
| ------ | ---------------------- | -------------------- |
| POST   | `/vehicles`            | Create vehicle       |
| GET    | `/vehicles`            | List vehicles        |
| GET    | `/vehicles/{id}`       | Get vehicle          |
| PUT    | `/vehicles/{id}`       | Update vehicle       |
| POST   | `/trips`               | Create trip          |
| GET    | `/trips`               | List trips           |
| GET    | `/trips/{id}`          | Get trip             |
| POST   | `/trips/{id}/start`    | Start trip           |
| POST   | `/trips/{id}/complete` | Complete trip        |
| POST   | `/dispatch/plans`      | Create dispatch plan |
| GET    | `/dispatch/plans`      | List dispatch plans  |
| POST   | `/lrs`                 | Create LR            |
| GET    | `/lrs`                 | List LRs             |
| GET    | `/drivers`             | List drivers         |
| POST   | `/drivers`             | Create driver        |
| GET    | `/drivers/{id}`        | Get driver           |
| POST   | `/drivers/{id}/salary` | Calculate salary     |

### AI/ML Service (`/api/v1/ai`)

| Method | Endpoint            | Description           |
| ------ | ------------------- | --------------------- |
| POST   | `/extraction`       | Extract document      |
| GET    | `/extraction/{id}`  | Get extraction result |
| POST   | `/anomaly/detect`   | Detect anomalies      |
| GET    | `/anomaly`          | List anomalies        |
| POST   | `/copilot/query`    | Copilot query         |
| GET    | `/copilot/history`  | Query history         |
| POST   | `/routing/optimize` | Optimize route        |
| GET    | `/models`           | List models           |

### Compliance Service (`/api/v1/compliance`)

| Method | Endpoint          | Description         |
| ------ | ----------------- | ------------------- |
| POST   | `/ewaybills`      | Generate E-Way Bill |
| GET    | `/ewaybills`      | List E-Way Bills    |
| POST   | `/einvoices`      | Generate E-Invoice  |
| GET    | `/einvoices`      | List E-Invoices     |
| POST   | `/gstr/fetch`     | Fetch GSTR          |
| GET    | `/gstr`           | List GSTR           |
| POST   | `/vahan/verify`   | Verify VAHAN        |
| POST   | `/sarathi/verify` | Verify SARATHI      |

### Communications Service (`/api/v1/communications`)

| Method | Endpoint         | Description        |
| ------ | ---------------- | ------------------ |
| POST   | `/templates`     | Create template    |
| GET    | `/templates`     | List templates     |
| POST   | `/messages`      | Send message       |
| GET    | `/messages`      | List messages      |
| POST   | `/notifications` | Send notification  |
| GET    | `/notifications` | List notifications |
| POST   | `/whatsapp/send` | Send WhatsApp      |
| POST   | `/email/send`    | Send email         |
| POST   | `/sms/send`      | Send SMS           |

## SDKs

### Python

```bash
pip install kriyo-clients
```

```python
from kriyo_clients.identity import IdentityClient
from kriyo_clients.tenant import TenantClient

identity = IdentityClient(base_url="https://api.kriyoconnect.com")
tenant = TenantClient(base_url="https://api.kriyoconnect.com")

# Authenticate
tokens = identity.login("user@example.com", "password")

# Use with tenant context
invoices = tenant.list_invoices(
    tenant_id="workspace_key",
    headers={"Authorization": f"Bearer {tokens.access_token}"}
)
```

### JavaScript/TypeScript

```bash
npm install @kriyo/api-client
```

```typescript
import { IdentityClient, TenantClient } from "@kriyo/api-client";

const identity = new IdentityClient({
    baseUrl: "https://api.kriyoconnect.com",
});
const tenant = new TenantClient({ baseUrl: "https://api.kriyoconnect.com" });

// Authenticate
const tokens = await identity.login("user@example.com", "password");

// Use with tenant context
const invoices = await tenant.listInvoices({
    tenantId: "workspace_key",
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
});
```

## Changelog

| Version | Date       | Changes                     |
| ------- | ---------- | --------------------------- |
| v1.0.0  | 2024-01-15 | Initial release             |
| v1.1.0  | 2024-03-01 | Added AI/ML endpoints       |
| v1.2.0  | 2024-06-01 | Added Marketplace endpoints |
