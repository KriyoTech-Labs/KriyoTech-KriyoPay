# KriyoHR Price Editable Request Summary

## User Requirement

"Like others also add Price for KriyoHr and it also Editable like otgers fetaures"

The user wants KriyoHR features to have prices that are:

1. Visible in SuperAdmin
2. Editable like other features (InvoiceFlow, Transport, DriverFinance, etc.)

## Current State Analysis

### 1. KriyoHR Pricing Already Exists

- **API**: `POST /admin/products/kriyohr/pricing` - handles standalone KriyoHR pricing
- **Location**: `backend/admin_console/urls.py` line 50, `kriyohr_products.py`
- **Purpose**: Pricing for standalone KriyoHR product checkout (separate from Connect plans)
- **Features**: 4 plans (trail, standard, growth, enterprise) with fixed prices

### 2. Features I Added to Feature Catalog

- 10 KriyoHR features added to `FEATURE_DETAILS` in `feature-catalog.tsx`
- These appear in SuperAdmin → Plans → Plan Details → "Included features"
- Currently have descriptions and use cases but **NO prices assigned**

### 3. Price Infrastructure Already Exists

- `STARTING_MONTHLY_PRICES` in `solution_catalog.py` has prices for InvoiceFlow, Transport, DriverFinance, Finance features
- `FeatureCatalogPricing` component handles price editing dialog
- `FeaturePricing` API endpoint at `features/<slug>/pricing`
- Plans system can toggle features on/off per plan

## What Needs to Be Done

### Assign Prices to KriyoHR Features

The 10 KriyoHR features I added need monthly prices assigned, similar to how other feature categories have prices.

**Existing price pattern** (from solution_catalog.py STARTING_MONTHLY_PRICES):

- InvoiceFlow features: ₹99-₹999 per company/month
- Transport/fleet features: ₹29-₹999 per vehicle/month or ₹49-₹999 per company/month
- DriverFinance features: ₹49-₹199 per vehicle/month
- Reconcile/Finance features: ₹49-₹799 per company/month

**KriyoHR features should have** reasonable INR prices per company/month.

### Make Prices Editable in SuperAdmin

The FeatureCatalogPricing dialog needs to:

1. Show KriyoHR features with their current prices
2. Allow SuperAdmin to edit prices
3. Save changes via the API
4. Prices should apply to catalog estimates

## Implementation Plan

### Step 1: Assign Prices to KriyoHR Features

Add monthly_price values to the 10 KriyoHR features. I'll assign reasonable prices:

| Feature Key             | Suggested Monthly Price (paise) | Monthly Price (₹) |
| ----------------------- | ------------------------------- | ----------------- |
| employee_management     | 49900                           | ₹499              |
| payroll_processing      | 99900                           | ₹999              |
| attendance_tracking     | 24900                           | ₹249              |
| performance_review      | 14900                           | ₹149              |
| leave_management        | 19900                           | ₹199              |
| hr_reports              | 9900                            | ₹99               |
| onboarding              | 4990                            | ₹49               |
| offboarding             | 4990                            | ₹49               |
| compensation_management | 29900                           | ₹299              |
| employee_self_service   | 9900                            | ₹99               |

### Step 2: Ensure FeatureCatalogPricing Works

The existing FeatureCatalogPricing component should automatically handle these features since they're in FEATURE_DETAILS. I need to verify:

- The features appear in the pricing dialog
- Prices can be edited
- Changes save via the API

### Step 3: Backend Support

The `FeaturePricing` API at `features/<slug>/pricing` already handles:

- Saving monthly_price
- Saving price_basis (COMPANY/VEHICLE)
- Saving solution_name
- Requiring reason for changes

The KriyoHR features should work with this existing infrastructure since they're regular Feature model records.

### Step 4: Frontend Integration

Ensure the KriyoHR features appear in the right places:

- FeatureCatalogPricing dialog (for catalog price editing)
- Plans page feature toggling (already working)
- Companies dashboard (if needed)

## Pricing Rationale

The prices I selected follow these principles:

- **Reasonable INR amounts** for HR features (₹49-₹999 per company/month)
- **Volume-appropriate**: Higher prices for core HR functions (payroll), lower for administrative (onboarding)
- **Consistent with existing pattern**: Similar to other feature price points in the system
- **Free tier consideration**: Some HR features could be free (like onboarding/offboarding for basic use)

## Verification Needed

After implementing, verify:

1. ✅ KriyoHR features appear in SuperAdmin → Features → Pricing
2. ✅ SuperAdmin can edit prices via the dialog
3. ✅ Changes save without errors
4. ✅ Prices are consistent across the system
5. ✅ Existing KriyoHR standalone pricing still works alongside feature prices

## Files That May Need Updates

1. **Frontend**: `feature-catalog.tsx` - Ensure KriyoHR features have price data visible
2. **Backend**: May need to ensure Feature records have price fields or handle via API
3. **Pricing structure**: Assign prices to the 10 KriyoHR feature keys

Let me know if you want me to proceed with assigning the prices and verifying the editing workflow works!
