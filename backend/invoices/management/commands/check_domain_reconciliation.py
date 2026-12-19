"""Management command to check domain unification reconciliation status.

Identifies invoices with reconciliation discrepancies across all domains
and provides summary statistics and prioritized recommendations.

Usage:
    python manage.py check_domain_reconciliation <tenant_id>
    python manage.py check_domain_reconciliation --all
"""

from django.core.management.base import BaseCommand
from django.db.models import F, ExpressionWrapper, DecimalField, Count, Q
from django.utils import timezone

from invoices.models import Invoice, UnifiedReconciliation


class Command(BaseCommand):
    help = 'Check domain unification reconciliation status across invoices'

    def add_arguments(self, parser):
        parser.add_argument(
            'tenant_id',
            type=str,
            nargs='?',
            help='Tenant UUID to check (required unless --all is used)',
        )
        parser.add_argument(
            '--all',
            action='store_true',
            help='Check all tenants',
        )
        parser.add_argument(
            '--output',
            type=str,
            choices=['table', 'csv', 'json'],
            default='table',
            help='Output format (default: table)',
        )
        parser.add_argument(
            '--file',
            type=str,
            default=None,
            help='Output file path (required for csv/json format)',
        )
        parser.add_argument(
            '--limit',
            type=int,
            default=None,
            help='Maximum number of invoices to check (default: all)',
        )

    def handle(self, *args, **options):
        tenant_id = options['tenant_id']
        use_all = options['all']
        output_format = options['output']
        output_file = options['file']
        limit = options['limit']

        # Determine which tenants to check
        if use_all:
            from tenants.models import Tenant
            tenants = Tenant.objects.all()
            if not tenants.exists():
                self.stdout.write(self.style.ERROR('No tenants found.'))
                return
        elif tenant_id:
            from tenants.models import Tenant
            try:
                tenants = [Tenant.objects.get(pk=tenant_id)]
            except Tenant.DoesNotExist:
                self.stdout.write(self.style.ERROR(f'Tenant with ID {tenant_id} not found.'))
                return
        else:
            from tenants.models import Tenant
            tenants = Tenant.objects.filter(
                unifiedreconciliation__isnull=False
            ).distinct()[:1]

        all_results = []

        for tenant in tenants:
            self.stdout.write(self.style.SUCCESS(
                f'\\nChecking domain unification for tenant: {tenant.name} ({tenant.pk})'))

            # Get invoices with unified reconciliation records
            invoices = Invoice.objects.filter(
                tenant=tenant,
                unifiedreconciliations__isnull=False
            ).distinct()

            # Apply limit if specified
            if limit:
                invoices = invoices[:limit]

            total_count = invoices.count()

            # Calculate reconciliation status for each invoice
            internal_reconciled = 0
            internal_needs_attention = 0
            internal_problematic = 0
            bank_completed = 0
            bank_needs_attention = 0
            gst_verified = 0
            tds_verified = 0

            discrepancy_records = []

            for invoice in invoices:
                # Get the unified reconciliation record
                try:
                    uni_rec = invoice.unifiedreconciliations.latest('created_at')
                except Exception:
                    continue

                # Internal reconciliation
                internal_diff = uni_rec.internal_difference
                if uni_rec.internal_difference and abs(uni_rec.internal_difference) <= 0.02:
                    internal_status = 'reconciled'
                    internal_reconciled += 1
                elif uni_rec.internal_difference and abs(uni_rec.internal_difference) > 0.02:
                    internal_status = 'needs_attention'
                    internal_needs_attention += 1
                elif uni_rec.status == 'problematic':
                    internal_status = 'problematic'
                    internal_problematic += 1
                else:
                    internal_status = 'pending'
                
                # Bank reconciliation
                if uni_rec.bank_match_status == 'completed':
                    bank_completed += 1
                elif uni_rec.bank_match_status == 'needs_attention':
                    bank_needs_attention += 1
                
                # GST verification
                if uni_rec.gst_match_status == 'verified':
                    gst_verified += 1
                
                # TDS verification
                if uni_rec.tds_match_status == 'verified':
                    tds_verified += 1

                # Build discrepancy record
                record = {
                    'invoice_id': str(invoice.pk),
                    'invoice_number': invoice.invoice_number or 'N/A',
                    'internal_reconciliation_status': internal_status,
                    'internal_difference': str(uni_rec.internal_difference) if uni_rec.internal_difference else '0.00',
                    'bank_match_status': uni_rec.bank_match_status or 'unknown',
                    'gst_match_status': uni_rec.gst_match_status or 'unknown',
                    'tds_match_status': uni_rec.tds_match_status or 'unknown',
                    'overall_status': uni_rec.status,
                }
                discrepancy_records.append(record)

            # Calculate summary
            total_invoiced = invoices.count()
            internal_reconciled_count = internal_reconciled
            internal_needs_attention_count = internal_needs_attention
            internal_problematic_count = internal_problematic
            internal_reconciliation_rate = round(internal_reconciled_count / total_invoiced * 100, 1) if total_invoiced > 0 else 0

            tenant_result = {
                'tenant_id': str(tenant.pk),
                'tenant_name': tenant.name,
                'total_invoices': total_invoiced,
                'internal_reconciliation_rate': internal_reconciliation_rate,
                'internal_reconciled': internal_reconciled_count,
                'internal_needs_attention': internal_needs_attention_count,
                'internal_problematic': internal_problematic_count,
                'bank_completed': bank_completed,
                'bank_needs_attention': bank_needs_attention,
                'gst_verified': gst_verified,
                'tds_verified': tds_verified,
                'discrepancy_records': discrepancy_records,
            }
            all_results.append(tenant_result)

            # Output results
            if output_format == 'table':
                self.stdout.write(self.style.SUCCESS(
                    f'\\n=== Tenant: {tenant.name} ==='))
                self.stdout.write(self.style.SUCCESS(
                    f'Total invoices: {total_invoiced}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Internal reconciliation rate: {internal_reconciliation_rate}%'))
                self.stdout.write(self.style.SUCCESS(
                    f'Internal reconciled: {internal_reconciled_count}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Internal needs attention: {internal_needs_attention_count}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Internal problematic: {internal_problematic_count}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Bank completed: {bank_completed}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Bank needs attention: {bank_needs_attention}'))
                self.stdout.write(self.style.SUCCESS(
                    f'GST verified: {gst_verified}'))
                self.stdout.write(self.style.SUCCESS(
                    f'TDS verified: {tds_verified}'))

                # Output top discrepancies
                if discrepancy_records:
                    self.stdout.write(self.style.SUCCESS(
                        f'\\nTop discrepancies:'))
                for record in discrepancy_records[:10]:
                    self.stdout.write(self.style.WARNING(
                        f'  {record["invoice_number"]}: '
                        f'Internal: {record["internal_reconciliation_status"]}, '
                        f'Internal diff: {record["internal_difference"]}, '
                        f'Bank: {record["bank_match_status"]}, '
                        f'GST: {record["gst_match_status"]}, '
                        f'TDS: {record["tds_match_status"]}'))

            elif output_format in ['csv', 'json']:
                if not output_file:
                    self.stdout.write(self.style.ERROR(
                        '--file option is required for --output csv/json'))
                    return

                # Prepare output data
                output_data = {
                    'generated_at': timezone.now().isoformat(),
                    'format': output_format,
                }

                for result in all_results:
                    output_data[result['tenant_name']] = {
                        'total_invoices': result['total_invoices'],
                        'internal_reconciliation_rate': result['internal_reconciliation_rate'],
                        'internal_reconciled': result['internal_reconciled'],
                        'internal_needs_attention': result['internal_needs_attention'],
                        'internal_problematic': result['internal_problematic'],
                        'bank_completed': result['bank_completed'],
                        'bank_needs_attention': result['bank_needs_attention'],
                        'gst_verified': result['gst_verified'],
                        'tds_verified': result['tds_verified'],
                    }

                # Write to file
                with open(output_file, 'w') as f:
                    if output_format == 'csv':
                        import csv
                        writer = csv.DictWriter(f, fieldnames=self._get_csv_fieldnames(output_data))
                        writer.writeheader()
                        for tenant_name, data in output_data.items():
                            writer.writerow({
                                'tenant': tenant_name,
                                'total_invoices': data['total_invoices'],
                                'internal_reconciliation_rate': data['internal_reconciliation_rate'],
                                'internal_reconciled': data['internal_reconciled'],
                                'internal_needs_attention': data['internal_needs_attention'],
                                'internal_problematic': data['internal_problematic'],
                                'bank_completed': data['bank_completed'],
                                'bank_needs_attention': data['bank_needs_attention'],
                                'gst_verified': data['gst_verified'],
                                'tds_verified': data['tds_verified'],
                            })
                    elif output_format == 'json':
                        import json
                        json.dump(output_data, f, indent=2)

                self.stdout.write(self.style.SUCCESS(
                    f'Results exported to {output_file}'))

        self.stdout.write(self.style.SUCCESS(
            '\\n=== Summary ==='))
        for result in all_results:
            self.stdout.write(self.style.SUCCESS(
                f'Tenant: {result["tenant_name"]} '
                f'({result["total_invoices"]} invoices, '
                f'{result["internal_reconciliation_rate"]}% internally reconciled)'))

    def _get_csv_fieldnames(self, data):
        """Generate CSV fieldnames from the output data structure."""
        fieldnames = ['tenant', 'total_invoices', 'internal_reconciliation_rate',
                      'internal_reconciled', 'internal_needs_attention', 
                      'internal_problematic', 'bank_completed', 'bank_needs_attention',
                      'gst_verified', 'tds_verified']
        return fieldnames


class CommandError(Exception):
    """Custom command error."""
    pass