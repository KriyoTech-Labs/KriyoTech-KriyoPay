"""Check invoice and contract state."""
import os
import sys
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

import django
django.setup()

from contracts.models import Contract
from tenants.models import Tenant
from invoices.models import Invoice
from vendors.models import Vendor

invoice_count = Invoice.objects.count()
print(f"Total invoices in system: {invoice_count}")

vendor_count = Vendor.objects.count()
print(f"Total vendors in system: {vendor_count}")

contract_count = Contract.objects.count()
print(f"Total contracts in system: {contract_count}")

if vendor_count > 0:
    for v in Vendor.objects.all()[:5]:
        print(f"  Vendor: {v.name} (code: {v.code})")

if invoice_count > 0:
    for inv in Invoice.objects.all()[:5]:
        print(f"  Invoice: {inv.invoice_number}, Vendor: {inv.vendor.name if inv.vendor else 'None'}, Amount: {inv.amount}, Status: {inv.status}")

if contract_count > 0:
    for c in Contract.objects.all()[:3]:
        print(f"  Contract: {c.contract_number}, Counterparty: '{c.counterparty}', Vendor: {c.vendor.name if c.vendor else 'None'}")