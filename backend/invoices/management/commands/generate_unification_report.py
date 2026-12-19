"""Management command to generate unification reports.

Generates detailed reconciliation reports for a tenant or all tenants,
including domain-specific breakdowns, discrepancy summaries, and export
options for BI and audit purposes.

Usage:
    python manage.py generate_unification_report <tenant_id>
    python manage.py generate_unification_report --all
    python manage.py generate_unification_report <tenant_id> --output csv --file /path/to/report.csv
    python manage.py generate_unification_report --all --output json --file /path/to/report.json
"""

import csv
import json
from datetime import datetime

from django.core.management.base import BaseCommand
from django.db.models import Count, Q
from django.utils import timezone

from invoices.models import Invoice, UnifiedReconciliation


class Command(BaseCommand):
    help = 'Generate unification reconciliation reports'

    def add_arguments(self, parser):
        parser.add_argument(
            'tenant_id',
            type=str,
            nargs='?',
            help='Tenant UUID to generate report for (required unless --all is used)',
        )
        parser.add_argument(
            '--all',
            action='store_true',
            help='Generate reports for all tenants',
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
            help='Maximum number of invoices to include (default: all)',
        )
        parser.add_argument(
            '--include-internal',
            action='store_true',
            default=True,
            help='Include internal reconciliation data',
        )
        parser.add_argument(
            '--include-bank',
            action='store_true',
            default=True,
            help='Include bank reconciliation data',
        )
        parser.add_argument(
            --include-gst,
            action='store_true',
            default=True,
            help='Include GST reconciliation data',
        )
        parser.add_argument(
            --include-tds,
            action='store_true',
            default=True,
            help='Include TDS reconciliation data',
        )
        parser.add_argument(
            --top-discrepancies,
            type=int,
            default=10,
            help='Number of top discrepancies to include (default: 10)',
        )

    def handle(self, *args, **options):
        tenant_id = options['tenant_id']
        use_all = options['all']
        output_format = options['output']
        output_file = options['file']
        limit = options['limit']
        include_internal = options['include_internal']
        include_bank = options['include_bank']
        include_gst = options['include_gst']
        include_tds = options['include_tds']
        top_discrepancies = options['top_discrepancies']

        # Determine which tenants to process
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
                f'\nGenerating unification report for tenant: {tenant.name} ({tenant.pk})'))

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
            internal_stats = {
                'reconciled': 0,
                'needs_attention': 0,
                'problematic': 0,
                'pending': 0,
            }
            bank_stats = {'completed': 0, 'needs_attention': 0, 'pending': 0, 'error': 0}
            gst_stats = {'verified': 0, 'pending': 0, 'discrepancy': 0, 'error': 0}
            tds_stats = {'verified': 0, 'pending': 0, 'discrepancy': 0, 'error': 0}

            discrepancy_records = []
            full_reconciled = 0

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
                    internal_stats['reconciled'] += 1
                    full_reconciled += 1
                elif uni_rec.internal_difference and abs(uni_rec.internal_difference) > 0.02:
                    internal_status = 'needs_attention'
                    internal_stats['needs_attention'] += 1
                elif uni_rec.status == 'problematic':
                    internal_status = 'problematic'
                    internal_stats['problematic'] += 1
                else:
                    internal_status = 'pending'
                    internal_stats['pending'] += 1

                # Bank reconciliation
                bank_status = uni_rec.bank_match_status or 'unknown'
                bank_stats[bank_status] = bank_stats.get(bank_status, 0) + 1

                # GST verification
                gst_status = uni_rec.gst_match_status or 'unknown'
                gst_stats[gst_status] = gst_stats.get(gst_status, 0) + 1

                # TDS verification
                tds_status = uni_rec.tds_match_status or 'unknown'
                tds_stats[tds_status] = tds_stats.get(tds_status, 0) + 1

                # Build discrepancy record for top discrepancies
                if (uni_rec.internal_difference and abs(uni_rec.internal_difference) > 0.02) or \
                   uni_rec.bank_match_status != 'completed' or \
                   uni_rec.gst_match_status != 'verified' or \
                   uni_rec.tds_match_status != 'verified':

                    record = {
                        'invoice_id': str(invoice.pk),
                        'invoice_number': invoice.invoice_number or 'N/A',
                        'internal_reconciliation_status': internal_status,
                        'internal_difference': str(uni_rec.internal_difference) if uni_rec.internal_difference else '0.00',
                        'bank_match_status': bank_status,
                        'gst_match_status': gst_status,
                        'tds_match_status': tds_status,
                        'overall_status': uni_rec.status,
                    }
                    discrepancy_records.append(record)

            # Calculate summary percentages
            total_invoiced = invoices.count()
            internal_reconciled_count = internal_stats['reconciled']
            internal_rate = round(internal_reconciled_count / total_invoiced * 100, 1) if total_invoiced > 0 else 0

            # Top discrepancies
            discrepancy_records.sort(key=lambda x: abs(float(x['internal_difference'])) if x['internal_difference'] else 0, reverse=True)
            top_discrepancy_records = discrepancy_records[:top_discrepancies]

            tenant_result = {
                'tenant_id': str(tenant.pk),
                'tenant_name': tenant.name,
                'total_invoices': total_invoiced,
                'internal_reconciliation_rate': internal_rate,
                'internal_reconciled': internal_stats['reconciled'],
                'internal_needs_attention': internal_stats['needs_attention'],
                'internal_problematic': internal_stats['problematic'],
                'internal_pending': internal_stats['pending'],
                'bank_completed': bank_stats.get('completed', 0),
                'bank_needs_attention': bank_stats.get('needs_attention', 0),
                'bank_pending': bank_stats.get('pending', 0),
                'bank_error': bank_stats.get('error', 0),
                'gst_verified': gst_stats.get('verified', 0),
                'gst_pending': gst_stats.get('pending', 0),
                'gst_discrepancy': gst_stats.get('discrepancy', 0),
                'gst_error': gst_stats.get('error', 0),
                'tds_verified': tds_stats.get('verified', 0),
                'tds_pending': tds_stats.get('pending', 0),
                'tds_discrepancy': tds_stats.get('discrepancy', 0),
                'tds_error': tds_stats.get('error', 0),
                'fully_reconciled': full_reconciled,
                'discrepancy_records': top_discrepancy_records,
            }
            all_results.append(tenant_result)

            # Output results
            if output_format == 'table':
                self.stdout.write(self.style.SUCCESS(
                    f'\n=== Unification Report: {tenant.name} ==='))
                self.stdout.write(self.style.SUCCESS(
                    f'Total invoices: {total_invoiced}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Internal reconciliation rate: {internal_rate}%'))
                self.stdout.write(self.style.SUCCESS(
                    f'Fully reconciled (all domains): {full_reconciled}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Internal reconciled: {internal_stats["reconciled"]}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Internal needs attention: {internal_stats["needs_attention"]}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Internal problematic: {internal_stats["problematic"]}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Internal pending: {internal_stats["pending"]}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Bank completed: {bank_stats.get("completed", 0)}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Bank needs attention: {bank_stats.get("needs_attention", 0)}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Bank pending: {bank_stats.get("pending", 0)}'))
                self.stdout.write(self.style.SUCCESS(
                    f'Bank error: {bank_stats.get("error", 0)}'))
                self.stdout.write(self.style.SUCCESS(
                    f'GST verified: {gst_stats.get("verified", 0)}'))
                self.stdout.write(self.style.SUCCESS(
                    f'GST pending: {gst_stats.get("pending", 0)}'))
                self.stdout.write(self.style.SUCCESS(
                    f'GST discrepancy: {gst_stats.get("discrepancy", 0)}'))
                self.stdout.write(self.style.SUCCESS(
                    f'GST error: {gst_stats.get("error", 0)}'))
                self.stdout.write(self.style.SUCCESS(
                    f'TDS verified: {tds_stats.get("verified", 0)}'))
                self.stdout.write(self.style.SUCCESS(
                    f'TDS pending: {tds_stats.get("pending", 0)}'))
                self.stdout.write(self.style.SUCCESS(
                    f'TDS discrepancy: {tds_stats.get("discrepancy", 0)}'))
                self.stdout.write(self.style.SUCCESS(
                    f'TDS error: {tds_stats.get("error", 0)}'))

                # Output top discrepancies
                if top_discrepancy_records:
                    self.stdout.write(self.style.SUCCESS(
                        f'\nTop {len(top_discrepancy_records)} discrepancies:'))
                for record in top_discrepancy_records:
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
                    'tenant_count': len(all_results),
                }

                for result in all_results:
                    tenant_data = {
                        'tenant_id': result['tenant_id'],
                        'tenant_name': result['tenant_name'],
                        'total_invoices': result['total_invoices'],
                        'internal_reconciliation_rate': result['internal_reconciliation_rate'],
                        'internal_reconciled': result['internal_reconciled'],
                        'internal_needs_attention': result['internal_needs_attention'],
                        'internal_problematic': result['internal_problematic'],
                        'internal_pending': result['internal_pending'],
                        'bank_completed': result['bank_completed'],
                        'bank_needs_attention': result['bank_needs_attention'],
                        'bank_pending': result['bank_pending'],
                        'bank_error': result['bank_error'],
                        'gst_verified': result['gst_verified'],
                        'gst_pending': result['gst_pending'],
                        'gst_discrepancy': result['gst_discrepancy'],
                        'gst_error': result['gst_error'],
                        'tds_verified': result['tds_verified'],
                        'tds_pending': result['tds_pending'],
                        'tds_discrepancy': result['tds_discrepancy'],
                        'tds_error': result['tds_error'],
                        'fully_reconciled': result['fully_reconciled'],
                    }

                    if output_format == 'csv':
                        with open(output_file, 'a', newline='') as f:
                            writer = csv.DictWriter(f, fieldnames=self._get_csv_fieldnames(tenant_data))
                            if f.tell() == 0:  # Write header only if file is empty
                                writer.writeheader()
                            writer.writerow(tenant_data)

                    elif output_format == 'json':
                        # Accumulate JSON data
                        if 'json_data' not in output_data:
                            output_data['json_data'] = []
                        output_data['json_data'].append(tenant_data)

                self.stdout.write(self.style.SUCCESS(
                    f'Report data written to {output_file}'))

        # Output JSON if format is json (accumulated from all tenants)
        if output_format == 'json' and 'json_data' in output_data:
            with open(output_file, 'w') as f:
                json.dump(output_data, f, indent=2)
            self.stdout.write(self.style.SUCCESS(
                f'Report exported to {output_file}'))

        self.stdout.write(self.style.SUCCESS(
            '\n=== Report Summary ==='))
        for result in all_results:
            self.stdout.write(self.style.SUCCESS(
                f'Tenant: {result["tenant_name"]} '
                f'({result["total_invoices"]} invoices, '
                f'{result["internal_reconciliation_rate"]}% internally reconciled, '
                f'{result["fully_reconciled"]} fully reconciled across all domains)'))

    def _get_csv_fieldnames(self, data):
        """Generate CSV fieldnames from the output data structure."""
        fieldnames = [
            'tenant_id', 'tenant_name', 'total_invoices', 'internal_reconciliation_rate',
            'internal_reconciled', 'internal_needs_attention', 'internal_problematic',
            'internal_pending', 'bank_completed', 'bank_needs_attention',
            'bank_pending', 'bank_error', 'gst_verified', 'gst_pending',
            'gst_discrepancy', 'gst_error', 'tds_verified', 'tds_pending',
            'tds_discrepancy', 'tds_error', 'fully_reconciled'
        ]
        return fieldnames


class CommandError(Exception):
    """Custom command error."""
    pass