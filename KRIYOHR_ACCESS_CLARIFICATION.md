# KriyoHR Access Clarification

## Current Situation

The user mentions: "In Companies/admin-console/companies/ i can give grant directly to the particular kriyoHR Access give feature is Company feature Access"

## Page Comparison

### 1. Companies Page (`/admin-console/companies`)

**URL**: `/admin-console/companies`  
**Purpose**: Company portfolio management, onboarding, filtering  
**Features visible**:

- Company list with enabled Kriyo products (BILL, ROUTE, VERIFY, BUDGET, COLLECT)
- Subscription status and plan filtering
- Owner invitations and onboarding progress
- Bulk actions (suspend/activate)
- **No KriyoHR trial grant button** visible

**KriyoHR access mechanism**: Not directly available in this view

### 2. Companies Dashboard (`/admin-console/companies-dashboard`)

**URL**: `/admin-console/(admin)/admin-console/companies-dashboard`  
**Purpose**: SuperAdmin dashboard with full management capabilities  
**Features visible** (after my Option C implementation):

- All features from Companies page PLUS:
- **"Grant KriyoHR Trial"** button (⚡ Zap icon) in company table actions column
- **Trial grant modal dialog** when button is clicked
- KriyoHR plan state management
- **KriyoHR features** can be toggled per plan via SuperAdmin → Plans

**KriyoHR access mechanism**: Available through the "Grant KriyoHR Trial" button

## How to Grant KriyoHR Access

### Option 1: Companies Dashboard (Recommended)

1. Navigate to **SuperAdmin → Companies Dashboard** (not just Companies)
2. Select a company with **ACTIVE** status
3. Click the **⚡ Grant KriyoHR Trial** button (Zap icon) in the actions column
4. Enter trial days (1-365) and reason (min 8 characters)
5. Click **Grant KriyoHR Trial**
6. Company receives KriyoHR subscription based on duration

**Plan mapping by trial days**:

- 1-14 days → Trail plan (5 employees max, free)
- 15-30 days → Standard plan (50 employees, ₹299/mo)
- 31-90 days → Growth plan (200 employees, ₹599/mo)
- 91+ days → Enterprise plan (9999 employees, ₹1,299/mo)

### Option 2: API Direct Access

Use the API endpoint directly:

```
POST /admin/companies/{tenant_id}/products/kriyohr/trial
```

- Requires SuperAdmin role
- Same trial day to plan mapping as above
- Can be called via CLI, Postman, or custom scripts

### Option 3: Backend Feature Toggle

KriyoHR features (employee_management, payroll_processing, etc.) can be:

1. Added to a plan via SuperAdmin → Plans → Plan Details
2. Toggled on/off for all companies on that plan
3. Company-specific overrides also possible via tenant configuration

## Summary

| Feature                            | Companies Page   | Companies Dashboard                   |
| ---------------------------------- | ---------------- | ------------------------------------- |
| KriyoHR Trial Grant                | ❌ Not available | ✅ Available (with Option C)          |
| KriyoHR Features per Plan          | ❌ Not available | ✅ Available (via SuperAdmin → Plans) |
| Kriyo Products (BILL, ROUTE, etc.) | ✅ Available     | ✅ Available                          |
| Subscription Management            | ✅ Available     | ✅ Available                          |
| SuperAdmin Role Required           | ✅ Yes           | ✅ Yes                                |

## If You Only See "Companies" Page

If you're only seeing the `/admin-console/companies` page and not the dashboard:

- The dashboard is at: `/admin-console/(admin)/admin-console/companies-dashboard`
- Or access it via the left navigation menu in SuperAdmin
- The dashboard has full SuperAdmin capabilities including KriyoHR grant

**Which page are you currently on, and what specific KriyoHR access feature do you need?** I can help you access the appropriate functionality.
