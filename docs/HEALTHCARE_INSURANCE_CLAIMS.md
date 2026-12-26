# KriyoHealth Insurance Claims Intelligence

Phase 2 starts with an opt-in administrative claims and insurer-receivables workflow. Enable both the Healthcare and Insurance Claims Intelligence entitlements for a test workspace.

## Workflow

1. An organization-wide owner creates an insurer and optional third-party administrator. A finance user registers coverage in a branch and department using opaque policy and member references.
2. A finance user records source coverage verification and prepares a claim with its billed total, contractual deduction, claimed amount and source evidence. If preauthorization is required, enter its reference and amount. Existing invoice, service and referral evidence stay in their source system.
3. Validate the claim. Findings cover coverage dates and verification, payer activity, required evidence, preauthorization and contractual net. The same payer, department and source charge cannot open another claim, even under a different policy in the branch.
4. Record an authorized external submission with its real payer reference and date. Record any rejection with its source reference and reason. Correct the claim, validate again and record a new submission on the same claim. Aging uses the first submission date.
5. Record an incoming receipt. Select the existing ERP receipt and insurer receivable asset accounts. Supply a posted ERP journal ID to match an existing receipt, or prepare a balanced draft through the ERP ledger service. A different Owner or Finance user must reconcile the receipt. The journal reference, date, department, accounts and amount must agree. Closed or locked ERP fiscal periods block draft posting.
6. Review partial, settled and short-paid balances and the insurer aging buckets. Final remittances flag mismatched contractual deductions and short payments. Short-paid claims stay in aging and can accept an updated final supplementary remittance. Reversed ERP receipts stop counting toward collections.

The settlement workflow records money already received, uses the existing reconciliation tolerance and rule-result structures, and uses the ERP journal creation and posting services. It does not move funds. Shared source references and ledger links preserve a single audit path.

## API

Routes start at `/api/v1/healthcare/insurance/` and use existing authentication and workspace selection. Branch and department scope apply to policies, claims, settlements, aging and their object lookups. Only the organization-wide owner can create payer master records. Owner and Finance can create or update claims and reconcile accounting receipts. Approver and Auditor can review claim information through the scoped read endpoints.

| Method and path | Operation |
| --- | --- |
| GET, POST `providers` | List payer masters or add an insurer/TPA |
| GET, POST `policies` | Search and register scoped coverage |
| POST `policies/{id}/verify` | Record an opaque coverage verification reference |
| GET, POST `claims` | List and create scoped claims |
| GET, PUT `claims/{id}` | Read a claim and its history or update an editable claim with its current version |
| POST `claims/{id}` | Validate, record external submission or record rejection using the current version |
| GET `claims/{id}/accounts` | List eligible ERP asset accounts for the claim branch |
| POST `claims/{id}/settlements` | Record a receipt and match a posted journal or prepare an ERP draft |
| POST `claims/{id}/settlements/{settlement_id}` | Reconcile as another finance user, or cancel a pending receipt with evidence |
| GET `aging` | Outstanding insurer balances and counts for 0–30, 31–60, 61–90, 91–180 and 181+ days |

## Boundaries for this release

Payer access and submissions remain external manual workflows. Store opaque evidence references rather than patient names, identifiers assigned by governments, clinical notes or files in these forms. Private document upload and payer API transport are follow-on work. Pooled remittances require an ERP journal per claim allocation before reconciliation. Amounts use the tenant's reporting currency. Claim receivable accruals, write-offs and contract rate discovery remain existing accounting or Phase 2 follow-on workflows.

The claims API suite runs with the other Django tests. The Chromium insurance scenario can use fixture responses or a disposable Django environment configured through its `HEALTHCARE_INSURANCE_E2E` seed-file input. The live run should use separate maker and checker identities, a prepared synthetic claim, and two ERP asset accounts.

