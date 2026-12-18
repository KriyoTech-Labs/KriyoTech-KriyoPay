import os
os.chdir('E:\\Companies_Work\\GearLogic_Automation\\Projects\\KriyoTech-CollectFlow\\backend')
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

import django
django.setup()

from admin_console.models import Feature

keys = [
    'employee_management',
    'payroll_processing',
    'attendance_tracking',
    'performance_review',
    'leave_management',
    'hr_reports',
    'onboarding',
    'offboarding',
    'compensation_management',
    'employee_self_service',
]

for key in keys:
    Feature.objects.get_or_create(key=key, defaults={'name': key.replace('_', ' ').title()})

print('Created', Feature.objects.count(), 'features')
for f in Feature.objects[:5]:
    print(f'  {f.key}: {f.name}')