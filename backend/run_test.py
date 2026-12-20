#!/usr/bin/env python
import subprocess
import sys
import os

os.chdir(r"E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend")
result = subprocess.run(
    [sys.executable, "-m", "pytest", "hr/tests/test_hr_apis.py", "-v"],
    capture_output=True,
    text=True
)
print("STDOUT:", result.stdout)
if result.stderr:
    print("STDERR:", result.stderr[:1000])
print("Return code:", result.returncode)