# KriyoHealth integration guide

## Phase 1 file exchange

Export service-line financial metadata from the source system and use the workspace's CSV template. Convert amounts into the organization's reporting currency before export and allocate invoice and collected amounts to each service row. Choose the correct branch and use a stable source ID unique within the source and branch. Use one worksheet for XLSX. Keep identifiers opaque and preserve the original system references for audit and review.

Synthetic fixture [healthcare-services.csv](../backend/healthcare/demo/healthcare-services.csv) contains four fictional financial records. Enable Healthcare for a test tenant, choose a test branch, and upload it through Data Import. Supply separate test accounts to demonstrate maker-checker approval.

The [advanced evidence fixture](../backend/healthcare/demo/healthcare-advanced-evidence.csv) demonstrates one contracted tariff variance, an extra charge on the same performed service, a final insurer shortfall, a refund variance and a receipt mismatch. Export the original charge before additional charges in the same charge group. Use source-system posted billing-line IDs for individual charges. Only mark insurer evidence final once the payer's adjudicated settlement is final. Reported collections and posted refunds are separate allocated source amounts.

## Connector shortlist

Check the exact installed version, applicable licenses, security releases and exposed resources in the pilot environment. Deployment costs depend on existing systems and hosting. Read-only integration into the customer's existing system avoids hosting a second clinical stack.

| System | Compatibility and operational review |
| --- | --- |
| OpenMRS | FHIR2 module targets R4 under MPL terms. Check module release against deployed OpenMRS and profile support. Existing deployments need module configuration and maintenance. [FHIR2 repository](https://github.com/openmrs/openmrs-module-fhir2) |
| OpenEMR | Standard and FHIR APIs are deployment-dependent. Review GPL terms and upstream release notes. Reuse the customer's instance and API authorization. [OpenEMR repository](https://github.com/openemr/openemr) |
| Bahmni | Mixed component licenses. Assess the specific OpenMRS distribution and enabled adapters. A standalone stack carries multi-component hosting costs. [Bahmni licensing](https://www.bahmni.org/license) |
| OpenELIS Global | Evaluate laboratory profiles and resource support for the installed release. Review MPL terms and existing LIS operations. [OpenELIS Global repository](https://github.com/I-TECH-UW/OpenELIS-Global-2) |
| Frappe Health / Marley | Project moved to earthians. Validate Frappe REST DocTypes and permissions on the installed version. Existing Frappe operations determine hosting cost. [Project move notice](https://discuss.frappe.io/t/introducing-new-health-app-marley/128757) |
| Orthanc | Evaluate the DICOMweb plugin and separate component licensing. Image storage and egress affect costs. [Orthanc DICOMweb plugin](https://orthanc.uclouvain.be/book/plugins/dicomweb.html) |
| HAPI FHIR | Evaluate Apache-licensed R4 support and use as a test server or adapter dependency if needed. Hosting a separate FHIR server adds database and JVM operations. [HAPI FHIR repository](https://github.com/hapifhir/hapi-fhir) |
| Medplum | Evaluate Apache-licensed FHIR tooling, supported R4 resources, and self-hosting dependencies. Managed hosting needs separate authorization. [Medplum repository](https://github.com/medplum/medplum) |

The first live adapter should use a pilot customer's existing REST or FHIR R4 interface and read only the operational fields needed. Before activation, pin supported versions and verify network allowlists, credential rotation, resource scopes, mappings, pagination, retry and replay behavior, retention, and alerts. Evaluate HL7 v2, DICOMweb and SFTP only when the source system warrants them.

