# KriyoHR Option C Implementation Plan

## Goal: Add KriyoHR Plan Selection to Company Management UI + Keep API Mechanism

### 1. Frontend Changes

#### A. Company Creation/Editing Form

**File**: `Frontend/src/app/(admin)/admin-console/companies-dashboard/page.tsx` (or relevant company form)

Add KriyoHR plan selection to the company creation/editing workflow:

```tsx
// Add after existing plan selection or as part of company setup
const [kriyohrPlan, setKriyohrPlan] = useState<
  "trail" | "standard" | "growth" | "enterprise"
>("trail");

const kriyohrPlans = [
  { value: "trail", label: "Trail (Free 14-day trial, 5 employees max)" },
  { value: "standard", label: "Standard (₹299/mo, 50 employees)" },
  { value: "growth", label: "Growth (₹599/mo, 200 employees)" },
  { value: "enterprise", label: "Enterprise (₹1,299/mo, 9999 employees)" },
];
```

#### B. Company Management Menu

Add "Grant KriyoHR Trial" action in the company actions menu (similar to "Extend trial", "Suspend"):

```tsx
// In the actions section of company table
<button
  onClick={() => handleAction(company, "grant_kriyohr_trial")}
  disabled={company.subscription?.status !== "ACTIVE"}
  className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-forest"
  title={t("Grant KriyoHR Trial")}
>
  <Zap size={14} className="mr-1" /> KriyoHR
</button>
```

#### C. Trial Grant Dialog

Create a dialog for granting KriyoHR trial:

```tsx
const [grantKriyohrOpen, setGrantKriyohrOpen] = useState(false);
const [kriyohrTrialDays, setKriyohrTrialDays] = useState("14");
const [kriyohrReason, setKriyohrReason] = useState("");

// Open dialog
setGrantKriyohrOpen(true);

// Submit
await apiFetch(`/admin/companies/${company.id}/products/kriyohr/trial`, {
  method: "POST",
  body: JSON.stringify({
    trial_days: Number(kriyohrTrialDays),
    reason: kriyohrReason,
  }),
});

// Close and reload
setGrantKriyohrOpen(false);
await load();
```

### 2. Backend Changes (if needed)

#### A. Ensure Feature Records Exist

Run to add KriyoHR features to the Feature model:

```python
from admin_console.models import Feature
keys = ['employee_management', 'payroll_processing', 'attendance_tracking',
        'performance_review', 'leave_management', 'hr_reports',
        'onboarding', 'offboarding', 'compensation_management', 'employee_self_service']
for key in keys:
    Feature.objects.get_or_create(key=key, defaults={'name': key.replace('_', ' ').title()})
```

#### B. API Already Exists

The trial grant API `POST /admin/companies/{tenant_id}/products/kriyohr/trial` already exists at:

- `backend/admin_console/urls.py` line 51
- `backend/admin_console/kriyohr_products.py` lines 114-165

No backend changes needed for the API itself.

### 2. Integration Flow

#### Company Creation Flow:

1. **Create company** → Select KriyoHR plan (optional) → Set billing cycle → Create
2. **If KriyoHR plan selected** → Automatically grant trial with selected plan code
3. **If no KriyoHR plan** → Create company with regular Connect plan only

#### Company Management Flow:

1. **Select company** → View details
2. **Click "Grant KriyoHR Trial"** → Open trial grant dialog
3. **Set trial days** (1-365) and **reason** (min 8 chars)
4. **Submit** → Company receives KriyoHR subscription
5. **Features enabled** based on the plan code selected

### 3. UI Components to Modify

#### A. Companies Dashboard (`companies-dashboard/page.tsx`)

- Add KriyoHR plan selector in company creation form
- Add "Grant KriyoHR Trial" button in company actions
- Add trial grant dialog component

#### B. Plan Selection Logic

When creating a company:

- Show regular plans (trial, starter, professional, business, enterprise)
- Show KriyoHR plans separately (trail, standard, growth, enterprise)
- Allow selecting one KriyoHR plan per company

### 4. Backend: Company Creation Integration

Modify `CompanyListCreate` view or add new view to handle KriyoHR plan selection during company creation.

Current flow in `views.py` line 903-996:

- Takes `plan_id` required
- Creates subscription with selected plan
- Can be extended to also create KriyoHR subscription

### 5. Testing Checklist

- [ ] KriyoHR plan selector appears in company creation
- [ ] "Grant KriyoHR Trial" button appears in company management
- [ ] Trial grant dialog opens with proper form
- [ ] API call succeeds and company gets KriyoHR subscription
- [ ] Company dashboard shows KriyoHR plan and features
- [ ] Features can be toggled per plan (existing infrastructure)

### 6. Files to Modify/Create

**Frontend**:

- `Frontend/src/app/(admin)/admin-console/companies-dashboard/page.tsx` - Add KriyoHR plan selection and trial grant UI

**Backend** (likely no changes needed):

- `backend/admin_console/urls.py` - API already exists
- `backend/admin_console/kriyohr_products.py` - API already exists
- `backend/admin_console/views.py` - May need minor extensions for KriyoHR during company creation

**Documentation**:

- `KRYO_HR_ASSIGNMENT_GUIDE.md` - Already created
- Update as needed for new UI flow
