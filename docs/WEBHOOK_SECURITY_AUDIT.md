# Webhook Security Audit

## Overview

This document audits all webhook endpoints in KriyoConnect for proper signature verification and security controls.

---

## ✅ Verified Webhook Endpoints (HMAC Signature Verification)

| Endpoint                                           | Provider       | Signature Header                          | Secret                              | Status                      |
| -------------------------------------------------- | -------------- | ----------------------------------------- | ----------------------------------- | --------------------------- |
| `/api/v1/billing/razorpay/webhook`                 | Razorpay       | `X-Razorpay-Signature`                    | `RAZORPAY_WEBHOOK_SECRET`           | ✅ Verified                 |
| `/api/v1/communications/whatsapp/webhook`          | WhatsApp/Meta  | `X-Hub-Signature-256`                     | `WHATSAPP_APP_SECRET`               | ✅ Verified                 |
| `/api/v1/fleet/gps-provider/events`                | Generic GPS    | `X-Fleet-Signature` + `X-Fleet-Timestamp` | `FLEET_GPS_WEBHOOK_SECRET`          | ✅ Verified                 |
| `/api/v1/fleet/gps-provider/traccar/positions`     | Traccar        | `X-Traccar-Secret`                        | `FLEET_TRACCAR_FORWARD_SECRET`      | ✅ Verified (simple secret) |
| `/api/v1/fleet/customer-notifications/webhook`     | WhatsApp/Meta  | `X-Hub-Signature-256`                     | `WHATSAPP_APP_SECRET`               | ✅ Verified                 |
| `/api/v1/invoices/email-ingestion/<workspace_key>` | Email Provider | `X-Invoice-Intake-Token`                  | `invoice_intake_token` (per-tenant) | ✅ Token-based              |
| `/api/v1/payments/upi/webhook`                     | Razorpay UPI   | Custom (via adapter)                      | `RAZORPAY_KEY_SECRET`               | ✅ Verified                 |

---

## ⚠️ Endpoints Needing Attention

| Endpoint                          | Provider | Current Auth                | Recommendation                                  |
| --------------------------------- | -------- | --------------------------- | ----------------------------------------------- |
| `/api/v1/fleet/traccar/positions` | Traccar  | Simple secret comparison    | Upgrade to HMAC-SHA256 with timestamp           |
| FASTag (ICICI/IDFC/PayTM)         | Various  | Pull-based (scheduled sync) | Add webhook endpoints if providers support push |
| Fuel Cards (HPCL/IOCL/BPCL)       | Various  | Pull-based (scheduled sync) | Add webhook endpoints if providers support push |
| Banking (ICICI/Axis/HDFC)         | Various  | Pull-based (scheduled sync) | Add webhook endpoints if providers support push |

---

## 🔒 Webhook Security Best Practices Implemented

### 1. HMAC-SHA256 Verification

All push-based webhooks use HMAC-SHA256 with constant-time comparison:

```python
expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
hmac.compare_digest(expected, signature)
```

### 2. Replay Attack Prevention

- **GPS Provider**: Timestamp validation (`X-Fleet-Timestamp` within 5 minutes)
- **WhatsApp**: No timestamp, but signature covers full body
- **Razorpay**: Signature covers full body; event ID deduplication in DB

### 3. Idempotency

- **Razorpay**: `RazorpayWebhookEvent` model tracks processed events by `event_id`
- **GPS**: Canonical event ID via UUID5 (`fleet-gps:{tenant}:{provider}:{device_id}:{external_event_id}`)
- **Email Ingestion**: `EmailIngestionLog` with `message_id` + provider

### 4. Payload Size Limits

- **GPS**: 16 KB max
- **WhatsApp**: 1 MB max (framework default)
- **Email Ingestion**: 100 MB total, 25 MB per attachment

### 5. Rate Limiting

| Endpoint         | Scope                     | Rate            |
| ---------------- | ------------------------- | --------------- |
| Razorpay webhook | Implicit (via task queue) | N/A             |
| WhatsApp webhook | Not explicitly throttled  | Consider adding |
| GPS Provider     | Not explicitly throttled  | Consider adding |
| Email Ingestion  | Not explicitly throttled  | Consider adding |

---

## 📋 Missing Rate Limiting for Webhooks

**Recommended Action**: Add scoped throttling to all webhook endpoints:

```python
# In settings.py - add to DEFAULT_THROTTLE_RATES
"razorpay_webhook": "1000/hour",
"whatsapp_webhook": "1000/hour",
"gps_webhook": "5000/hour",
"email_ingestion_webhook": "500/hour",
```

---

## 🔍 Verification Checklist for New Webhooks

When adding a new webhook endpoint:

- [ ] Use `AllowAny` + `authentication_classes = []`
- [ ] Verify HMAC signature in `post()` method
- [ ] Use `hmac.compare_digest()` for constant-time comparison
- [ ] Validate timestamp (if provider supports) to prevent replay
- [ ] Enforce payload size limits
- [ ] Implement idempotency via event ID tracking
- [ ] Log verification failures (without sensitive data)
- [ ] Add rate limiting scope
- [ ] Write tests for valid/invalid signatures
- [ ] Document required headers in API spec

---

## 📝 Webhook Secret Management

| Secret                         | Rotation              | Storage              |
| ------------------------------ | --------------------- | -------------------- |
| `RAZORPAY_WEBHOOK_SECRET`      | Semi-annually         | AWS Secrets Manager  |
| `WHATSAPP_APP_SECRET`          | Per Meta policy       | AWS Secrets Manager  |
| `FLEET_GPS_WEBHOOK_SECRET`     | Quarterly             | AWS Secrets Manager  |
| `FLEET_TRACCAR_FORWARD_SECRET` | Quarterly             | AWS Secrets Manager  |
| `invoice_intake_token`         | Per-tenant, rotatable | Database (encrypted) |

---

## 🚨 Emergency Rotation Procedure

If a webhook secret is compromised:

1. **Immediately** generate new secret via `rotate_secrets --secret-type webhook`
2. **Update** secret in AWS Secrets Manager
3. **Deploy** updated secret to all environments
4. **Rotate** credential in provider dashboard (Razorpay, Meta, etc.)
5. **Monitor** webhook failures for 1 hour
6. **Document** incident in security log

---

_Last Updated: 2026-12-04_
_Next Review: 2027-03-04 (Quarterly)_
