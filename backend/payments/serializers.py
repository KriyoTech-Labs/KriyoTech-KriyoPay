from rest_framework import serializers
from .models import Payment, PaymentAllocation, CreditDebitNote
from invoices.models import Invoice
from vendors.models import Vendor
from config.branch_scope import scope_to_selected_branch, selected_branch_ids
from settlements.models import SourceAccount
from decimal import Decimal

from rest_framework import serializers

from invoices.models import Invoice
from vendors.models import Vendor

from .models import CreditDebitNote, Payment, PaymentAllocation


class PaymentAllocationSerializer(serializers.ModelSerializer):
    amount = serializers.DecimalField(max_digits=18, decimal_places=2, min_value=Decimal('0.01'))

    class Meta:
        model = PaymentAllocation
        exclude = ["tenant", "payment"]
        read_only_fields = ["branch"]

class PaymentSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source='vendor.name', read_only=True, default='')
    allocations = PaymentAllocationSerializer(many=True, required=True, allow_empty=False)
    amount = serializers.DecimalField(max_digits=18, decimal_places=2, min_value=Decimal('0.01'))

    class Meta:
        model = Payment
        exclude = ["tenant", "created_by", "cancelled_at"]
        read_only_fields = ["id", "created_at", "branch", "currency", "provenance_note"]
        extra_kwargs = {"idempotency_key": {"write_only": True, "required": False}}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        request = self.context.get("request")
        tenant = getattr(request, "tenant", None)
        self.fields["vendor"].queryset = Vendor.objects.filter(tenant=tenant) if tenant else Vendor.objects.none()
        invoices = Invoice.objects.filter(tenant=tenant) if tenant else Invoice.objects.none()
        self.fields["allocations"].child.fields["invoice"].queryset = scope_to_selected_branch(invoices, request) if tenant else invoices
        accounts = SourceAccount.objects.filter(tenant=tenant, scope="TENANT", kind="BANK", active=True, currency="INR") if tenant else SourceAccount.objects.none()
        branches = selected_branch_ids(request) if tenant else None
        if branches is not None:
            accounts = accounts.filter(branch_dedicated=True, branch_id__in=branches)
        self.fields["source_account"].queryset = accounts

class CreditDebitNoteSerializer(serializers.ModelSerializer):
    class Meta:
        model = CreditDebitNote
        exclude = ["tenant", "created_by", "approved_by", "approved_at"]
        read_only_fields = ["id", "status", "created_at", "branch"]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        request = self.context.get("request")
        tenant = getattr(request, "tenant", None)
        from procurement.models import GRN
        invoices = Invoice.objects.filter(tenant=tenant) if tenant else Invoice.objects.none()
        grns = GRN.objects.filter(tenant=tenant) if tenant else GRN.objects.none()
        if tenant:
            invoices = scope_to_selected_branch(invoices, request)
            grns = scope_to_selected_branch(grns, request)
        self.fields["invoice"].queryset = invoices
        self.fields["grn"].queryset = grns
