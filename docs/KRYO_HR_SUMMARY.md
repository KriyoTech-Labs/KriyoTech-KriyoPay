# KriyoHR Plan and Feature Integration Summary

## Overview

Added KriyoHR Plan and features to the SuperAdmin panel, enabling Super Admins to enable/disable these features for any company.

## Frontend Changes

### 1. Feature Catalog (`Frontend/src/components/admin/feature-catalog.tsx`)

Added 10 KriyoHR-related features to the `FEATURE_DETAILS` record:

| Feature Key               | Description                                                                   | Use Case                                                 |
| ------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------- |
| `employee_management`     | Manage employee records, profiles, departments, and organizational structure  | Track employee information and organizational hierarchy  |
| `payroll_processing`      | Process monthly salary cycles, generate payslips, and handle tax calculations | Automate salary disbursement and tax compliance          |
| `attendance_tracking`     | Track employee attendance, leaves, overtime, and shift schedules              | Monitor work hours and manage leave requests             |
| `performance_review`      | Conduct performance reviews, set goals, and track employee achievements       | Evaluate employee performance and development            |
| `leave_management`        | Manage employee leave types, approvals, and accrual balances                  | Handle sick leave, vacation, and other absence types     |
| `hr_reports`              | Generate HR reports: headcount, turnover, department stats, and compliance    | Provide HR analytics for decision-making                 |
| `onboarding`              | Manage new hire onboarding: documentation, orientation, and setup             | Streamline the process of bringing new employees onboard |
| `offboarding`             | Manage employee offboarding: exit formalities, documentation, and clearance   | Handle employee offboarding processes professionally     |
| `compensation_management` | Manage salary structures, bonuses, incentives, and compensation reviews       | Control compensation budget and ensure equity            |
| `employee_self_service`   | Employee portal for viewing payslips, applying leave, updating personal info  | Empower employees to manage their own HR data            |

### 2. Plans Page (`Frontend/src/app/(admin)/admin-console/plans/page.tsx`)

The plans page already has full infrastructure for managing plan features:

- Feature toggling per plan via `toggleFeature()` function
- PlanFeature API at `/admin/plans/{plan_id}/features`
- Feature entitlements display in plan details dialog
- Product access controls per plan

## Backend Setup Required

### Add Feature Records to Database

The 10 Feature records need to be added to the Feature model in the database. Run the following:

```python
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
```

Or via Django shell:

```
python manage.py shell
from admin_console.models import Feature
keys = ['employee_management', 'payroll_processing', ...]
for key in keys:
    Feature.objects.get_or_create(key=key, defaults={'name': key.replace('_', ' ').title()})
```

## SuperAdmin Workflow

### To enable KriyoHR features for companies:

1. **Create/Select a Plan**:
   - Go to SuperAdmin → Plans
   - Create a new plan (or use existing plan)
   - Set plan details (name, slug, pricing, limits)

2. **Toggle Features**:
   - Open plan details dialog
   - View "Included features" section
   - Toggle KriyoHR features on/off using the switches
   - Changes apply to all companies on this plan

3. **Company Impact**:
   - Companies on plans with enabled KriyoHR features automatically get access
   - Feature overrides can be set at the company level via tenant configuration
   - Changes are audit-logged

4. **Feature Access Flow**:
   - SuperAdmin creates plan → enables KriyoHR features
   - New companies onboarded to this plan get the features by default
   - Existing companies on the plan get features on their next subscription cycle
   - SuperAdmin can also modify features per-company via company entitlements

## Files Modified

- `Frontend/src/components/admin/feature-catalog.tsx` - Added KriyoHR features to FEATURE_DETAILS

## Infrastructure Already In Place

- Plan creation and management via SuperAdmin UI
- PlanFeature model for linking plans to features
- PlanFeatures API endpoint for toggling features
- Feature catalog display and toggling UI
- Audit logging for all feature changes
- Company-specific feature overrides
