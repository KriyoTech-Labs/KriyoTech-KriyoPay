# Security Testing Process

## Overview

This document defines the security testing process for KriyoConnect, including automated scans, manual testing, and penetration testing schedules.

---

## 1. Automated Security Scanning (CI/CD)

### 1.1 Static Application Security Testing (SAST)

| Tool      | Target              | Frequency         | Severity Threshold |
| --------- | ------------------- | ----------------- | ------------------ |
| Bandit    | Python/Django       | Every PR + Weekly | MEDIUM+            |
| Semgrep   | Python/Django       | Every PR + Weekly | MEDIUM+            |
| npm audit | Node.js/Frontend    | Every PR + Weekly | HIGH+              |
| pip-audit | Python dependencies | Every PR + Weekly | HIGH+              |
| Trivy     | Docker images       | Every PR + Weekly | HIGH+              |

### 1.2 Dependency Scanning

```bash
# Backend
pip-audit --desc --format=json --output=pip-audit-report.json

# Frontend
npm audit --json > npm-audit-report.json

# Docker
trivy image --severity HIGH,CRITICAL --format sarif kriyopay-backend:latest
trivy image --severity HIGH,CRITICAL --format sarif kriyopay-frontend:latest
```

### 1.3 Secret Detection

- **Tool**: TruffleHog
- **Frequency**: Every push to main/develop
- **Scope**: Full git history

---

## 2. Manual Security Testing

### 2.2 Pre-Release Checklist

Before each release, verify:

- [ ] All high/critical SAST findings resolved or accepted with justification
- [ ] No known vulnerable dependencies (CVE check)
- [ ] Authentication/authorization tests pass
- [ ] Webhook signature verification tests pass
- [ ] Rate limiting tests pass
- [ ] CSP headers present in production responses
- [ ] HSTS preload submitted (if new domain)
- [ ] Security.txt accessible at `/.well-known/security.txt`
- [ ] Expect-CT reports received (check logs)

### 2.3 Authentication Testing

| Test                                   | Expected Result     |
| -------------------------------------- | ------------------- |
| Invalid JWT rejected                   | 401                 |
| Expired refresh token rejected         | 401                 |
| Rotated refresh token blacklisted      | 401                 |
| Password change invalidates sessions   | 401 on old tokens   |
| MFA required for admin staff           | 401 without MFA     |
| MFA required for workspace (if policy) | 401 without MFA     |
| Rate limit on login endpoints          | 429 after threshold |
| Rate limit on password reset           | 429 after threshold |

### 2.4 Authorization Testing

| Test                                         | Expected Result           |
| -------------------------------------------- | ------------------------- |
| Cross-tenant data access blocked             | 403/404                   |
| Cross-branch data access blocked (if scoped) | 403/404                   |
| Role-based access enforced                   | 403 for insufficient role |
| Admin endpoints require AdminStaff           | 403 for non-admin         |
| Object-level permissions enforced            | 403/404                   |

### 2.5 Input Validation Testing

| Test                             | Expected Result                 |
| -------------------------------- | ------------------------------- |
| SQL injection attempts blocked   | No error leakage, query safe    |
| XSS payloads sanitized           | No script execution             |
| Path traversal blocked           | 400/403                         |
| File upload validation           | Only allowed types, size limits |
| JSON/XML payload limits enforced | 413 for oversized               |

---

## 3. Penetration Testing

### 3.1 Schedule

| Type                    | Frequency | Scope                     |
| ----------------------- | --------- | ------------------------- |
| Internal pen test       | Quarterly | Full application          |
| External pen test       | Annually  | Internet-facing endpoints |
| Webhook security review | Quarterly | All webhook endpoints     |
| Dependency review       | Monthly   | All dependencies          |

### 3.2 Pen Test Scope

Must include:

- Authentication flows (login, MFA, password reset, OAuth)
- Authorization (RBAC, tenant isolation, branch scoping)
- Webhook endpoints (signature verification, replay protection)
- File upload/download
- API rate limiting
- CSP/HSTS/security headers
- CORS configuration
- Information disclosure (error messages, headers)
- Business logic flaws (idempotency, race conditions)

### 3.3 Reporting

- Findings tracked in GitHub Security Advisories
- Critical/High: Fix within 7 days
- Medium: Fix within 30 days
- Low: Fix within 90 days
- Retest after fixes applied

---

## 4. Security Monitoring

### 4.1 Log Monitoring

| Log Source       | Alert Conditions                              |
| ---------------- | --------------------------------------------- |
| Application logs | 5xx errors > 10/min, auth failures > 100/hour |
| Webhook logs     | Signature verification failures > 10/hour     |
| Rate limit logs  | 429 responses > 50/hour per IP                |
| Audit logs       | Admin actions outside business hours          |
| CT logs          | Expect-CT violations                          |

### 4.2 Incident Response

1. **Detect**: Alert triggers or manual report
2. **Triage**: Assess severity (Critical/High/Medium/Low)
3. **Contain**: Block IPs, rotate secrets, disable features
4. **Eradicate**: Fix root cause, deploy patch
5. **Recover**: Restore service, verify fix
6. **Postmortem**: Document, update runbooks

---

## 5. Tools & Commands

### 5.1 Local Security Testing

```bash
# Backend SAST
cd backend
bandit -r . -f json -o bandit-report.json
semgrep --config=auto --json=semgrep-report.json .

# Dependency audit
pip-audit --desc --format=json --output=pip-audit-report.json

# Frontend
cd ../Frontend
npm audit --json > npm-audit-report.json

# Docker
trivy image kriyopay-backend:latest --severity HIGH,CRITICAL
trivy image kriyopay-frontend:latest --severity HIGH,CRITICAL

# Secret scan
trufflehog filesystem . --json
```

### 5.2 Production Verification

```bash
# Check security headers
curl -I https://api.kriyopay.com/api/v1/health | grep -i -E "content-security|strict-transport|x-frame|x-content|referrer|permissions|cross-origin|expect-ct"

# Check security.txt
curl https://kriyopay.com/.well-known/security.txt

# Check CSP report endpoint
curl -X POST -H "Content-Type: application/json" -d '{"csp-report":{}}' https://api.kriyopay.com/api/v1/security/ct-report

# Verify webhook signatures work
# (Use provider test tools or manual curl with valid signature)
```

---

## 6. Compliance & Certifications

### 6.1 Target Standards

- **OWASP Top 10** - Addressed via SAST, pen testing, secure coding
- **OWASP ASVS Level 2** - Target for authentication, access control, input validation
- **SOC 2 Type II** - Audit logging, access controls, encryption
- **PCI DSS SAQ A** - For payment processing (Razorpay handles card data)

### 6.2 Evidence Collection

Maintain for auditors:

- Pen test reports (redacted)
- SAST/DAST scan results
- Dependency audit reports
- Secret rotation logs
- Incident response records
- Access control reviews (quarterly)

---

## 7. Secure Coding Guidelines

### 7.1 Mandatory Practices

- Always use `hmac.compare_digest()` for secret comparison
- Use parameterized queries (Django ORM) - never raw SQL with string interpolation
- Validate all inputs with DRF serializers
- Set `SECURE_SSL_REDIRECT = True` in production
- Use `secrets` module for token generation, not `random`
- Encrypt PII at rest with `FIELD_ENCRYPTION_KEY`
- Log security events without sensitive data

### 7.2 Code Review Checklist

- [ ] No hardcoded secrets
- [ ] Proper authentication/authorization
- [ ] Input validation on all endpoints
- [ ] Rate limiting on sensitive endpoints
- [ ] Secure headers via middleware
- [ ] Audit logging for mutations
- [ ] No debug/test code in production

---

_Last Updated: 2026-12-04_
_Next Review: 2027-03-04 (Quarterly)_
_Owner: Security Team_
