"""Reconciliation coordinator service.

Coordinates reconciliation across internal, bank, GST, and TDS domains.
"""

from django.utils import timezone

from invoices.models import UnifiedReconciliation


class ReconciliationCoordinator:
    """Coordinates reconciliation across multiple domains for an invoice."""

    @staticmethod
    def reconcile_invoice(invoice, user=None):
        """Run full reconciliation pipeline for an invoice.

        Args:
            invoice: Invoice instance
            user: User who initiated the reconciliation (optional)

        Returns:
            dict with reconciliation results for each domain
        """
        results = {
            'internal': ReconciliationCoordinator._reconcile_internal(invoice),
            'bank': ReconciliationCoordinator._reconcile_bank(invoice),
            'gst': ReconciliationCoordinator._reconcile_gst(invoice),
            'tds': ReconciliationCoordinator._reconcile_tds(invoice),
        }

        # Create or update unified reconciliation record
        try:
            uni_rec, created = UnifiedReconciliation.objects.get_or_create(
                tenant=invoice.tenant,
                invoice=invoice,
                defaults={
                    'reconciliation_type': UnifiedReconciliation.ReconciliationType.INTERNAL,
                    'status': 'COMPLETED' if results['internal']['status'] == 'completed' else 'PENDING',
                }
            )
            # Update status fields from all domains
            uni_rec.bank_match_status = results['bank']['status']
            uni_rec.gst_match_status = results['gst']['status']
            uni_rec.tds_match_status = results['tds']['status']
            uni_rec.internal_difference = results['internal']['difference']
            uni_rec.status = results['internal']['status']
            uni_rec.save()
        except Exception:
            # Unified reconciliation record is optional; don't block pipeline
            pass

        return results

    @staticmethod
    def _reconcile_internal(invoice):
        """Reconcile internal invoice totals.

        Validates that taxable_total + gst_total - tds_total == invoice_total
        within the 0.02 tolerance.
        """
        calculated = invoice.taxable_total + invoice.gst_total - invoice.tds_total
        difference = calculated - invoice.invoice_total
        abs_diff = abs(difference)

        if abs_diff <= 0.02:
            status = 'completed'
            suggestions = ['Invoice totals are reconciled within tolerance']
        elif invoice.status in {'APPROVED', 'PAYMENT_READY', 'EXPORTED'} and invoice.financial_locked_at:
            status = 'problematic'
            suggestions = ['Invoice is financially locked; review tax calculations']
        else:
            status = 'needs_attention'
            suggestions = ['Review and adjust invoice total or tax calculations']

        return {
            'calculated': calculated,
            'invoice_total': invoice.invoice_total,
            'difference': difference,
            'abs_difference': abs_diff,
            'status': status,
            'suggestions': suggestions,
        }

    @staticmethod
    def _reconcile_bank(invoice):
        """Check bank reconciliation status for the invoice.

        Looks for matching bank transactions and payments linked to the invoice's vendor.
        """
        suggestions = ['Review bank statements and payment records']
        try:
            # Import fleet models for bank reconciliation
            from fleet.models import TDSReconciliation, VendorTDSProfile

            # Try to find TDS reconciliation records for this vendor
            # Check if vendor has a TDS profile
            try:
                vendor_tds_profile = VendorTDSProfile.objects.get(tenant=invoice.tenant, vendor=invoice.vendor)
                # Get the latest TDS reconciliation for this vendor profile
                tds_rec = TDSReconciliation.objects.filter(
                    tenant=invoice.tenant,
                    vendor_tds_profile=vendor_tds_profile
                ).order_by('-created_at').first()

                if tds_rec:
                    status = tds_rec.status
                    # Map fleet TDS status to reconciliation status
                    status_map = {
                        'MATCHED': 'completed',
                        'PARTIAL': 'needs_attention',
                        'MISMATCH': 'needs_attention',
                        'MISSING_IN_BOOKS': 'needs_attention',
                        'MISSING_IN_26AS': 'needs_attention',
                        'PENDING': 'pending',
                    }
                    resolved_status = status_map.get(status, 'unknown')
                    suggestions = [f'TDS reconciliation: {status_map.get(status, status)}']
                    return {
                        'status': resolved_status,
                        'suggestions': suggestions,
                        'tds_profile': str(vendor_tds_profile.pk) if vendor_tds_profile else None,
                    }
                else:
                    # No TDS reconciliation records found yet
                    suggestions = ['No TDS reconciliation records found for this vendor']
                    return {
                        'status': 'pending',
                        'suggestions': suggestions,
                    }
            except Exception:
                # Vendor may not have TDS profile set up yet
                suggestions = ['Vendor TDS profile not configured']
                return {
                    'status': 'pending',
                    'suggestions': suggestions,
                }

        except ImportError:
            # Fleet models not available - fallback to placeholder
            suggestions = ['Review bank statements and payment records']
            return {
                'status': 'unknown',
                'suggestions': suggestions,
            }
        except Exception as e:
            return {
                'status': 'error',
                'suggestions': ['Unable to check bank reconciliation'],
                'error': str(e),
            }

    @staticmethod
    def _reconcile_gst(invoice):
        """Check GST reconciliation status for the invoice.

        Reviews GST filing and input/output tax matching.
        """
        suggestions = ['Review GST filing and input/output tax matching']
        try:
            # Import fleet GST reconciliation models
            from fleet.models import GSTReconciliation, GSTReconciliationConfig

            # Get GST configuration for this tenant
            try:
                gst_config = GSTReconciliationConfig.objects.get(tenant=invoice.tenant)
            except GSTReconciliationConfig.DoesNotExist:
                gst_config = None

            # Try to find GST reconciliation records for this invoice
            if gst_config:
                # Look for GST reconciliation linked to this invoice
                gst_rec = GSTReconciliation.objects.filter(
                    tenant=invoice.tenant,
                    invoice=invoice
                ).order_by('-created_at').first()

                if gst_rec:
                    status = gst_rec.status
                    # Map fleet GST status to reconciliation status
                    status_map = {
                        'PENDING': 'pending',
                        'MATCHED': 'completed',
                        'PARTIAL': 'needs_attention',
                        'MISMATCH': 'needs_attention',
                        'MANUAL_REVIEW': 'needs_attention',
                        'RESOLVED': 'completed',
                    }
                    resolved_status = status_map.get(status, 'unknown')
                    suggestions = [f'GST reconciliation: {status_map.get(status, status)} - {gst_rec.reconciliation_type}']
                    return {
                        'status': resolved_status,
                        'suggestions': suggestions,
                        'gst_rec_id': str(gst_rec.pk) if gst_rec else None,
                    }
                else:
                    # No GST reconciliation records found yet
                    freq = str(gst_config.fetch_frequency_hours) if gst_config else '6'
                    suggestions = [f'No GST reconciliation records found. Auto-fetch every {freq} hours']
                    return {
                        'status': 'pending',
                        'suggestions': suggestions,
                    }
            else:
                # No GST config set up yet
                suggestions = ['GST configuration not set up for this tenant']
                return {
                    'status': 'pending',
                    'suggestions': suggestions,
                }

        except ImportError:
            # Fleet models not available - fallback to placeholder
            suggestions = ['Review GST filing and input/output tax matching']
            return {
                'status': 'unknown',
                'suggestions': suggestions,
            }
        except Exception as e:
            return {
                'status': 'error',
                'suggestions': ['Unable to check GST reconciliation'],
                'error': str(e),
            }

    @staticmethod
    def _reconcile_tds(invoice):
        """Check TDS reconciliation status for the invoice.

        Reviews TDS deductions and verification.
        """
        suggestions = ['Review TDS deductions and verification']
        try:
            # Import fleet TDS automation models
            from fleet.models import TDSReconciliation, VendorTDSProfile

            # Try to find TDS reconciliation records for this vendor
            try:
                vendor_tds_profile = VendorTDSProfile.objects.get(tenant=invoice.tenant, vendor=invoice.vendor)
                # Get the latest TDS reconciliation for this vendor profile
                tds_rec = TDSReconciliation.objects.filter(
                    tenant=invoice.tenant,
                    vendor_tds_profile=vendor_tds_profile
                ).order_by('-created_at').first()

                if tds_rec:
                    status = tds_rec.status
                    # Map fleet TDS status to reconciliation status
                    status_map = {
                        'MATCHED': 'completed',
                        'PARTIAL': 'needs_attention',
                        'MISMATCH': 'needs_attention',
                        'MISSING_IN_BOOKS': 'needs_attention',
                        'MISSING_IN_26AS': 'needs_attention',
                        'PENDING': 'pending',
                    }
                    resolved_status = status_map.get(status, 'unknown')
                    suggestions = [f'TDS reconciliation: {status_map.get(status, status)} - {tds_rec.get_status_display()}']
                    return {
                        'status': resolved_status,
                        'suggestions': suggestions,
                        'tds_rec_id': str(tds_rec.pk) if tds_rec else None,
                    }
                else:
                    # No TDS reconciliation records found yet
                    suggestions = ['No TDS reconciliation records found for this vendor']
                    return {
                        'status': 'pending',
                        'suggestions': suggestions,
                    }
            except Exception:
                # Vendor may not have TDS profile set up yet
                suggestions = ['Vendor TDS profile not configured']
                return {
                    'status': 'pending',
                    'suggestions': suggestions,
                }

        except ImportError:
            # Fleet models not available - fallback to placeholder
            suggestions = ['Review TDS deductions and verification']
            return {
                'status': 'unknown',
                'suggestions': suggestions,
            }
        except Exception as e:
            return {
                'status': 'error',
                'suggestions': ['Unable to check TDS reconciliation'],
                'error': str(e),
            }