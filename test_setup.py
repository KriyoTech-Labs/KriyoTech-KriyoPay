import os
import sys

# Set required environment variables
os.environ['DJANGO_SETTINGS_MODULE'] = 'config.settings.production'
os.environ['FIELD_ENCRYPTION_KEY'] = 'test-key-for-testing'

# Add backend to path
sys.path.insert(0, r'E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend')

import django
django.setup()
print("Django setup successful")

from django.conf import settings
print(f"DEBUG = {settings.DEBUG}")
print(f"ALLOWED_HOSTS = {settings.ALLOWED_HOSTS}")
print(f"INSTALLED_APPS count = {len(settings.INSTALLED_APPS)}")
print("All checks passed!")