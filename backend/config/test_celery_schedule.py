from admin_console.tasks import maintain_billing_webhooks, maintain_invitation_deliveries
from config.celery import app
from fleet.tasks import prepare_maintenance_work_orders, prepare_pending_transport_drafts
from invoices.tasks import maintain_invoice_workflows
from phase3.tasks import deliver_webhooks


def test_erp_schedule_uses_registered_task_names():
    tasks = {
        "webhook-delivery": deliver_webhooks,
        "fleet-invoice-draft-recovery": prepare_pending_transport_drafts,
        "fleet-maintenance-work-orders": prepare_maintenance_work_orders,
    }
    for name, task in tasks.items():
        scheduled_name = app.conf.beat_schedule[name]["task"]
        assert scheduled_name == task.name, name
        assert scheduled_name in app.tasks, name


def test_recovery_jobs_are_scheduled_every_minute():
    recovery_tasks = {
        "billing-webhook-recovery": maintain_billing_webhooks,
        "invitation-delivery-recovery": maintain_invitation_deliveries,
        "invoice-workflow-maintenance": maintain_invoice_workflows,
    }
    for name, task in recovery_tasks.items():
        entry = app.conf.beat_schedule[name]
        assert entry["task"] == task.name, name
        assert entry["task"] in app.tasks, name
        assert entry["schedule"] == 60.0, name
