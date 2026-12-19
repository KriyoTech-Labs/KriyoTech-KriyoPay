# API Deprecation Policy

## Overview

This document defines the policy for deprecating and sunsetting API versions and endpoints in KriyoConnect.

---

## Versioning Strategy

### Current Version: v1

- **Base Path**: `/api/v1/`
- **Status**: Active
- **Release Date**: 2024-01-15
- **Sunset Date**: TBD (minimum 24 months notice)

### Version Format

- Major versions in URL path: `/api/v1/`, `/api/v2/`
- Minor versions: Header-based (`Accept-Version: v1.1`) or feature flags
- No breaking changes within a major version

---

## Deprecation Lifecycle

### Phase 1: Deprecation Announcement (T-24 months minimum)

- [ ] Publish deprecation notice in:
  - API changelog
  - Developer portal
  - Email to registered API consumers
  - `Deprecation` HTTP header on affected endpoints
- [ ] Document migration path
- [ ] Provide compatibility shim if feasible
- [ ] Set `Sunset` HTTP header with RFC 7234 date

### Phase 2: Deprecation Period (T-24 to T-6 months)

- [ ] Maintain full functionality
- [ ] Log usage of deprecated endpoints (per consumer)
- [ ] Send quarterly reminders to active consumers
- [ ] Provide migration assistance
- [ ] Add `Warning: 299 - "Deprecated"` header to responses

### Phase 3: Sunset Warning (T-6 to T-0 months)

- [ ] Increase log verbosity
- [ ] Send monthly reminders
- [ ] Return `410 Gone` for new consumers (optional)
- [ ] Provide final migration support window

### Phase 4: Sunset (T-0)

- [ ] Remove endpoint/code
- [ ] Return `410 Gone` with migration info
- [ ] Update API documentation
- [ ] Remove from OpenAPI schema

---

## HTTP Headers for Deprecation

### Deprecation Header

```
Deprecation: true
Link: <https://docs.kriyopay.com/migration/v1-to-v2>; rel="deprecation"
```

### Sunset Header

```
Sunset: Sat, 01 Jan 2028 00:00:00 GMT
```

### Warning Header (during deprecation)

```
Warning: 299 - "This endpoint is deprecated. Migrate to /api/v2/... by 2028-01-01."
```

---

## Breaking Changes Requiring Major Version

The following changes require a new major version (`v2`):

| Change                         | Example                                            |
| ------------------------------ | -------------------------------------------------- |
| Remove/rename endpoint         | `DELETE /api/v1/invoices/{id}` → removed           |
| Change request/response schema | `invoice_total` field renamed to `total_amount`    |
| Change authentication method   | JWT → OAuth2 only                                  |
| Change error format            | `{error: "msg"}` → `{code: "ERR", message: "msg"}` |
| Change pagination format       | Page-based → Cursor-based                          |
| Remove query parameter         | `?status=paid` no longer supported                 |
| Change HTTP status codes       | `200` → `201` for create                           |

---

## Non-Breaking Changes (Same Major Version)

The following are allowed within `v1`:

| Change                     | Example                                              |
| -------------------------- | ---------------------------------------------------- |
| Add new endpoint           | `POST /api/v1/invoices/bulk`                         |
| Add optional request field | `POST /api/v1/invoices` accepts new `metadata`       |
| Add response field         | `GET /api/v1/invoices/{id}` returns new `tags` array |
| Add query parameter        | `GET /api/v1/invoices?include=line_items`            |
| Add enum value             | `status` adds `ARCHIVED`                             |
| Improve performance        | Same response, faster                                |
| Fix bug                    | Correct behavior without schema change               |

---

## Communication Channels

| Channel                          | Purpose                |
| -------------------------------- | ---------------------- |
| `changelog.kriyopay.com`         | Official announcements |
| `developers.kriyopay.com`        | Migration guides, docs |
| Email (registered consumers)     | Direct notifications   |
| `Deprecation` / `Sunset` headers | Programmatic detection |
| API response `Warning` header    | Runtime notification   |

---

## Consumer Responsibilities

API consumers MUST:

- Monitor `Deprecation` and `Sunset` headers
- Subscribe to changelog RSS/email
- Test against staging before production migration
- Migrate within announced timeline
- Report migration blockers early

---

## Current Deprecations

| Endpoint       | Deprecated | Sunset | Replacement |
| -------------- | ---------- | ------ | ----------- |
| None currently | -          | -      | -           |

---

## Planned v2 Changes (Roadmap)

| Area           | Planned Change                       |
| -------------- | ------------------------------------ |
| Authentication | OAuth2 + OIDC native support         |
| Invoices       | Cursor pagination, webhook v2        |
| Fleet          | GraphQL endpoint for complex queries |
| Webhooks       | Standardized envelope, retry policy  |
| Errors         | RFC 9457 Problem Details format      |

---

## Exception Process

Emergency deprecation (security/legal):

1. Security team declares emergency
2. 30-day minimum notice (best effort)
3. Immediate `Warning` header
4. Expedited migration support
5. Post-incident review

---

_Policy Version: 1.0_
_Effective: 2026-12-04_
_Review: Annually_
_Owner: Platform Engineering_
