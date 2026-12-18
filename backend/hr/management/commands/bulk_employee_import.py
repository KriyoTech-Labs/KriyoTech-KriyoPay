import csv
import io
from datetime import datetime
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from reportlab.platypus import Table, TableStyle
from reportlab.lib.units import inch
from reportlab.lib import colors

import openpyxl
from django.core.management.base import BaseCommand
from django.db import transaction
from decimal import Decimal

from backend.hr.models import HREmployee


def parse_date(value):
    """Parse a date value from various formats."""
    if not value:
        return None
    if isinstance(value, datetime):
        return value.date()
    if hasattr(value, 'date'):
        return value.date()
    # Try common date formats
    date_str = str(value).strip()
    for fmt in ('%Y-%m-%d', '%m/%d/%Y', '%d/%m/%Y', '%d-%m-%Y', '%Y/%m/%d'):
        try:
            return datetime.strptime(date_str, fmt).date()
        except ValueError:
            continue
    return None


def parse_decimal(value):
    """Parse a decimal value."""
    if not value:
        return None
    try:
        return Decimal(str(value))
    except (ValueError, TypeError):
        return None


def export_employees_to_csv(queryset, file_path):
    """Export employees to a CSV file."""
    import csv
    with open(file_path, 'w', newline='', encoding='utf-8') as f:
        writer = csv.writer(f)
        # Header row
        writer.writerow([
            'Employee ID', 'Employee Code', 'First Name', 'Middle Name', 'Last Name',
            'Full Name', 'Date of Birth', 'Gender', 'Marital Status', 'Nationality',
            'Work Email', 'Personal Email', 'Phone', 'Emergency Contact Name',
            'Emergency Contact Phone', 'Present Address', 'Permanent Address',
            'Job Title', 'Employment Type', 'Work Location', 'Branch',
            'Notice Period (months)', 'Joining Date', 'Status',
            'Bank Name', 'Account Number', 'IFSC Code', 'PAN', 'UAN', 'PF Number', 'ESI Number',
            'Created At', 'Updated At'
        ])
        # Data rows
        for employee in queryset:
            writer.writerow([
                employee.pk,
                employee.employee_code or '',
                employee.first_name or '',
                employee.middle_name or '',
                employee.last_name or '',
                employee.get_full_name() or '',
                employee.date_of_birth.strftime('%Y-%m-%d') if employee.date_of_birth else '',
                employee.gender or '',
                employee.marital_status or '',
                employee.nationality or '',
                employee.work_email or '',
                employee.personal_email or '',
                employee.phone or '',
                employee.emergency_contact_name or '',
                employee.emergency_contact_phone or '',
                employee.present_address or '',
                employee.permanent_address or '',
                employee.job_title or '',
                employee.employment_type or '',
                employee.work_location or '',
                employee.branch or '',
                employee.notice_period_months or '',
                employee.joining_date.strftime('%Y-%m-%d') if employee.joining_date else '',
                employee.status,
                employee.bank_name or '',
                employee.bank_account_number or '',
                employee.ifsc_code or '',
                employee.pan_number or '',
                employee.uan_number or '',
                employee.pf_number or '',
                employee.esi_number or '',
                employee.created_at.strftime('%Y-%m-%d %H:%M:%S') if employee.created_at else '',
                employee.updated_at.strftime('%Y-%m-%d %H:%M:%S') if employee.updated_at else '',
            ])


def export_employees_to_excel(queryset, file_path):
    """Export employees to an Excel file."""
    workbook = openpyxl.Workbook()
    worksheet = workbook.active
    worksheet.title = 'Employees'

    # Header row
    headers = [
        'Employee ID', 'Employee Code', 'First Name', 'Middle Name', 'Last Name',
        'Full Name', 'Date of Birth', 'Gender', 'Marital Status', 'Nationality',
        'Work Email', 'Personal Email', 'Phone', 'Emergency Contact Name',
        'Emergency Contact Phone', 'Present Address', 'Permanent Address',
        'Job Title', 'Employment Type', 'Work Location', 'Branch',
        'Notice Period (months)', 'Joining Date', 'Status',
        'Bank Name', 'Account Number', 'IFSC Code', 'PAN', 'UAN', 'PF Number', 'ESI Number',
        'Created At', 'Updated At'
    ]
    worksheet.append(headers)

    # Data rows
    for employee in queryset:
        row = [
            employee.pk,
            employee.employee_code or '',
            employee.first_name or '',
            employee.middle_name or '',
            employee.last_name or '',
            employee.get_full_name() or '',
            employee.date_of_birth.strftime('%Y-%m-%d') if employee.date_of_birth else '',
            employee.gender or '',
            employee.marital_status or '',
            employee.nationality or '',
            employee.work_email or '',
            employee.personal_email or '',
            employee.phone or '',
            employee.emergency_contact_name or '',
            employee.emergency_contact_phone or '',
            employee.present_address or '',
            employee.permanent_address or '',
            employee.job_title or '',
            employee.employment_type or '',
            employee.work_location or '',
            employee.branch or '',
            employee.notice_period_months or '',
            employee.joining_date.strftime('%Y-%m-%d') if employee.joining_date else '',
            employee.status,
            employee.bank_name or '',
            employee.bank_account_number or '',
            employee.ifsc_code or '',
            employee.pan_number or '',
            employee.uan_number or '',
            employee.pf_number or '',
            employee.esi_number or '',
            employee.created_at.strftime('%Y-%m-%d %H:%M:%S') if employee.created_at else '',
            employee.updated_at.strftime('%Y-%m-%d %H:%M:%S') if employee.updated_at else '',
        ]
        worksheet.append(row)

    workbook.save(file_path)


class Command(BaseCommand):
    help='Bulk import/export employees from CSV or Excel file'

    def add_arguments(self, parser):
        parser.add_argument('command_type', type=str, choices=['import', 'export'],
                          help='Type of command: import or export')
        parser.add_argument('file_path', type=str, help='Path to the CSV or Excel file')
        parser.add_argument(
            '--sheet', type=str, default=0,
            help='Sheet name or index for Excel files (default: 0)'
        )
        parser.add_argument(
            '--skiprows', type=int, default=0,
            help='Number of rows to skip (for header rows, import only)'
        )

    def handle(self, *args, **options):
        command_type = options['command_type']
        file_path = options['file_path']
        sheet_name = options.get('sheet', 0)
        skip_rows = options.get('skiprows', 0)

        self.stdout.write(f'KriyoHR Employee {command_type.title()}')

        try:
            if command_type == 'import':
                self._handle_import(file_path, sheet_name, skip_rows)
            elif command_type == 'export':
                self._handle_export(file_path)
        except Exception as e:
            self.stderr.write(f'Operation failed: {str(e)}')
            import traceback
            traceback.print_exc()

    def _handle_import(self, file_path, sheet_index, skip_rows):
        """Handle employee import."""
        ext = file_path.rsplit('.', 1)[-1].lower() if '.' in file_path else ''

        employees_created = 0
        employees_updated = 0
        errors = []

        try:
            if ext == 'csv':
                employees_created, employees_updated, errors = self._import_csv(
                    file_path, skip_rows
                )
            elif ext in ('xlsx', 'xls'):
                employees_created, employees_updated, errors = self._import_excel(
                    file_path, sheet_index, skip_rows
                )
            else:
                self.stderr.write(f'Unsupported file format: {ext}')
                return

            self.stdout.write(
                f'Import complete: {employees_created} created, '
                f'{employees_updated} updated, {len(errors)} errors'
            )

            if errors:
                for error in errors[:20]:  # Show first 20 errors
                    self.stderr.write(f'Error: {error}')
                if len(errors) > 20:
                    self.stderr.write(f'... and {len(errors) - 20} more errors')

        except Exception as e:
            self.stderr.write(f'Import failed: {str(e)}')
            import traceback
            traceback.print_exc()

    def _handle_export(self, file_path):
        """Handle employee export."""
        ext = file_path.rsplit('.', 1)[-1].lower() if '.' in file_path else ''

        # Get all active employees for the tenant
        from tenants.models import Tenant
        tenant = Tenant.objects.first()
        if not tenant:
            self.stderr.write('No tenant found. Cannot export employees.')
            return

        queryset = HREmployee.objects.filter(tenant=tenant)

        try:
            if ext == 'csv':
                export_employees_to_csv(queryset, file_path)
                self.stdout.write(f'Exported {queryset.count()} employees to CSV: {file_path}')
            elif ext in ('xlsx', 'xls'):
                export_employees_to_excel(queryset, file_path)
                self.stdout.write(f'Exported {queryset.count()} employees to Excel: {file_path}')
            else:
                self.stderr.write(f'Unsupported file format: {ext}')
        except Exception as e:
            self.stderr.write(f'Export failed: {str(e)}')
            import traceback
            traceback.print_exc()

    def _import_csv(self, file_path, skip_rows):
        """Import employees from a CSV file."""
        created = 0
        updated = 0
        errors = []

        with open(file_path, 'r', encoding='utf-8') as f:
            reader = csv.reader(f)
            
            # Skip header rows
            for _ in range(skip_rows):
                next(reader, None)

            # Read header row to determine column mappings
            try:
                headers = next(reader)
            except StopIteration:
                return created, updated, errors

            # Strip headers
            headers = [h.strip() if h else '' for h in headers]

            for row_num, row in enumerate(reader, start=skip_rows + 2):
                if not any(cell.strip() for cell in row):
                    continue

                try:
                    employee_data = self._map_csv_row(row, headers)
                    self._process_employee(employee_data, created > 0, 'create')
                    # Use update_or_create based on employee_code or work_email
                    employee_code = employee_data.get('employee_code', '').strip()
                    work_email = employee_data.get('work_email', '').strip().lower()

                    if employee_code:
                        obj, is_created = HREmployee.objects.get_or_create(
                            tenant=self._get_tenant(),
                            employee_code=employee_code,
                            defaults=employee_data,
                        )
                    elif work_email:
                        obj, is_created = HREmployee.objects.get_or_create(
                            tenant=self._get_tenant(),
                            work_email=work_email,
                            defaults=employee_data,
                        )
                    else:
                        errors.append(f'Row {row_num}: No employee_code or work_email provided')
                        continue

                    if not is_created:
                        # Update existing
                        for key, value in employee_data.items():
                            setattr(obj, key, value)
                        obj.save()
                        updated += 1
                    else:
                        created += 1

                except Exception as e:
                    errors.append(f'Row {row_num}: {str(e)}')

        return created, updated, errors

    def _import_excel(self, file_path, sheet_index, skip_rows):
        """Import employees from an Excel file."""
        created = 0
        updated = 0
        errors = []

        workbook = openpyxl.load_workbook(file_path, data_only=True)
        
        # Get the sheet
        if isinstance(sheet_index, int):
            sheet_names = workbook.sheetnames
            if sheet_index >= len(sheet_names):
                self.stderr.write(f'Sheet index {sheet_index} out of range. Available sheets: {sheet_names}')
                return 0, 0, ['Invalid sheet index']
            sheet = workbook[sheet_names[sheet_index]]
        else:
            sheet = workbook[sheet_index]

        # Get headers from the first row
        headers = []
        for col_idx in range(1, sheet.max_column + 1):
            cell_value = sheet.cell(row=1, column=col_idx).value
            headers.append(cell_value.strip() if cell_value else '')

        # Skip the header row if skip_rows > 0
        data_start_row = 1 + skip_rows

        for row_idx in range(data_start_row, sheet.max_row + 1):
            row = {}
            for col_idx in range(1, sheet.max_column + 1):
                cell_value = sheet.cell(row=row_idx, column=col_idx).value
                row[headers[col_idx - 1] if col_idx <= len(headers) else f'col_{col_idx}'] = cell_value

            try:
                employee_data = self._map_excel_row(row)
                employee_code = employee_data.get('employee_code', '').strip()
                work_email = employee_data.get('work_email', '').strip().lower()

                if employee_code:
                    obj, is_created = HREmployee.objects.get_or_create(
                        tenant=self._get_tenant(),
                        employee_code=employee_code,
                        defaults=employee_data,
                    )
                elif work_email:
                    obj, is_created = HREmployee.objects.get_or_create(
                        tenant=self._get_tenant(),
                        work_email=work_email,
                        defaults=employee_data,
                    )
                else:
                    errors.append(f'Row {row_idx}: No employee_code or work_email provided')
                    continue

                if not is_created:
                    for key, value in employee_data.items():
                        setattr(obj, key, value)
                    obj.save()
                    updated += 1
                else:
                    created += 1

            except Exception as e:
                errors.append(f'Row {row_idx}: {str(e)}')

        workbook.close()
        return created, updated, errors

    def _map_csv_row(self, row, headers):
        """Map a CSV row to employee data dict."""
        data = {}
        header_map = {
            'employee_code': 'employee_code',
            'first_name': 'first_name',
            'last_name': 'last_name',
            'middle_name': 'middle_name',
            'email': 'work_email',
            'work_email': 'work_email',
            'phone': 'phone',
            'emergency_contact': 'emergency_contact_name',
            'emergency_phone': 'emergency_contact_phone',
            'present_address': 'present_address',
            'permanent_address': 'permanent_address',
            'date_of_birth': 'date_of_birth',
            'dob': 'date_of_birth',
            'gender': 'gender',
            'marital_status': 'marital_status',
            'nationality': 'nationality',
            'job_title': 'job_title',
            'employment_type': 'employment_type',
            'work_location': 'work_location',
            'branch': 'branch',
            'notice_period': 'notice_period_months',
            'resignation_date': 'resignation_date',
            'last_working_day': 'last_working_day',
            'bank_name': 'bank_name',
            'account_number': 'bank_account_number',
            'ifsc_code': 'ifsc_code',
            'pan': 'pan_number',
            'uan': 'uan_number',
            'pf': 'pf_number',
            'esi': 'esi_number',
        }

        for i, header in enumerate(headers):
            if i >= len(row):
                break
            header_lower = header.lower().strip() if header else ''
            mapped_key = header_map.get(header_lower)
            if not mapped_key:
                # Try reverse mapping - check if header is a value in the map
                for key, value in header_map.items():
                    if value == header_lower:
                        mapped_key = key
                        break

            if mapped_key and i < len(row):
                value = row[i]
                data[mapped_key] = value

        # Parse dates
        if 'date_of_birth' in data and data['date_of_birth']:
            data['date_of_birth'] = parse_date(data['date_of_birth'])
        if 'resignation_date' in data and data['resignation_date']:
            data['resignation_date'] = parse_date(data['resignation_date'])
        if 'last_working_day' in data and data['last_working_day']:
            data['last_working_day'] = parse_date(data['last_working_day'])

        # Parse notice period
        if 'notice_period_months' in data and data['notice_period_months']:
            data['notice_period_months'] = parse_decimal(data['notice_period_months'])

        return data

    def _map_excel_row(self, row):
        """Map an Excel row to employee data dict."""
        # Same mapping as CSV
        return self._map_csv_row([row.get(h, '') for h in ['']], [''])

    def _get_tenant(self):
        """Get the current tenant from the request context or default."""
        # In management command context, we'll use the first available tenant
        from tenants.models import Tenant
        tenant = Tenant.objects.first()
        if tenant:
            return tenant
        return None
