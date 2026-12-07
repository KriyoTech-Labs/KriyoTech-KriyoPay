from django.core.management.base import BaseCommand
from django.core.management import call_command
from admin_console.models import Feature, Plan, PlanFeature
from admin_console.solution_catalog import AI_COPILOT_DESCRIPTION, FEATURE_SOLUTIONS, FLEET_FEATURES, STARTING_MONTHLY_PRICES, VEHICLE_BASED_FEATURES
from admin_console.launch_pricing import PLAN_PRICES, INVOICEFLOW_FEATURES, PROCURE_FEATURES, RECONCILE_FEATURES, SETTLEVIEW_FEATURES, TRANSPORT_FEATURES, DRIVER_FINANCE_FEATURES

from admin_console.launch_pricing import PLAN_PRICES
from admin_console.models import Feature, Plan, PlanFeature
from admin_console.solution_catalog import (
    AI_COPILOT_DESCRIPTION,
    FEATURE_SOLUTIONS,
    FLEET_FEATURES,
    STARTING_MONTHLY_PRICES,
)

FEATURES = [
    ('invoice_upload', 'Invoice upload'),
    ('ai_extraction', 'AI invoice extraction'),
    ('email_invoice_intake', 'Email invoice inbox'),
    ('po_grn_matching', 'PO and GRN matching'),
    ('duplicate_detection', 'Duplicate detection'),
    ('approval_workflow', 'Approval workflow'),
    ('multi_level_approval', 'Multi-level approvals'),
    ('auto_approval', 'Auto-approval rules'),
    ('payment_tracking', 'Payment tracking'),
    ('credit_debit_notes', 'Credit/debit notes'),
    ('custom_fields', 'Custom fields'),
    ('bulk_actions', 'Bulk actions'),
    ('api_access', 'Public API access'),
    ('advanced_reports', 'Advanced reports'),
    ('fleet_management', 'Fleet & Trips'),
    ('whatsapp_intake', 'WhatsApp invoice intake'),
    ('sso', 'Single sign-on'),
    ('priority_support', 'Priority support'),
    ('procurement', 'Procurement & PO/GRN'),
    ('matching', 'Invoice Matching'),
    ('exceptions', 'Exception Handling'),
    ('approvals_rules', 'Approval Rules'),
    ('exports', 'Data Exports'),
    ('audit', 'Audit Logs'),
    ('notifications', 'Notifications'),
    ('communications', 'Communications'),
    ('phase3', 'Phase 3 Features'),
    ('erp', 'ERP Integrations'),
    ('settlements', 'Settlements'),
    ('whitelabel', 'White Label Configuration'),
    ('vendor_portal', 'Vendor Portal'),
    ('ai_review', 'AI Invoice Review'),
    ('approvals', 'Approval Workflows'),
    ('documents', 'Document Management'),
    ('invoices', 'Invoice Management'),
    ('vendor_management', 'Vendor Management'),
    ('payments', 'Payment Processing'),
    ('bank_reconciliation', 'Bank Reconciliation'),
    ('eway_bill', 'E-Way Bill Generation'),
    ('einvoice', 'E-Invoice (IRN) Generation'),
    ('gstr2b_matcher', 'GSTR-2B ITC Matcher'),
    ('vahan_sarathi', 'VAHAN & SARATHI Verification'),
    ('bank_payouts', 'Direct Bank Payouts'),
    ('fastag_reconciliation', 'FASTag Toll Reconciliation'),
    ('fuel_card_integration', 'Fuel Card Integration'),
    ('upi_virtual_accounts', 'UPI Virtual Accounts'),
    ('fleet_fastag', 'FASTag Management'),
]

TRIAL_FEATURES = {
    "invoice_upload", "ai_extraction", "po_grn_matching", "duplicate_detection",
    "approval_workflow", "credit_debit_notes", "custom_fields", "bulk_actions",
    "documents", "invoices", "vendor_management", "notifications", "communications",
    "fleet_management", "fleet_assets", "fleet_driver_app",
}

STARTER_FEATURES = TRIAL_FEATURES | {
    "payment_tracking", "approvals", "matching", "exceptions", "approvals_rules",
    "exports", "audit", "vendor_portal", "ai_review", "payments", "bank_reconciliation",
    "settlements", "eway_bill", "einvoice", "gstr2b_matcher", "vahan_sarathi",
    "procurement", "advanced_reports", "whatsapp_intake",
    "email_invoice_intake", "fleet_tracking", "fleet_fuel", "fleet_maintenance",
    "fleet_documents", "fleet_orders", "fleet_reports", "fleet_portal",
    "fleet_notifications", "fleet_exceptions", "fleet_geofencing", "fleet_docks",
}

PROFESSIONAL_FEATURES = STARTER_FEATURES | {
    "api_access", "multi_level_approval", "auto_approval", "sso",
    "erp", "fastag_reconciliation", "fuel_card_integration", "upi_virtual_accounts",
    "fleet_fastag", "fleet_dispatch", "fleet_trips", "fleet_return_loads",
    "fleet_customer_billing", "fleet_freight_reconciliation", "driver_scorecards",
    "driver_safety_events", "driver_bonuses", "driver_analytics",
    "tyre_management", "tyre_rotation", "tyre_retread", "tyre_analytics",
    "workshop_management", "spare_parts_inventory", "stock_alerts", "stock_movements",
    "incident_management", "roadside_assistance", "incident_timeline",
    "gstr2b_matcher", "vahan_sarathi", "bank_payouts", "settlement_review",
}

BUSINESS_FEATURES = PROFESSIONAL_FEATURES | {
    "whitelabel", "priority_support", "phase3",
    "whatsapp_bot_driver", "whatsapp_bot_vendor", "whatsapp_bot_customer",
    "ai_route_estimator", "ai_fuel_anomaly", "ai_copilot",
}

ENTERPRISE_FEATURES = BUSINESS_FEATURES | {
    "analytics", "approvals_delegation",
}

TRIAL_FLEET_FEATURES = {'control_tower'}

STARTER_FLEET_FEATURES = TRIAL_FLEET_FEATURES | {
    "fleet_assets", "fleet_documents", "fleet_exceptions", "fleet_driver_app",
    "fleet_tracking", "fleet_geofencing", "fleet_fuel", "fleet_maintenance",
    "fleet_orders", "fleet_reports", "fleet_notifications", "fleet_portal",
    "fleet_docks", "fleet_fastag",
}

PROFESSIONAL_FLEET_FEATURES = STARTER_FLEET_FEATURES | {
    "fleet_dispatch", "fleet_trips", "fleet_return_loads",
    "fleet_driver_finance", "fleet_customer_billing", "fleet_freight_reconciliation",
    "eway_bill", "einvoice", "fastag_reconciliation", "fuel_card_integration",
    "tyre_management", "tyre_rotation", "tyre_retread", "tyre_analytics",
    "workshop_management", "spare_parts_inventory", "stock_alerts", "stock_movements",
    "incident_management", "roadside_assistance", "incident_timeline",
    "driver_scorecards", "driver_safety_events", "driver_bonuses", "driver_analytics",
    "gstr2b_matcher", "vahan_sarathi", "bank_payouts", "upi_virtual_accounts",
    "settlement_review",
}

BUSINESS_FLEET_FEATURES = PROFESSIONAL_FLEET_FEATURES | {
    "whatsapp_bot_driver", "whatsapp_bot_vendor", "whatsapp_bot_customer",
    "ai_route_estimator", "ai_fuel_anomaly", "ai_copilot",
}

ENTERPRISE_FLEET_FEATURES = BUSINESS_FLEET_FEATURES | {
    "analytics", "approvals_delegation",
}


class Command(BaseCommand):
    help = "Create the initial configurable KriyoConnect plans and feature catalog."

    def handle(self, *args, **options):
        features = {key: Feature.objects.get_or_create(key=key, defaults={"name": name,
            "solution_name": FEATURE_SOLUTIONS.get(key, ""),
            "monthly_price": STARTING_MONTHLY_PRICES.get(key),
            "price_basis": "VEHICLE" if key in VEHICLE_BASED_FEATURES else "COMPANY"})[0] for key, name in FEATURES}
        fleet_feature_map = {}
        for index, (key, name, solution) in enumerate(FLEET_FEATURES):
            feature = Feature.objects.get_or_create(key=key, defaults={"name": name, "solution_name": solution,
                "description": AI_COPILOT_DESCRIPTION if key == "ai_copilot" else "",
                "monthly_price": STARTING_MONTHLY_PRICES.get(key),
                "price_basis": "VEHICLE" if key in VEHICLE_BASED_FEATURES else "COMPANY",
                "sort_order": 100 + index})[0]
            fleet_feature_map[key] = feature
        plans = [
            ("Trial", *PLAN_PRICES["trial"], 50, 3, 14),
            ("Starter", *PLAN_PRICES["starter"], 500, 10, 14),
            ("Professional", *PLAN_PRICES["professional"], 2000, 25, 0),
            ("Business", *PLAN_PRICES["business"], 10000, 50, 0),
            ("Enterprise", *PLAN_PRICES["enterprise"], 50000, 100, 0),
        ]
        plan_feature_map = {
            "trial": TRIAL_FEATURES,
            "starter": STARTER_FEATURES,
            "professional": PROFESSIONAL_FEATURES,
            "business": BUSINESS_FEATURES,
            "enterprise": ENTERPRISE_FEATURES,
        }
        plan_fleet_feature_map = {
            "trial": TRIAL_FLEET_FEATURES,
            "starter": STARTER_FLEET_FEATURES,
            "professional": PROFESSIONAL_FLEET_FEATURES,
            "business": BUSINESS_FLEET_FEATURES,
            "enterprise": ENTERPRISE_FLEET_FEATURES,
        }
        for index, (name, monthly, quarterly, semi_annual, annual, invoice_limit, user_limit, trial_days) in enumerate(plans):
            plan, _ = Plan.objects.update_or_create(slug=name.lower(), defaults={
                "name": name, "monthly_price": monthly, "quarterly_price": quarterly,
                "semi_annual_price": semi_annual, "annual_price": annual,
                "invoice_limit": invoice_limit, "user_limit": user_limit,
                "trial_days": trial_days, "sort_order": index,
                "description": "",
            })
            enabled_features = plan_feature_map.get(name.lower(), set())
            for key, feature in features.items():
                enabled = key in enabled_features
                PlanFeature.objects.update_or_create(plan=plan, feature=feature, defaults={'enabled': enabled})
            enabled_fleet = plan_fleet_feature_map.get(name.lower(), set())
            for key, feature in fleet_feature_map.items():
                enabled = key in enabled_fleet
                PlanFeature.objects.update_or_create(plan=plan, feature=feature, defaults={'enabled': enabled})
        self.stdout.write(self.style.SUCCESS('Plan and feature catalog seeded.'))
