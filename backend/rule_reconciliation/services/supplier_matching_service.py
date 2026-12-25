"""Rule 1: Supplier and GSTIN matching (deterministic)."""

from vendors.models import VendorAlias

from .normalization import is_valid_gstin, normalize_gstin, normalize_text
from .rule_types import check


def match_supplier(invoice, config=None):
    """Resolve the tenant vendor and validate supplier identity/GSTIN."""
    tenant = invoice.tenant
    gstin = normalize_gstin(invoice.supplier_gstin)
    vendor = invoice.vendor
    evidence = {'supplier_id': str(vendor.pk) if vendor_id(vendor) else '', 'gstin': gstin}
    require_approved = bool(config.get('require_approved_vendor', True)) if config else True

    if gstin and not is_valid_gstin(gstin):
        return (
            check(
                'SUPPLIER_MATCH',
                'FAIL',
                'Valid 15-character GSTIN',
                invoice.supplier_gstin,
                message='Supplier GSTIN format is invalid.',
                exception_code='GSTIN_MISMATCH',
                evidence=evidence,
            ),
            None,
        )

    if vendor is None and gstin:
        vendor = tenant.vendor_set.filter(gstin__iexact=gstin).first()
        if vendor:
            evidence['matched_by'] = 'GSTIN'
    if vendor is None and invoice.supplier_name:
        alias = VendorAlias.objects.filter(
            tenant=tenant,
            normalized_alias=normalize_text(invoice.supplier_name),
            kind=VendorAlias.Kind.NAME,
        ).select_related('vendor').first()
        if alias:
            vendor = alias.vendor
            evidence['matched_by'] = 'ALIAS'
        else:
            vendor = tenant.vendor_set.filter(name__iexact=invoice.supplier_name.strip()).first()
            if vendor:
                evidence['matched_by'] = 'NAME'

    if vendor is None:
        return (
            check(
                'SUPPLIER_MATCH',
                'FAIL',
                'Approved supplier in this workspace',
                invoice.supplier_name or '(missing)',
                message='Supplier could not be identified in this workspace.',
                exception_code='SUPPLIER_MISMATCH',
                evidence=evidence,
            ),
            None,
        )

    evidence['supplier_id'] = str(vendor.pk)
    evidence['vendor_gstin'] = normalize_gstin(vendor.gstin)
    evidence['matched_by'] = evidence.get('matched_by', 'SUPPLIER_ID')

    if vendor.tenant_id != tenant.pk:
        return (
            check(
                'SUPPLIER_MATCH',
                'FAIL',
                'Supplier in current workspace',
                str(vendor.tenant_id),
                message='Linked supplier belongs to another workspace.',
                exception_code='SUPPLIER_MISMATCH',
                evidence=evidence,
            ),
            None,
        )

    if gstin and normalize_gstin(vendor.gstin) and gstin != normalize_gstin(vendor.gstin):
        return (
            check(
                'SUPPLIER_MATCH',
                'FAIL',
                vendor.gstin,
                invoice.supplier_gstin,
                message='Invoice GSTIN does not match the registered supplier GSTIN.',
                exception_code='GSTIN_MISMATCH',
                evidence=evidence,
            ),
            vendor,
        )

    if require_approved and not vendor.approved:
        return (
            check(
                'SUPPLIER_MATCH',
                'FAIL',
                'Approved supplier',
                f'{vendor.name} (unapproved)',
                message='Supplier is not approved for reconciliation.',
                exception_code='VENDOR_NOT_APPROVED',
                evidence=evidence,
            ),
            vendor,
        )

    if invoice.supplier_name and normalize_text(invoice.supplier_name) != normalize_text(vendor.name):
        return (
            check(
                'SUPPLIER_MATCH',
                'WARN',
                vendor.name,
                invoice.supplier_name,
                message='Invoice supplier name differs from the registered supplier name; GSTIN/ID matched.',
                severity='MEDIUM',
                exception_code='SUPPLIER_NAME_MISMATCH',
                evidence=evidence,
            ),
            vendor,
        )

    return (
        check(
            'SUPPLIER_MATCH',
            'PASS',
            vendor.name,
            invoice.supplier_name or vendor.name,
            message=f'Supplier matched by {evidence["matched_by"]}.',
            evidence=evidence,
        ),
        vendor,
    )


def vendor_id(vendor):
    return getattr(vendor, 'pk', None)
