#!/usr/bin/env python
import subprocess
import sys
import os

os.chdir(r'E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend')

result = subprocess.run(
    [sys.executable, '-m', 'django', 'test', 'hr.tests.test_hr_apis', '--verbosity=2'],
    capture_output=True,
    text=True
)

print('=== E2E TEST RESULTS ===')
print('STDOUT:', result.stdout)
if result.stderr:
    print('STDERR:', result.stderr[:2000])
print('Return code:', result.returncode)