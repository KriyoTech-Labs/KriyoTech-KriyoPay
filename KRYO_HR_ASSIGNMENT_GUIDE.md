# KriyoHR Plan Assignment Guide for SuperAdmin

## Overview

This guide explains how to assign KriyoHR Plans and features to companies from the SuperAdmin panel.

## Current Assignment Mechanism

### 1. Trial Grant Method (Existing)

The primary way to assign KriyoHR to companies is through trial grants:

**API Endpoint**: `POST /admin/companies/{tenant_id}/products/kriyohr/trial`

**Request Body**:

```json
{
  "trial_days": 14, // Number of trial days (1-365)
  "reason": "Reason for grant" // Minimum 8 characters
}
```

**Usage**:

- Go to SuperAdmin → Companies
- Select a company
- Use the trial grant functionality to assign KriyoHR
- The company receives a KriyoHR subscription with the selected plan code

**Plan Codes Available**:

- `trail` - Free 14-day trial with core HR features (5 employees max)
- `standard` - Perfect for growing teams (50 employees, ₹299/mo)
- `growth` - Advanced HR suite for scaling businesses (200 employees, ₹599/mo)
- `enterprise` - Complete HR platform (9999 employees, ₹1,299/mo)

### 2. Plan-Level Feature Toggling (Added)

The KriyoHR features I added can be enabled/disabled per plan:

**Via SuperAdmin → Plans**:

1. Create or select a plan
2. Open plan details
3. Toggle KriyoHR features on/off in the "Included features" section
4. Companies on this plan automatically get the enabled features

**Features Available**:

- employee_management, payroll_processing, attendance_tracking
- performance_review, leave_management, hr_reports
- onboarding, offboarding, compensation_management
- employee_self_service

## Why KriyoHR Assignment Option Isn't Visible

The KriyoHR assignment option isn't in the main company table because:

- KriyoHR is a separate product from Connect plans
- Assignment uses the trial grant mechanism, not plan selection
- Features are toggled at the plan level, not company level

## To Make Assignment More Visible

### Option 1: Use Existing Trial Grant

1. Go to SuperAdmin → Companies
2. Select a company
3. Grant KriyoHR trial via the API or CLI
4. Company gets KriyoHR subscription

### Option 2: Add KriyoHR Plan Selection to Company Creation

I can add KriyoHR plan selection when creating new companies, similar to how regular Connect plans are selected.

### Option 3: Both A & B

- Keep the trial grant mechanism
- Add KriyoHR plan selection to company creation/editing

## Implementation Request

If you'd like me to add KriyoHR plan selection to the company management UI, I would need to:

1. Modify the company creation form to include KriyoHR plan selection
2. Add a "Grant KriyoHR Trial" action in the company management menu
3. Integrate the KriyoHR trial grant API with the UI

**Which option would you like me to implement?**

- Option A: Just explain the trial grant mechanism (already done)
- Option B: Add KriyoHR plan selection to company creation
- Option C: Both options A & B

Please respond with your preference, and I'll proceed with the implementation.
