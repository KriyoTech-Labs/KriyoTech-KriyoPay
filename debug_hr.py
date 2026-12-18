import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
django.setup()

from backend.hr.models import HREmployee, HRDepartment, HRDesignation
from tenants.models import Tenant

# Check existing employee fields
print('=== Existing HREmployee fields ===')
for field in HREmployee._meta.get_fields():
    print(f'{field.name}: {field.get_internal_type()}' )
print()

# Check tenant
tenant = Tenant.objects.first()
print(f'First tenant: {tenant}')
print()

# Check sample employee
if HREmployee.objects.filter(tenant=tenant).exists():
    emp = HREmployee.objects.filter(tenant=tenant).first()
    print(f'Sample employee: {emp.first_name} {emp.last_name}')
    print(f'Fields: employee_code={emp.employee_code}, department={emp.department}, designation={emp.designation}')
else:
    print('No employees found in first tenant')
