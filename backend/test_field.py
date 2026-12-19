import os
os.environ['DJANGO_SETTINGS_MODULE'] = 'config.settings'
import django
django.setup()

from hr.models import HREmployee
field = HREmployee._meta.get_field('employee_code')
print("help_text attr:", hasattr(field, 'help_text'))
print("field.__dict__ keys relevant:", [k for k in field.__dict__.keys() if not k.startswith('_')])
print("\nAll attrs:")
for k, v in field.__dict__.items():
    if not k.startswith('_'):
        print(f"  {k}: {v}")
