"""Recommended India SME pricing, reviewed 05 December 2026.

Monthly/quarterly/semi-annual/annual amounts are in paise.
- Quarterly (3 months): 5% discount → pay for 2.85 months
- Semi-annual (6 months): 10% discount → pay for 5.4 months  
- Annual (12 months): 17% discount → pay for 10 months (best value)

Usage limits and entitlements are configured separately.

Market positioning (10-vehicle fleet, first year):
- Simply Fleet Essential: ~₹62,000 (software + GPS hardware)
- Simply Fleet Advanced: ~₹82,400
- SuperProcure Starter: ~₹86,400
- Zoho Books + Inventory: ~₹29,000
- Our Starter: ₹3,999 | Professional: ₹7,999 | Business: ₹14,999 | Enterprise: ₹29,999

Pricing rationale:
- AWS infrastructure: ~₹500-800/customer/month (compute, RDS, S3, AI Gateway)
- AI services (NVIDIA NeMo, embeddings): ~₹300-600/customer/month
- Target gross margin: 75-80% after infrastructure costs
- CAC payback target: <6 months at Starter, <4 months at Professional+
- NRR target: >110% via expansion (feature add-ons, seat growth, fleet scaling)
"""

# Discount multipliers (applied to monthly * months)
QUARTERLY_MULTIPLIER = 2.85    # 3 months * 0.95 = 2.85 (5% off)
SEMI_ANNUAL_MULTIPLIER = 5.4   # 6 months * 0.90 = 5.4 (10% off)
ANNUAL_MULTIPLIER = 10.0       # 12 months * 0.83 = 10.0 (17% off)

def calc_prices(monthly):
    """Calculate quarterly, semi-annual, annual from monthly."""
    return (
        monthly,
        int(monthly * QUARTERLY_MULTIPLIER),
        int(monthly * SEMI_ANNUAL_MULTIPLIER),
        int(monthly * ANNUAL_MULTIPLIER),
    )

PLAN_PRICES = {
    # Core platform plans (per company/month)
    "trial": (0, 0, 0, 0),
    "starter": calc_prices(399900),      # ₹3,999 | ₹3,799/qtr | ₹7,198/6mo | ₹3,333/mo annual
    "professional": calc_prices(799900), # ₹7,999 | ₹7,599/qtr | ₹14,398/6mo | ₹6,666/mo annual
    "business": calc_prices(1499900),    # ₹₹14,999 | ₹14,249/qtr | ₹26,998/6mo | ₹12,499/mo annual
    "enterprise": calc_prices(2999900),  # ₹29,999 | ₹28,499/qtr | ₹53,998/6mo | ₹25,000/mo annual

    # Standalone solution packages (per company/month)
    "reconcile": calc_prices(79900),       # ₹799 | ₹759/qtr | ₹1,438/6mo | ₹666/mo annual
    "settleview": calc_prices(79900),      # ₹799
    "transport": calc_prices(499900),      # ₹4,999 | ₹4,749/qtr | ₹8,998/6mo | ₹4,166/mo annual
    "driverfinance": calc_prices(199900),  # ₹1,999 | ₹1,899/qtr | ₹3,598/6mo | ₹1,666/mo annual
}

TRANSPORT_FEATURES = {
    'fleet_management',
    'control_tower',
    'fleet_tracking',
    'fleet_geofencing',
    'fleet_dispatch',
    'fleet_trips',
    'fleet_assets',
    'fleet_fuel',
    'fleet_maintenance',
    'fleet_documents',
    'fleet_orders',
    'fleet_return_loads',
    'fleet_docks',
    'fleet_exceptions',
    'fleet_portal',
    'fleet_notifications',
    'fleet_reports',
    'fleet_driver_app',
    'fleet_fastag',
    'tyre_management',
    'tyre_rotation',
    'tyre_retread',
    'tyre_analytics',
    'workshop_management',
    'spare_parts_inventory',
    'stock_alerts',
    'stock_movements',
    'incident_management',
    'roadside_assistance',
    'incident_timeline',
    'whatsapp_bot_driver',
    'whatsapp_bot_vendor',
    'whatsapp_bot_customer',
    'ai_route_estimator',
    'ai_fuel_anomaly',
    'ai_copilot',
    'eway_bill',
    'einvoice',
    'gstr2b_matcher',
    'vahan_sarathi',
    'fastag_reconciliation',
    'fuel_card_integration',
}

DRIVER_FINANCE_FEATURES = {
    'fleet_management',
    'fleet_driver_finance',
    'fleet_customer_billing',
    'fleet_freight_reconciliation',
    'driver_scorecards',
    'driver_safety_events',
    'driver_bonuses',
    'driver_analytics',
    'bank_payouts',
    'upi_virtual_accounts',
    'settlements',
}

RECONCILE_FEATURES = {
    "payment_tracking", "bank_reconciliation", "payments", "settlements",
    "credit_debit_notes", "advanced_reports", "exports", "audit",
}

SETTLEVIEW_FEATURES = {
    "payment_tracking", "settlement_review", "bank_reconciliation",
    "advanced_reports", "exports", "audit", "notifications",
}

PROCURE_FEATURES = {
    "procurement", "matching", "po_grn_matching", "vendor_management",
    "vendor_portal", "documents", "approvals", "approvals_rules",
    "exceptions", "exports", "audit", "notifications",
}

INVOICEFLOW_FEATURES = {
    "invoice_upload", "ai_extraction", "email_invoice_intake", "duplicate_detection",
    "approval_workflow", "multi_level_approval", "auto_approval",
    "credit_debit_notes", "custom_fields", "bulk_actions",
    "api_access", "advanced_reports", "whatsapp_intake",
    "sso", "priority_support", "payments", "bank_reconciliation",
    "eway_bill", "einvoice", "gstr2b_matcher", "vahan_sarathi",
    "documents", "invoices", "vendor_management", "notifications",
    "communications", "phase3", "erp", "whitelabel", "ai_review",
    "approvals", "exports", "audit", "settlements",
}

SOLUTION_PLANS = {
    "reconcile": {
        "name": "Reconcile",
        "description": "Bank reconciliation, payment tracking, and settlement management. Includes credit/debit notes and advanced financial reporting.",
        "features": RECONCILE_FEATURES
    },
    "settleview": {
        "name": "SettleView",
        "description": "Settlement report review with shared payment workspace for reconciliation evidence. Includes bank reconciliation and audit trails.",
        "features": SETTLEVIEW_FEATURES
    },
    "transport": {
        "name": "Transport",
        "description": "Complete transport operations: tracking, dispatch, trips, fuel, maintenance, workshop, tyre management, incidents, AI tools, compliance, and customer shipment tools. DriverFinance is separate.",
        "features": TRANSPORT_FEATURES
    },
    "driverfinance": {
        "name": "DriverFinance",
        "description": "Driver salaries, advances and settlements, customer invoicing/collections, freight expense reconciliation, driver scorecards, banking integrations. Uses shared fleet records; transport execution is a separate package.",
        "features": DRIVER_FINANCE_FEATURES
    },
    "procure": {
        "name": "Procure",
        "description": "Procurement & PO/GRN matching, vendor management, vendor portal, approval workflows, exception handling, and compliance.",
        "features": PROCURE_FEATURES
    },
    "invoiceflow": {
        "name": "InvoiceFlow",
        "description": "End-to-end invoice management: AI extraction, email/WhatsApp intake, approval workflows, payments, bank reconciliation, GST compliance, and integrations.",
        "features": INVOICEFLOW_FEATURES
    },
}

REVIEW_DATE = "2026-12-05"
REASON = "Updated pricing for sustainable unit economics: covers AWS/AI infrastructure (₹800-1,400/cust/mo), targets 75%+ gross margin, enables <6mo CAC payback, supports 110%+ NRR via expansion. Benchmarked against Zoho, Fleetio, Simply Fleet, SuperProcure, and Samsara."