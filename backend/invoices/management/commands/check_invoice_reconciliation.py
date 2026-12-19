"""Management command to check invoice reconciliation status across a tenant.

Identifies invoices with reconciliation discrepancies, provides summary statistics,
and outputs results that can be used for prioritized correction.

Usage:
    python manage.py check_invoice_reconciliation [tenant_id]
    python manage.py check_invoice_reconciliation --all
    python manage.py check_invoice_reconciliation --output csv --file /path/to/report.csv
"""

import csv
import sys
from datetime import datetime

from django.core.management.base import BaseCommand
from django.db.models import F, ExpressionWrapper, DecimalField, Count, Q
from django.db.models.functions import Coalesce

from invoices.models import Invoice


class Command(BaseCommand):
    help = 'Check invoice reconciliation status and identify discrepancies'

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
            help='Check all tenants (uses first tenant if not specified)',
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
        parser.add_argument(
            '--export',
            action='store_true',
            help='Export problematic invoices for correction (prints SQL UPDATE statements)',
        )

    def handle(self, *args, **options):
        tenant_id = options['tenant_id']
        use_all = options['all']
        output_format = options['output']
        output_file = options['file']
        limit = options['limit']
        export = options['export']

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
            # Default to first tenant with invoices
            from invoices.models import Invoice
            from tenants.models import Tenant
            tenants = Tenant.objects.filter(
                invoice__isnull=False
            ).distinct()[:1]

        all_results = []

        for tenant in tenants:
            self.stdout.write(self.style.SUCCESS(f'Checking invoices for tenant: {tenant.name} ({tenant.pk})'))

            # Get invoices with calculated totals using ExpressionWrapper
            invoices = Invoice.objects.filter(tenant=tenant).annotate(
                calculated=ExpressionWrapper(
                    F('taxable_total') + F('gst_total') - F('tds_total'),
                    output_field=DecimalField(max_digits=18, decimal_places=2)
                )
            )

            # Apply limit if specified
            if limit:
                invoices = invoices[:limit]

            total_count = invoices.count()

            # Calculate reconciliation status for each invoice
            reconciled_count = 0
            needs_attention_count = 0
            problematic_count = 0
            discrepancy_records = []

            for invoice in invoices:
                difference = invoice.calculated - invoice.invoice_total
                abs_difference = abs(difference)

                # Determine status
                if abs_difference <= 0.02:
                    status = 'reconciled'
                    reconciled_count += 1
                elif invoice.status in {'APPROVED', 'PAYMENT_READY', 'EXPORTED'} and invoice.financial_locked_at:
                    status = 'problematic'
                    problematic_count += 1
                else:
                    status = 'needs_attention'
                    needs_attention_count += 1

                # Build discrepancy record
                record = {
                    'invoice_id': str(invoice.pk),
                    'invoice_number': invoice.invoice_number or 'N/A',
                    'status': invoice.status,
                    'reconciliation_status': status,
                    'calculated_total': str(invoice.calculated),
                    'invoice_total': str(invoice.invoice_total),
                    'difference': str(difference),
                    'difference_abs': str(abs_difference),
                    'difference_percentage': str(round(abs_difference / invoice.invoice_total * 100, 2) if invoice.invoice_total else 0),
                    'payment_status': invoice.payment_status,
                    'vendor': str(invoice.vendor_id) if invoice.vendor_id else None,
                    'branch': str(invoice.branch_id) if invoice.branch_id else None,
                }
                discrepancy_records.append(record)

                # Add to counts based on category
                if status == 'reconciled':
                    reconciled_count += 1
                elif status == 'needs_attention':
                    needs_attention_count += 1
                elif status == 'problematic':
                    problematic_count += 1

            # Calculate summary
            reconciliation_rate = round(reconciled_count / total_count * 100, 1) if total_count > 0 else 0

            tenant_result = {
                'tenant_id': str(tenant.pk),
                'tenant_name': tenant.name,
                'total_invoices': total_count,
                'reconciled': reconciled_count,
                'needs_attention': needs_attention_count,
                'problematic': problematic_count,
                'reconciliation_rate': reconciliation_rate,
                'discrepancy_records': discrepancy_records,
            }
            all_results.append(tenant_result)

            # Output results
            if output_format == 'table':
                self.stdout.write(self.style.SUCCESS(
                    f'\\n=== Tenant: {tenant.name} ==='))
                self.stdout.write(self.style.SUCCESS(
                    f'Total invoices: {total_count}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Reconciled: {reconciled_count}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Needs attention: {needs_attention_count}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Problematic: {problematic_count}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Reconciliation rate: {reconciliation_rate}%'))

                # Output top discrepancies
                if discrepancy_records:
                    self.stdout.write(self.style.SUCCESS(
                        f'\\nTop {min(10, len(discrepancy_records))} discrepancies:'))
                for record in discrepancy_records[:10]:
                    priority = 'HIGH' if float(record['difference_abs']) > 10 else 'MEDIUM' if float(record['difference_abs']) > 1 else 'LOW'
                    self.stdout.write(self.style.WARNING(
                        f'  {record["invoice_number"]}: '
                        f'Calc={record["calculated_total"]}, '
                        f'Invoice={record["invoice_total"]}, '
                        f'Diff={record["difference_abs"]} ({priority})'))

            elif output_format in ['csv', 'json']:
                if not output_file:
                    self.stdout.write(self.style.ERROR(
                        '--file option is required for --output csv/json'))
                    return

                # Prepare output data
                output_data = {
                    'generated_at': datetime.now().isoformat(),
                    'format': output_format,
                }

                for result in all_results:
                    output_data[result['tenant_name']] = {
                        'total_invoices': result['total_invoices'],
                        'reconciled': result['reconciled'],
                        'needs_attention': result['needs_attention'],
                        'problematic': result['problematic'],
                        'reconciliation_rate': result['reconciliation_rate'],
                    }

                    # Add top discrepancies
                    top_discrepancies = result['discrepancy_records'][:10]
                    if top_discrepancies:
                        output_data[result['tenant_name']]['top_discrepancies'] = top_discrepancies

                # Write to file
                with open(output_file, 'w') as f:
                    if output_format == 'csv':
                        writer = csv.DictWriter(f, fieldnames=self._get_csv_fieldnames(output_data))
                        writer.writeheader()
                        # Flatten data for CSV
                        for tenant_name, data in output_data.items():
                            if isinstance(data, dict) and 'top_discrepancies' in data:
                                for disc in data['top_discrepancies']:
                                    row = {
                                        'tenant': tenant_name,
                                        'invoice_id': disc.get('invoice_id', ''),
                                        'invoice_number': disc.get('invoice_number', ''),
                                        'calculated_total': disc.get('calculated_total', ''),
                                        'invoice_total': disc.get('invoice_total', ''),
                                        'difference': disc.get('difference', ''),
                                        'difference_abs': disc.get('difference_abs', ''),
                                        'difference_percentage': disc.get('difference_percentage', ''),
                                        'payment_status': disc.get('payment_status', ''),
                                        'reconciliation_status': disc.get('reconciliation_status', ''),
                                    }
                                    writer.writerow(row)
                    elif output_format == 'json':
                        import json
                        json.dump(output_data, f, indent=2)

                self.stdout.write(self.style.SUCCESS(
                    f'Results exported to {output_file}'))

            # Offer to generate unlock statements if --export flag
            if export:
                self.stdout.write(self.style.SUCCESS(
                    '\\n=== Export Options ==='))
                self.stdout.write(self.style.SUCCESS(
                    'To unlock financially locked invoices, use:'))
                self.stdout.write(self.style.SUCCESS(
                    '  python manage.py unlock_financial_invoices --tenant <tenant_id>'))
                self.stdout.write(self.style.SUCCESS(
                    'Or individually: python manage.py unlock_single_invoice --invoice <invoice_id>'))

        self.stdout.write(self.style.SUCCESS(
            '\\n=== Summary ==='))
        for result in all_results:
            self.stdout.write(self.style.SUCCESS(
                f'Tenant: {result["tenant_name"]} '
                f'({result["total_invoices"]} invoices, '
                f'{result["reconciliation_rate"]}% reconciled)'))

    def _get_csv_fieldnames(self, data):
        """Generate CSV fieldnames from the output data structure."""
        fieldnames = ['tenant', 'invoice_id', 'invoice_number', 'calculated_total',
                      'invoice_total', 'difference', 'difference_abs',
                      'difference_percentage', 'payment_status',
                      'reconciliation_status']
        # Add top discrepancy fields
        if data and 'Reconciliation' in str(type(data)):
            # Handle the complex structure
            pass
        return fieldnames


class CommandError(Exception):
    """Custom command error."""
    pass