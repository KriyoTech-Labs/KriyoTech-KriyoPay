from urllib.parse import urlsplit


FINANCE = {"OWNER", "FINANCE", "AUDITOR"}
INVOICE_READERS = FINANCE | {"APPROVER", "PURCHASE", "STORE"}
FLEET_STAFF = FINANCE | {"FLEET", "APPROVER"}
PATH_ALIASES = {"/needs-attention": "/attention", "/integrations/gmail": "/integrations"}

# Notification producers attach an application route. Check its current
# permissions because the user's role or plan can change after delivery.
DESTINATION_ACCESS = {
    "/": (None, None),
    "/attention": (None, None),
    "/notifications": (None, None),
    "/approvals": ("approval_workflow", FINANCE | {"APPROVER"}),
    "/invoices": ("invoice_upload", INVOICE_READERS),
    "/exceptions": ("invoice_upload", INVOICE_READERS),
    "/payments": ("payment_tracking", FINANCE),
    "/bank-reconciliation": ("payment_tracking", FINANCE),
    "/integrations": ("api_access", {"OWNER", "FINANCE"}),
    "/fleet": ("fleet_management", None),
    "/fleet/orders": ("fleet_orders", None),
    "/fleet/exception-center": ("fleet_exceptions", FLEET_STAFF - {"AUDITOR"}),
    "/fleet/alerts": ("fleet_exceptions", FLEET_STAFF),
    "/fleet/live-tracking": ("fleet_tracking", FLEET_STAFF - {"AUDITOR"}),
    "/fleet/reliability": ("fleet_maintenance", FLEET_STAFF - {"AUDITOR"}),
    "/fleet/driver-salaries": ("fleet_driver_finance", FINANCE | {"FLEET"}),
}
HR_DESTINATION_ROLES = {
    "/hr/leave": {"OWNER", "HR", "EMPLOYEE"},
    "/hr/attendance": {"OWNER", "HR", "EMPLOYEE"},
    "/hr/overtime": {"OWNER", "HR", "EMPLOYEE"},
    "/hr/timesheets": {"OWNER", "HR", "EMPLOYEE"},
    "/hr/reimbursements": {"OWNER", "HR", "EMPLOYEE"},
}
DIGEST_ITEMS = {
    "invoice_review": ("Invoice review", "/invoices"),
    "approvals": ("Approvals", "/approvals"),
    "overdue_invoices": ("Overdue invoices", "/payments"),
    "exceptions": ("Exceptions", "/exceptions"),
    "bank_rows": ("Bank rows", "/bank-reconciliation"),
    "fleet_followups": ("Fleet follow-ups", "/fleet/alerts"),
}


def visible_notification_payload(value, role, features, *, preview, kriyohr_enabled=False):
    if not isinstance(value, dict):
        return None
    raw_path = value.get("link") or "/notifications"
    if (not isinstance(raw_path, str) or not raw_path.startswith("/") or raw_path.startswith("//")
            or "\\" in raw_path or any(ord(char) < 32 for char in raw_path)):
        return None
    link = urlsplit(raw_path)
    if link.scheme or link.netloc:
        return None
    path = PATH_ALIASES.get(link.path, link.path)

    def allowed(destination):
        if destination in HR_DESTINATION_ROLES:
            return kriyohr_enabled and role in HR_DESTINATION_ROLES[destination]
        if destination not in DESTINATION_ACCESS:
            return False
        feature, roles = DESTINATION_ACCESS[destination]
        return (roles is None or role in roles) and (feature is None or features.get(feature, {}).get("enabled") is True)

    if not allowed(path):
        return None

    payload = dict(value)
    payload["link"] = link._replace(path=path).geturl()
    if value.get("category") == "daily_digest":
        counts = value.get("counts")
        if not isinstance(counts, dict):
            return None
        permitted = {key: counts[key] for key, (_, destination) in DIGEST_ITEMS.items()
                     if isinstance(counts.get(key), int) and counts[key] > 0 and allowed(destination)}
        if not permitted:
            return None
        payload["counts"] = permitted
        payload["body"] = " · ".join(f"{DIGEST_ITEMS[key][0]}: {count}" for key, count in permitted.items())
    if preview:
        return {key: payload[key] for key in ("title", "body", "category", "priority", "link")
                if isinstance(payload.get(key), str)}
    return payload
