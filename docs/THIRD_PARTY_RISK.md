# Third-Party Risk Assessment

## Overview

This document assesses the security and compliance posture of all third-party services integrated with KriyoConnect. It covers data shared, provider certifications, contractual protections, and incident notification SLAs.

---

## Risk Classification

| Risk Level   | Criteria                                                           |
| ------------ | ------------------------------------------------------------------ |
| **Critical** | Processes sensitive financial/PII data; no alternative provider    |
| **High**     | Processes sensitive data; alternatives exist but migration complex |
| **Medium**   | Processes operational data; standard integrations                  |
| **Low**      | Processes non-sensitive metadata; easily replaceable               |

---

## Provider Inventory

### 1. Razorpay (Payments & Payouts)

| Aspect                        | Details                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Risk Level**                | Critical                                                                                                            |
| **Data Shared**               | Customer PII (name, email, phone), payment instrument tokens, transaction amounts, bank account details for payouts |
| **Certifications**            | PCI DSS Level 1, SOC 2 Type II, ISO 27001                                                                           |
| **Data Residency**            | India (RBI compliant)                                                                                               |
| **Contractual Protections**   | DPA signed, data processing addendum, right to audit                                                                |
| **Incident Notification SLA** | 24 hours for security incidents, 72 hours for data breaches                                                         |
| **Dependencies**              | RazorpayX for payouts, Razorpay webhooks for payment status                                                         |
| **Exit Strategy**             | Medium complexity - migration to alternative payment gateway (Cashfree, PayU) requires re-integration               |
| **Monitoring**                | Webhook signature verification, payment reconciliation jobs                                                         |

### 2. WhatsApp / Meta (Communications)

| Aspect                        | Details                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------- |
| **Risk Level**                | High                                                                                        |
| **Data Shared**               | Customer phone numbers, message content (delivery status, templates), business profile info |
| **Certifications**            | SOC 2 Type II, ISO 27001, ISO 27018                                                         |
| **Data Residency**            | Global (Meta data centers)                                                                  |
| **Contractual Protections**   | Meta Business Terms, WhatsApp Business API Terms, DPA                                       |
| **Incident Notification SLA** | Best effort (Meta does not guarantee specific SLAs for API customers)                       |
| **Dependencies**              | WhatsApp Business API for customer notifications, driver/vendor/customer bots               |
| **Exit Strategy**             | High complexity - requires migrating to alternative channels (SMS, email, push)             |
| **Monitoring**                | Webhook signature verification (X-Hub-Signature-256), delivery status tracking              |

### 3. Google (OAuth & Gmail)

| Aspect                        | Details                                                                                   |
| ----------------------------- | ----------------------------------------------------------------------------------------- |
| **Risk Level**                | High                                                                                      |
| **Data Shared**               | User email, profile info (OAuth), Gmail message content (invoice ingestion), OAuth tokens |
| **Certifications**            | SOC 2 Type II, ISO 27001, ISO 27017, ISO 27018, FedRAMP High                              |
| **Data Residency**            | Configurable (can restrict to specific regions)                                           |
| **Contractual Protections**   | Google Cloud DPA, GDPR terms, SCCs                                                        |
| **Incident Notification SLA** | 24 hours for Google Cloud, best effort for consumer APIs                                  |
| **Dependencies**              | Google Sign-In for auth, Gmail API for invoice intake                                     |
| **Exit Strategy**             | Medium complexity - alternative OAuth providers (Microsoft, Okta)                         |
| **Monitoring**                | OAuth state validation, token refresh monitoring, ingestion log auditing                  |

### 4. NIC / GSP (E-Way Bill & E-Invoice)

| Aspect                        | Details                                                                                   |
| ----------------------------- | ----------------------------------------------------------------------------------------- |
| **Risk Level**                | High                                                                                      |
| **Data Shared**               | GSTIN, invoice details (line items, values, HSN codes), transporter info, vehicle details |
| **Certifications**            | Government of India empanelled, STQC audited                                              |
| **Data Residency**            | India only (government mandate)                                                           |
| **Contractual Protections**   | GSP agreement, NIC terms of service, indemnification clauses                              |
| **Incident Notification SLA** | Not formally defined (government system)                                                  |
| **Dependencies**              | E-way bill generation, IRN generation, GSTR-2B fetch                                      |
| **Exit Strategy**             | Low complexity - can switch GSP providers (Kaveri, Masters India, etc.)                   |
| **Monitoring**                | Compliance job status tracking, expiry alerts                                             |

### 5. VAHAN / SARATHI (Vehicle & Driver Verification)

| Aspect                        | Details                                                                      |
| ----------------------------- | ---------------------------------------------------------------------------- |
| **Risk Level**                | Medium                                                                       |
| **Data Shared**               | Vehicle registration numbers, chassis/engine numbers, driver license numbers |
| **Certifications**            | Government of India (MoRTH)                                                  |
| **Data Residency**            | India only                                                                   |
| **Contractual Protections**   | MoU with state RTOs, NIC hosting                                             |
| **Incident Notification SLA** | Not formally defined                                                         |
| **Dependencies**              | Vehicle document verification, driver license verification                   |
| **Exit Strategy**             | Low complexity - alternative verification methods (manual, DigiLocker)       |
| **Monitoring**                | Daily verification job status                                                |

### 6. Banking Partners (ICICI, Axis, HDFC, IDFC, PayTM)

| Aspect                        | Details                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Risk Level**                | Critical                                                                                               |
| **Data Shared**               | Corporate banking credentials, account numbers, transaction data, FASTag data, fuel card data, UPI VPA |
| **Certifications**            | PCI DSS, RBI compliant, ISO 27001 (varies by bank)                                                     |
| **Data Residency**            | India                                                                                                  |
| **Contractual Protections**   | Corporate banking agreements, NDAs, RBI mandated protections                                           |
| **Incident Notification SLA** | Varies (typically 24-72 hours per RBI guidelines)                                                      |
| **Dependencies**              | CIB for payouts, UPI virtual accounts, FASTag sync, fuel card sync                                     |
| **Exit Strategy**             | Medium complexity - multi-bank architecture allows failover                                            |
| **Monitoring**                | Banking job status, reconciliation dashboards, webhook verification                                    |

### 7. Fuel Card Providers (HPCL, IOCL, BPCL)

| Aspect                        | Details                                                           |
| ----------------------------- | ----------------------------------------------------------------- |
| **Risk Level**                | Medium                                                            |
| **Data Shared**               | Vehicle numbers, transaction amounts, fuel quantities, driver IDs |
| **Certifications**            | PCI DSS (varies), RBI compliant for co-branded cards              |
| **Data Residency**            | India                                                             |
| **Contractual Protections**   | Fleet card agreements, data sharing clauses                       |
| **Incident Notification SLA** | Not formally defined                                              |
| **Dependencies**              | Fuel transaction sync, anomaly detection                          |
| **Exit Strategy**             | Low complexity - can disable per provider                         |
| **Monitoring**                | Daily sync job status, anomaly alerts                             |

### 8. AWS (Infrastructure)

| Aspect                        | Details                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| **Risk Level**                | Critical (infrastructure)                                                                  |
| **Data Shared**               | All application data, logs, backups, secrets                                               |
| **Certifications**            | SOC 1/2/3, ISO 27001, ISO 27017, ISO 27018, PCI DSS Level 1, FedRAMP High, IRAP, many more |
| **Data Residency**            | ap-south-1 (Mumbai) - configurable                                                         |
| **Contractual Protections**   | AWS DPA, GDPR DPA, SCCs, NDA                                                               |
| **Incident Notification SLA** | Per AWS Support plan (Business: <1 hour for critical)                                      |
| **Dependencies**              | EC2, RDS, S3, ElastiCache, Secrets Manager, CloudWatch, SES, ALB                           |
| **Exit Strategy**             | High complexity - cloud-native architecture                                                |
| **Monitoring**                | CloudTrail, GuardDuty, Security Hub, Config                                                |

### 9. Sentry (Error Tracking)

| Aspect                        | Details                                                                                       |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| **Risk Level**                | Medium                                                                                        |
| **Data Shared**               | Error stack traces, user IDs, release versions, environment variables (filtered), breadcrumbs |
| **Certifications**            | SOC 2 Type II, ISO 27001                                                                      |
| **Data Residency**            | US (can request EU)                                                                           |
| **Contractual Protections**   | DPA, SCCs                                                                                     |
| **Incident Notification SLA** | Per support tier                                                                              |
| **Dependencies**              | Error tracking, performance monitoring, release health                                        |
| **Exit Strategy**             | Low complexity - alternative (Datadog, Rollbar, self-hosted)                                  |
| **Monitoring**                | Alert rules, release tracking                                                                 |

### 10. NVIDIA (AI Gateway)

| Aspect                        | Details                                                                                                     |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Risk Level**                | Medium                                                                                                      |
| **Data Shared**               | Invoice images/text (for extraction), route data (for cost optimization), fuel data (for anomaly detection) |
| **Certifications**            | SOC 2 Type II (Databricks), ISO 27001                                                                       |
| **Data Residency**            | Configurable via Neon AI Gateway                                                                            |
| **Contractual Protections**   | Neon DPA, Databricks DPA                                                                                    |
| **Incident Notification SLA** | Per Neon support tier                                                                                       |
| **Dependencies**              | Nemotron models for extraction, route cost, fuel anomaly, copilot                                           |
| **Exit Strategy**             | Medium complexity - alternative models (OpenAI, Anthropic, local)                                           |
| **Monitoring**                | AI gateway request logs, cost tracking                                                                      |

---

## Data Flow Summary

```
┌─────────────┐     ┌──────────────┐     ┌─────────────────┐
│   Customer  │────▶│  KriyoConnect│────▶│  Razorpay       │
│   (PII)     │     │  (Processor) │     │  (PCI DSS L1)   │
└─────────────┘     └──────────────┘     └─────────────────┘
                           │
                           ▼
                    ┌──────────────┐     ┌─────────────────┐
                    │   Neon/AWS   │────▶│  Sentry         │
                    │  (Storage)   │     │  (SOC 2)        │
                    └──────────────┘     └─────────────────┘
                           │
                           ▼
                    ┌──────────────┐     ┌─────────────────┐
                    │  NVIDIA AI   │────▶│  NIC/GSP        │
                    │  (Extraction)│     │  (Govt)         │
                    └──────────────┘     └─────────────────┘
                           │
                           ▼
                    ┌──────────────┐     ┌─────────────────┐
                    │  WhatsApp    │     │  Banks/Fuel     │
                    │  (Meta)      │     │  (RBI)          │
                    └──────────────┘     └─────────────────┘
```

---

## Contractual Requirements Checklist

### For All Critical/High Risk Providers

- [ ] Signed Data Processing Agreement (DPA)
- [ ] Standard Contractual Clauses (SCCs) for cross-border transfers
- [ ] Right to audit / security questionnaire completion
- [ ] Incident notification SLA defined (≤ 72 hours)
- [ ] Data deletion / return on termination clause
- [ ] Sub-processor notification and approval rights
- [ ] Encryption at rest and in transit requirements
- [ ] Access logging and audit trail requirements

### Current Status

| Provider    | DPA | SCCs | Audit Rights | Incident SLA   | Deletion Clause |
| ----------- | --- | ---- | ------------ | -------------- | --------------- |
| Razorpay    | ✅  | ✅   | ✅           | 24h            | ✅              |
| WhatsApp    | ✅  | ✅   | ❌           | Best effort    | ✅              |
| Google      | ✅  | ✅   | ✅           | 24h (Cloud)    | ✅              |
| NIC/GSP     | ✅  | N/A  | ❌           | N/A            | ❌              |
| Banks       | ✅  | N/A  | ✅           | 24-72h         | ✅              |
| AWS         | ✅  | ✅   | ✅           | <1h (Business) | ✅              |
| Sentry      | ✅  | ✅   | ✅           | Per tier       | ✅              |
| NVIDIA/Neon | ✅  | ✅   | ✅           | Per tier       | ✅              |

---

## Mitigation Strategies

### 1. Reduce Blast Radius

- **Principle of Least Privilege**: Each integration uses dedicated credentials with minimal scopes
- **Network Segmentation**: Outbound connections restricted via security groups/firewall
- **Secret Rotation**: Automated quarterly rotation for all provider credentials

### 2. Monitoring & Detection

- **Webhook Signature Verification**: All inbound webhooks verified (HMAC)
- **Anomaly Detection**: Unusual API call patterns, failed auth spikes, data volume anomalies
- **Dependency Health Checks**: Automated health checks for each integration (every 5 min)

### 3. Incident Response

- **Provider-Specific Playbooks**: Documented procedures for each critical provider outage/breach
- **Communication Templates**: Pre-approved customer notifications for provider incidents
- **Rollback Procedures**: Feature flags to disable integrations instantly

### 4. Vendor Management

- **Annual Security Reviews**: Questionnaire + certifications review
- **Continuous Monitoring**: Security news feeds, CVE monitoring for provider infrastructure
- **Contract Renewal Gates**: Security review required before auto-renewal

---

## Compliance Mapping

| Regulation               | Applicable Providers        | Key Requirements                                     |
| ------------------------ | --------------------------- | ---------------------------------------------------- |
| **RBI Master Direction** | Razorpay, Banks, Fuel Cards | Data localization, audit logs, customer consent      |
| **DPDP Act 2023**        | All (process Indian PII)    | Consent, purpose limitation, breach notification 72h |
| **GDPR**                 | Google, AWS, Sentry, NVIDIA | SCCs, DPA, DPIA for high-risk processing             |
| **PCI DSS**              | Razorpay, Banks             | Level 1 certification, tokenization                  |
| **IT Act 2000**          | All                         | Reasonable security practices, CERT-In reporting     |

---

## Action Items

| Priority | Action                                              | Owner        | Target Date |
| -------- | --------------------------------------------------- | ------------ | ----------- |
| P0       | Complete DPA review for WhatsApp (Meta)             | Legal        | 2026-12-31  |
| P0       | Define incident SLA for NIC/GSP                     | Engineering  | 2026-12-31  |
| P1       | Annual security questionnaire for all Critical/High | Security     | 2027-03-31  |
| P1       | Implement provider-specific runbooks                | Security/Eng | 2027-03-31  |
| P2       | Evaluate EU data residency for Sentry/NVIDIA        | Engineering  | 2027-06-30  |
| P2       | Automate vendor risk scoring                        | Security     | 2027-06-30  |

---

_Last Updated: 2026-12-04_
_Next Review: 2027-03-04 (Quarterly)_
_Owner: Security Engineering_
