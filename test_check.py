import os
import sys

os.environ['DJANGO_SETTINGS_MODULE'] = 'config.settings.production'
os.environ['FIELD_ENCRYPTION_KEY'] = 'test-key-for-testing'

sys.path.insert(0, r'E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend')

import django
django.setup()

from django.core.management import call_command
from io import StringIO

output = StringIO()
try:
    call_command('check', stdout=output)
    print("System check passed!")
    print(output.getvalue())
except Exception as e:
    print(f"Check error: {e}")
    import traceback
    traceback.print_exc()