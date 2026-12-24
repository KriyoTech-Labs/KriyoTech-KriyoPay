"""Commercial grouping and independently controlled fleet capabilities."""

SOLUTIONS = ('InvoiceFlow', 'Procure', 'Reconcile', 'SettleView', 'Transport', 'DriverFinance', 'KriyoHR')

RETIRED_FEATURE_KEYS = ('tally_csv_export', 'tally_xml_integration')

AI_COPILOT_DESCRIPTION = (
    'NVIDIA-powered workspace chat from the AI Assistant sidebar and floating chatbot. '
    'Live transport order, trip, and vehicle availability lookups follow company feature, role, and branch access.'
)

FEATURE_SOLUTIONS = {
    'employee_management': 'KriyoHR',
    'payroll_processing': 'KriyoHR',
    'attendance_tracking': 'KriyoHR',
    'performance_review': 'KriyoHR',
    'leave_management': 'KriyoHR',
    'hr_reports': 'KriyoHR',
    'onboarding': 'KriyoHR',
    'offboarding': 'KriyoHR',
    'compensation_management': 'KriyoHR',
    'employee_self_service': 'KriyoHR',
    'recruitment_management': 'KriyoHR',
    'invoice_upload': 'InvoiceFlow',
    'ai_extraction': 'InvoiceFlow',
    'email_invoice_intake': 'InvoiceFlow',
    'duplicate_detection': 'InvoiceFlow',
    'approval_workflow': 'InvoiceFlow',
    'multi_level_approval': 'InvoiceFlow',
    'auto_approval': 'InvoiceFlow',
    'credit_debit_notes': 'InvoiceFlow',
    'custom_fields': 'InvoiceFlow',
    'bulk_actions': 'InvoiceFlow',
    'api_access': 'InvoiceFlow',
    'advanced_reports': 'InvoiceFlow',
    'whatsapp_intake': 'InvoiceFlow',
    'sso': 'InvoiceFlow',
    'priority_support': 'InvoiceFlow',
    'po_grn_matching': 'Procure',
    'payment_tracking': 'Reconcile',
    'fleet_management': 'Transport',
    'tyre_management': 'Transport',
    'tyre_rotation': 'Transport',
    'tyre_retread': 'Transport',
    'tyre_analytics': 'Transport',
    'workshop_management': 'Transport',
    'spare_parts_inventory': 'Transport',
    'stock_alerts': 'Transport',
    'stock_movements': 'Transport',
    'incident_management': 'Transport',
    'roadside_assistance': 'Transport',
    'incident_timeline': 'Transport',
    'driver_scorecards': 'DriverFinance',
    'driver_safety_events': 'DriverFinance',
    'driver_bonuses': 'DriverFinance',
    'driver_analytics': 'DriverFinance',
    'whatsapp_bot_driver': 'Transport',
    'whatsapp_bot_vendor': 'Transport',
    'whatsapp_bot_customer': 'Transport',
    'ai_route_estimator': 'Transport',
    'ai_fuel_anomaly': 'Transport',
    'ai_copilot': 'Transport',
    'eway_bill': 'Transport',
    'einvoice': 'Transport',
    'gstr2b_matcher': 'Transport',
    'vahan_sarathi': 'Transport',
    'bank_payouts': 'DriverFinance',
    'fastag_reconciliation': 'Transport',
    'fuel_card_integration': 'Transport',
    'upi_virtual_accounts': 'DriverFinance',
    'fleet_fastag': 'Transport',
    'procurement': 'Procure',
    'matching': 'Procure',
    'exceptions': 'InvoiceFlow',
    'approvals_rules': 'InvoiceFlow',
    'exports': 'InvoiceFlow',
    'audit': 'InvoiceFlow',
    'notifications': 'InvoiceFlow',
    'communications': 'InvoiceFlow',
    'phase3': 'InvoiceFlow',
    'erp': 'InvoiceFlow',
    'settlements': 'Reconcile',
    'whitelabel': 'InvoiceFlow',
    'vendor_portal': 'Procure',
    'ai_review': 'InvoiceFlow',
    'approvals': 'InvoiceFlow',
    'documents': 'InvoiceFlow',
    'invoices': 'InvoiceFlow',
    'vendor_management': 'Procure',
    'payments': 'Reconcile',
    'bank_reconciliation': 'Reconcile',
    # KriyoCRM features
    'lead_management': 'KriyoCRM',
    'contact_management': 'KriyoCRM',
    'opportunity_management': 'KriyoCRM',
    'pipeline_management': 'KriyoCRM',
    'campaign_management': 'KriyoCRM',
    'ai_lead_discovery': 'KriyoCRM',
    'ai_company_research': 'KriyoCRM',
    'ai_lead_scoring': 'KriyoCRM',
    'ai_email_generation': 'KriyoCRM',
    'ai_sales_assistant': 'KriyoCRM',
    'email_tracking': 'KriyoCRM',
    'campaign_automation': 'KriyoCRM',
    'sales_analytics': 'KriyoCRM',
    'crm_integrations': 'KriyoCRM',
}

FLEET_FEATURES = (
    ('fleet_tracking', 'Live tracking & playback', 'Transport'),
    ('fleet_geofencing', 'Sites & geofences', 'Transport'),
    ('fleet_dispatch', 'Dispatch & route planning', 'Transport'),
    ('fleet_trips', 'Trip management', 'Transport'),
    ('fleet_assets', 'Trucks & driver directory', 'Transport'),
    ('fleet_fuel', 'Fuel management', 'Transport'),
    ('fleet_maintenance', 'Maintenance & reliability', 'Transport'),
    ('fleet_documents', 'Vehicle & transport documents', 'Transport'),
    ('fleet_orders', 'Customers & transport orders', 'Transport'),
    ('fleet_return_loads', 'Return loads & bookings', 'Transport'),
    ('fleet_docks', 'Dock scheduling & detention', 'Transport'),
    ('fleet_exceptions', 'Alerts & exception management', 'Transport'),
    ('control_tower', 'Control Tower', 'Transport'),
    ('fleet_portal', 'Customer shipment portal', 'Transport'),
    ('fleet_notifications', 'Customer notifications', 'Transport'),
    ('fleet_reports', 'Operational reports & profitability', 'Transport'),
    ('fleet_driver_app', 'Driver workspace', 'Transport'),
    ('fleet_driver_finance', 'Driver salaries, advances & settlements', 'DriverFinance'),
    ('fleet_customer_billing', 'Customer invoices & collections', 'DriverFinance'),
    ('fleet_freight_reconciliation', 'Freight expense reconciliation', 'DriverFinance'),
    ('settlement_review', 'Settlement report review', 'SettleView'),
    ('tyre_management', 'Tyre Management', 'Transport'),
    ('tyre_rotation', 'Tyre Rotation Tracking', 'Transport'),
    ('tyre_retread', 'Tyre Retreading', 'Transport'),
    ('tyre_analytics', 'Tyre Cost Analytics', 'Transport'),
    ('workshop_management', 'Workshop Management', 'Transport'),
    ('spare_parts_inventory', 'Spare Parts Inventory', 'Transport'),
    ('stock_alerts', 'Stock Alerts & Reordering', 'Transport'),
    ('stock_movements', 'Stock Movements Tracking', 'Transport'),
    ('incident_management', 'Incident & SOS Management', 'Transport'),
    ('roadside_assistance', 'Roadside Assistance Vendors', 'Transport'),
    ('incident_timeline', 'Incident Timeline & Attachments', 'Transport'),
    ('driver_scorecards', 'Driver Scorecards & Safety', 'DriverFinance'),
    ('driver_safety_events', 'Driver Safety Events', 'DriverFinance'),
    ('driver_bonuses', 'Driver Bonuses & Incentives', 'DriverFinance'),
    ('driver_analytics', 'Driver Analytics & Rankings', 'DriverFinance'),
    ('whatsapp_bot_driver', 'WhatsApp Bot for Drivers', 'Transport'),
    ('whatsapp_bot_vendor', 'WhatsApp Bot for Vendors', 'Transport'),
    ('whatsapp_bot_customer', 'WhatsApp Bot for Customers', 'Transport'),
    ('ai_route_estimator', 'AI Route Cost Estimator', 'Transport'),
    ('ai_fuel_anomaly', 'AI Fuel Theft & Anomaly Detection', 'Transport'),
    ('ai_copilot', 'AI Operations Copilot & Chatbot', 'Transport'),
    ('eway_bill', 'E-Way Bill Generation', 'Transport'),
    ('einvoice', 'E-Invoice (IRN) Generation', 'Transport'),
    ('gstr2b_matcher', 'GSTR-2B ITC Matcher', 'Transport'),
    ('vahan_sarathi', 'VAHAN & SARATHI Verification', 'Transport'),
    ('bank_payouts', 'Direct Bank Payouts (RazorpayX/ICICI)', 'DriverFinance'),
    ('fastag_reconciliation', 'FASTag Toll Reconciliation', 'Transport'),
    ('fuel_card_integration', 'Fuel Card API Integration', 'Transport'),
    ('upi_virtual_accounts', 'Dynamic UPI Virtual Accounts', 'DriverFinance'),
    ('fleet_fastag', 'FASTag Management', 'Transport'),
    ('procurement', 'Procurement & PO/GRN', 'Procure'),
    ('matching', 'Invoice Matching', 'Procure'),
    ('exceptions', 'Exception Handling', 'InvoiceFlow'),
    ('approvals_rules', 'Approval Rules', 'InvoiceFlow'),
    ('exports', 'Data Exports', 'InvoiceFlow'),
    ('audit', 'Audit Logs', 'InvoiceFlow'),
    ('notifications', 'Notifications', 'InvoiceFlow'),
    ('communications', 'Communications', 'InvoiceFlow'),
    ('phase3', 'Phase 3 Features', 'InvoiceFlow'),
    ('erp', 'ERP Integrations', 'InvoiceFlow'),
    ('settlements', 'Settlements', 'Reconcile'),
    ('whitelabel', 'White Label Configuration', 'InvoiceFlow'),
    ('vendor_portal', 'Vendor Portal', 'Procure'),
    ('ai_review', 'AI Invoice Review', 'InvoiceFlow'),
    ('approvals', 'Approval Workflows', 'InvoiceFlow'),
    ('documents', 'Document Management', 'InvoiceFlow'),
    ('invoices', 'Invoice Management', 'InvoiceFlow'),
    ('vendor_management', 'Vendor Management', 'Procure'),
    ('payments', 'Payment Processing', 'Reconcile'),
    ('bank_reconciliation', 'Bank Reconciliation', 'Reconcile'),
)
FLEET_KEYS = {key for key, _, _ in FLEET_FEATURES if key.startswith("fleet_") or key == "control_tower"}
# Feature monthly prices (in paise) - Per Company/Month unless noted as VEHICLE
STARTING_MONTHLY_PRICES = {
    # InvoiceFlow - Core invoice processing (Per Company)
    "invoice_upload": 29900,        # ₹299 - Base feature, volume discounts via plan limits
    "ai_extraction": 99900,         # ₹999 - AI OCR/extraction (covers NVIDIA AI Gateway costs)
    "email_invoice_intake": 24900,  # ₹249 - Email parsing infrastructure
    "po_grn_matching": 89900,       # ₹899 - Complex matching logic + AI
    "duplicate_detection": 9900,    # ₹99 - Low-cost automated dedup
    "approval_workflow": 24900,     # ₹249 - Workflow engine
    "multi_level_approval": 34900,  # ₹349 - Advanced workflow
    "auto_approval": 34900,         # ₹349 - Rules engine + AI
    "credit_debit_notes": 14900,    # ₹149 - Standard accounting
    "custom_fields": 9900,          # ₹99 - Schema flexibility
    "bulk_actions": 9900,           # ₹99 - Batch operations
    "api_access": 59900,            # ₹599 - API infrastructure + rate limiting
    "advanced_reports": 49900,      # ₹499 - BI/reporting engine
    "whatsapp_intake": 24900,       # ₹249 - WhatsApp Business API costs
    "sso": 89900,                   # ₹899 - Enterprise auth (SAML/OIDC)
    "priority_support": 79900,      # ₹799 - SLA-backed support
    "ai_review": 79900,             # ₹799 - AI invoice review (covers AI Gateway)
    "approvals": 24900,             # ₹249 - Basic approvals
    "documents": 19900,             # ₹199 - Document storage (S3 costs)
    "invoices": 19900,              # ₹199 - Invoice management
    "vendor_management": 49900,     # ₹499 - Vendor CRM
    "payments": 49900,              # ₹499 - Payment processing integration
    "bank_reconciliation": 59900,   # ₹599 - Bank API + matching logic
    "settlements": 49900,           # ₹499 - Settlement workflows
    "exports": 9900,                # ₹99 - Export engine
    "audit": 9900,                  # ₹99 - Audit logging
    "notifications": 9900,          # ₹99 - Notification infrastructure
    "communications": 9900,         # ₹99 - Communication logs
    "phase3": 0,                    # Free - Platform features
    "erp": 79900,                   # ₹799 - ERP connectors
    "whitelabel": 149900,           # ₹1,499 - White-label infrastructure
    "procurement": 79900,           # ₹799 - Procurement workflow
    "matching": 49900,              # ₹499 - Invoice matching
    "exceptions": 24900,            # ₹249 - Exception handling
    "approvals_rules": 29900,       # ₹299 - Approval rules engine
    "vendor_portal": 49900,         # ₹499 - Vendor portal hosting
    "analytics": 34900,             # ₹349 - Analytics engine
    "approvals_delegation": 14900,  # ₹149 - Delegation feature

    # Transport - Fleet operations
    "fleet_management": 0,          # Free - Core fleet platform (Per Company)
    "fleet_tracking": 19900,        # ₹199/vehicle/mo - GPS tracking (device data + mapping)
    "fleet_geofencing": 4900,       # ₹49/vehicle/mo - Geofence engine
    "fleet_dispatch": 14900,        # ₹149/vehicle/mo - Dispatch optimization
    "fleet_trips": 9900,            # ₹99/vehicle/mo - Trip management
    "fleet_assets": 4900,           # ₹49/vehicle/mo - Asset registry
    "fleet_fuel": 19900,            # ₹199/vehicle/mo - Fuel management + integration
    "fleet_maintenance": 14900,     # ₹149/vehicle/mo - Maintenance scheduling
    "fleet_documents": 4900,        # ₹49/vehicle/mo - Document management
    "fleet_orders": 9900,           # ₹99/vehicle/mo - Order management
    "fleet_return_loads": 9900,     # ₹99/vehicle/mo - Return load optimization
    "fleet_docks": 4900,            # ₹49/vehicle/mo - Dock scheduling
    "fleet_exceptions": 2900,       # ₹29/vehicle/mo - Alerting engine
    "control_tower": 99900,         # ₹999/company/mo - Control tower dashboard (Per Company)
    "fleet_portal": 4900,           # ₹49/vehicle/mo - Customer portal
    "fleet_notifications": 2900,    # ₹29/vehicle/mo - Customer notifications
    "fleet_reports": 9900,          # ₹99/vehicle/mo - Operational reports
    "fleet_driver_app": 4900,       # ₹49/vehicle/mo - Driver mobile app
    "fleet_fastag": 2900,           # ₹29/vehicle/mo - FASTag integration

    # Transport - Advanced
    "tyre_management": 9900,        # ₹99/vehicle/mo - Tyre lifecycle
    "tyre_rotation": 2900,          # ₹29/vehicle/mo - Rotation tracking
    "tyre_retread": 4900,           # ₹49/vehicle/mo - Retread management
    "tyre_analytics": 2900,         # ₹29/vehicle/mo - Cost analytics
    "workshop_management": 14900,   # ₹149/vehicle/mo - Workshop operations
    "spare_parts_inventory": 9900,  # ₹99/vehicle/mo - Parts inventory
    "stock_alerts": 2900,           # ₹29/vehicle/mo - Inventory alerts
    "stock_movements": 2900,        # ₹29/vehicle/mo - Stock tracking
    "incident_management": 9900,    # ₹99/vehicle/mo - Incident/SOS
    "roadside_assistance": 2900,    # ₹29/vehicle/mo - Vendor network
    "incident_timeline": 2900,      # ₹29/vehicle/mo - Timeline tracking
    "driver_scorecards": 19900,     # ₹199/vehicle/mo - Scoring engine
    "driver_safety_events": 4900,   # ₹49/vehicle/mo - Safety monitoring
    "driver_bonuses": 4900,         # ₹49/vehicle/mo - Incentive calc
    "driver_analytics": 4900,       # ₹49/vehicle/mo - Driver analytics
    "whatsapp_bot_driver": 4900,    # ₹49/vehicle/mo - WhatsApp bot
    "whatsapp_bot_vendor": 4900,    # ₹49/vehicle/mo - WhatsApp bot
    "whatsapp_bot_customer": 4900,  # ₹49/vehicle/mo - WhatsApp bot
    "ai_route_estimator": 99900,    # ₹999/company/mo - AI routing (Per Company)
    "ai_fuel_anomaly": 9900,        # ₹99/vehicle/mo - AI anomaly detection
    "ai_copilot": 149900,           # ₹1,499/company/mo - AI Copilot (Per Company)
    "eway_bill": 4900,              # ₹49/vehicle/mo - E-way bill API
    "einvoice": 4900,               # ₹49/vehicle/mo - E-invoice (IRN)
    "gstr2b_matcher": 49900,        # ₹499/company/mo - GSTR-2B matching (Per Company)
    "vahan_sarathi": 4900,          # ₹49/vehicle/mo - VAHAN/SARATHI
    "bank_payouts": 79900,          # ₹799/company/mo - RazorpayX/ICICI payouts (Per Company)
    "fastag_reconciliation": 9900,  # ₹99/vehicle/mo - Toll reconciliation
    "fuel_card_integration": 9900,  # ₹99/vehicle/mo - Fuel card APIs
    "upi_virtual_accounts": 49900,  # ₹499/company/mo - UPI VA infrastructure (Per Company)
    "settlement_review": 79900,     # ₹799/company/mo - Settlement review (Per Company)
    # KriyoCRM - Sales & CRM (Per Company)
    "lead_management": 79900,           # ₹799/company/mo - Lead management & tracking
    "contact_management": 39900,        # ₹399/company/mo - Contact management
    "opportunity_management": 59900,    # ₹599/company/mo - Opportunity & pipeline
    "pipeline_management": 49900,       # ₹499/company/mo - Pipeline visualization
    "campaign_management": 49900,       # ₹499/company/mo - Campaign & automation
    "ai_lead_discovery": 99900,         # ₹999/company/mo - AI lead discovery
    "ai_company_research": 79900,       # ₹799/company/mo - AI company research
    "ai_lead_scoring": 59900,           # ₹599/company/mo - AI lead scoring
    "ai_email_generation": 39900,       # ₹399/company/mo - AI email generation
    "ai_sales_assistant": 79900,        # ₹799/company/mo - AI sales assistant
    "email_tracking": 29900,            # ₹299/company/mo - Email tracking
    "campaign_automation": 49900,       # ₹499/company/mo - Campaign automation
    "sales_analytics": 49900,           # ₹499/company/mo - Sales analytics & reports
    "crm_integrations": 29900,          # ₹299/company/mo - CRM integrations
}

# Features priced per vehicle/month (vs per company/month)
VEHICLE_BASED_FEATURES = {
    # Core fleet (per vehicle)
    "fleet_tracking", "fleet_geofencing", "fleet_dispatch", "fleet_trips",
    "fleet_assets", "fleet_fuel", "fleet_maintenance", "fleet_documents",
    "fleet_orders", "fleet_return_loads", "fleet_docks", "fleet_exceptions",
    "fleet_portal", "fleet_notifications", "fleet_reports", "fleet_driver_app",
    "fleet_fastag",
    # Advanced fleet (per vehicle)
    "tyre_management", "tyre_rotation", "tyre_retread", "tyre_analytics",
    "workshop_management", "spare_parts_inventory", "stock_alerts", "stock_movements",
    "incident_management", "roadside_assistance", "incident_timeline",
    "driver_scorecards", "driver_safety_events", "driver_bonuses", "driver_analytics",
    "whatsapp_bot_driver", "whatsapp_bot_vendor", "whatsapp_bot_customer",
    "ai_fuel_anomaly", "eway_bill", "einvoice", "vahan_sarathi",
    "fastag_reconciliation", "fuel_card_integration",
    # DriverFinance (per vehicle)
    "fleet_driver_finance", "fleet_customer_billing", "fleet_freight_reconciliation",
}


def fleet_feature_for_path(tail):
    root = tail.strip('/').split('/', 1)[0]
    groups = {
        "fleet_tracking": {"live-locations", "gps-devices", "route-integration"},
        "fleet_geofencing": {"geofences", "geofence-events"},
        "fleet_dispatch": {"dispatch-recommendations", "dispatch-plans", "driver-schedules"},
        "fleet_trips": {"trips"}, "fleet_assets": {"vehicles", "drivers"},
        "fleet_fuel": {"fuel", "fuel-monitoring", "fastag"}, "fleet_maintenance": {"maintenance", "reliability"},
        "fleet_documents": {"vehicle-documents", "logistics-documents"},
        "fleet_orders": {"customers", "orders", "lorry-receipts"},
        "fleet_return_loads": {"return-loads", "booking-history"},
        "fleet_docks": {"docks", "dock-appointments", "detention"},
        "fleet_exceptions": {"alerts", "exceptions", "follow-ups"},
        "fleet_portal": {"shipment-links"}, "fleet_notifications": {"customer-notifications"},
        "fleet_reports": {"operational-reports", "revenue-leakage"},
        "fleet_driver_app": {"my-trips"},
        "fleet_driver_finance": {"driver-salaries", "driver-advances", "driver-pay-policies", "driver-earnings", "driver-ledger.csv", "driver-salary-adjustments"},
        "fleet_customer_billing": {"customer-invoices", "ar", "ready-to-bill"},
        "fleet_freight_reconciliation": {"freight-imports", "freight-import-rows"},
    }
    if root == 'trips' and tail.endswith(('/location', '/location-history', '/eta-history', '/refresh-route')):
        return 'fleet_tracking'
    if root == 'trips' and tail == 'trips/report':
        return 'fleet_reports'
    return next((key for key, roots in groups.items() if root in roots), None)
