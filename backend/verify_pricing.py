#!/usr/bin/env python3
import re
import os

print("=" * 70)
print("KRIYOHR PRICING - MARKET FIT VERIFICATION")
print("=" * 70)

# 1. Check frontend catalog has prices
print("\n1. Checking Frontend Feature Catalog...")
with open('E:\\Companies_Work\\GearLogic_Automation\\Projects\\KriyoTech-CollectFlow\\Frontend\\src\\components\\admin\\feature-catalog.tsx', 'r') as f:
    content = f.read()

expected_features = [
    'employee_management', 'payroll_processing', 'attendance_tracking',
    'performance_review', 'leave_management', 'hr_reports',
    'onboarding', 'offboarding', 'compensation_management', 'employee_self_service'
]

features_found = []
for feature in expected_features:
    if '"' + feature + '"' in content or "'" + feature + "'" in content:
        features_found.append(feature)

print(f"   Features found in catalog: {len(features_found)}/{len(expected_features)}")

# 2. Check price values
pattern = r'price_basis: .COMPANY.,\s+monthly_price: (\d+),'
matches = re.findall(pattern, content)
print(f"\n2. Price Values Found: {len(matches)} features have price fields")

# 3. Check price basis
basis_pattern = r'price_basis: .(COMPANY|VEHICLE).,'
basis_matches = re.findall(basis_pattern, content)
print(f"   Features with COMPANY basis: {basis_matches.count('COMPANY')}")
print(f"   Features with VEHICLE basis: {basis_matches.count('VEHICLE')}")

# 3. Check KriyoHR section
print(f"\n3. KriyoHR Section:")
if '// KriyoHR' in content:
    print("   // KriyoHR marker: FOUND")
    k_section = content[content.find('// KriyoHR'):content.find('// KriyoHR')+3000]
    cb_count = k_section.count('price_basis')
    mp_count = k_section.count('monthly_price')
    print(f"   price_basis occurrences: {cb_count}")
    print(f"   monthly_price occurrences: {mp_count}")
else:
    print("   // KriyoHR marker: NOT FOUND")

# 4. Check backend files
print(f"\n4. Backend Infrastructure:")
backend_files = [
    'backend/admin_console/urls.py',
    'backend/admin_console/kriyohr_products.py', 
    'backend/admin_console/views.py',
    'backend/admin_console/solution_catalog.py'
]
for f in backend_files:
    full_path = 'E:\\Companies_Work\\GearLogic_Automation\\Projects\\KriyoTech-CollectFlow\\' + f
    exists = os.path.exists(full_path)
    status = 'EXISTS' if exists else 'MISSING'
    print(f"   {f}: {status}")

# 5. Summary
print(f"\n" + "=" * 70)
print("VERIFICATION SUMMARY")
print("=" * 70)
all_pass = True
if len(features_found) < len(expected_features):
    print(f"   Frontend Catalog: FAIL - Only {len(features_found)}/{len(expected_features)} features found")
    all_pass = False
else:
    print(f"   Frontend Catalog: PASS")

if len(matches) < 10:
    print(f"   All 10 Features Priced: FAIL - Only {len(matches)} features have prices")
    all_pass = False
else:
    print(f"   All 10 Features Priced: PASS")

if basis_matches.count('COMPANY') < 8:
    print(f"   Price Basis COMPANY: FAIL - Only {basis_matches.count('COMPANY')} of expected")
    all_pass = False
else:
    print(f"   Price Basis COMPANY: PASS")

backend_ok = all(os.path.exists('E:\\Companies_Work\\GearLogic_Automation\\Projects\\KriyoTech-CollectFlow\\' + f) for f in backend_files)
if not backend_ok:
    print(f"   Backend Infrastructure: FAIL")
    all_pass = False
else:
    print(f"   Backend Infrastructure: PASS")

print("=" * 70)
if all_pass:
    print("OVERALL: ALL CHECKS PASSED")
else:
    print("OVERALL: SOME CHECKS FAILED - Review above")
print("=" * 70)