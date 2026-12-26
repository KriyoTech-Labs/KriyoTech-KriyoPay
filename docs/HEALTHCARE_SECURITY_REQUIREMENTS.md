# KriyoHealth security requirements

Enable pilot access via an explicit tenant entitlement. Authorize backend requests using the shared workspace membership, subscription lifecycle and branch assignment checks. Scope every resource lookup by tenant and selected branch. Restrict organization-wide supplier matching to roles authorized to see its duplicate-check scope. Existing ERP invoice approvals and payment controls remain the financial boundary.

Apply exact branch and department grants to operational datasets before aggregating or exporting. Log department-access changes, report exports and report schedule changes. Personal scheduled snapshots retain one latest result and require current entitlement, role and scope before reading or exporting. Strip spreadsheet formula behavior from text exported to CSV. Use opaque evidence references in files and reviewer records.

Service evidence should use opaque identifiers and allocated financial values. Exclude names, contact details, diagnosis, notes and patient documents from imports. Apply file and row limits, validate allowed columns and decimal values, avoid evaluating formulas, and avoid persisting source workbooks. Treat even opaque identifiers as potentially sensitive where they can be linked to patients.

Production readiness requires TLS for service and database traffic, encryption for database and backup media, secrets in the approved deployment secret store, access-log redaction, a retention policy, backup restore exercises, monitored access and incident logging. Application decision history and the existing audit table provide evidence of actions. Database permission hardening and independent tamper-evident audit retention require deployment review.

## Regulatory assessment

- India deployments must assess DPDP Act and Rules applicability, phased commencement, processing notices, retention, security safeguards and incident obligations with the organization. [MeitY notification and enforcement timeline](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa)
- ABDM-connected deployments must assess the Health Data Management Policy and applicable ecosystem consent, purpose and audit requirements before any sandbox or production exchange. [ABDM ecosystem privacy policy](https://abdm.gov.in/strapicms/uploads/privacypolicy_178041845b.pdf)
- In GDPR scope, assess the Article 6 basis, Article 9 condition, Article 32 safeguards and whether a DPIA applies. [EUR-Lex GDPR text](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/)
- In HIPAA scope, determine whether the organization acts as a covered entity or business associate, establish required agreements and assess deployment safeguards. [HHS covered entities and business associates](https://www.hhs.gov/hipaa/for-professionals/covered-entities/index.html), [HHS Security Rule](https://www.hhs.gov/hipaa/for-professionals/security/laws-regulations/index.html)

