#!/usr/bin/env python
"""Run E2E tests for KriyoHR."""
import subprocess
import sys
import os

# Change to backend directory
backend_dir = r"E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend"

# Run pytest
result = subprocess.run(
    [sys.executable, "-m", "pytest", "hr/tests/test_hr_apis.py", "-v"],
    cwd=backend_dir,
    capture_output=True,
    text=True
)

print("=== E2E TEST RESULTS ===")
print("STDOUT:", result.stdout)
if result.stderr:
    print("STDERR:", result.stderr[:1000])
print("Return code:", result.returncode)