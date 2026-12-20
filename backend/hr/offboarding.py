from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.models import AuditLog
from .hr_permissions import KriyoHREntitlement
from .models import HREmployee, HROffboardingPlan


DEFAULT_TASKS = (
    'Review resignation and last working day',
    'Complete knowledge transfer',
    'Return company assets',
    'Review account and system access',
    'Review outstanding dues and settlement',
    'Complete exit interview',
)


class OffboardingTaskSerializer(serializers.Serializer):
    label = serializers.CharField(max_length=200)
    done = serializers.BooleanField(default=False)


class OffboardingWriteSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField(required=False)
    resignation_date = serializers.DateField(required=False, allow_null=True)
    last_working_day = serializers.DateField(required=False, allow_null=True)
    checklist = OffboardingTaskSerializer(many=True, min_length=1, max_length=50, required=False)
    status = serializers.ChoiceField(choices=HROffboardingPlan.Status.choices, required=False)
    exit_interview_notes = serializers.CharField(required=False, allow_blank=True, max_length=10000)

    def validate(self, attrs):
        instance = self.instance
        if instance and instance.status == HROffboardingPlan.Status.COMPLETED:
            raise serializers.ValidationError('Completed offboarding plans cannot be edited.')
        if not instance and 'employee_id' not in attrs:
            raise serializers.ValidationError({'employee_id': 'Select an employee.'})
        if instance and 'employee_id' in attrs and attrs['employee_id'] != instance.employee_id:
            raise serializers.ValidationError({'employee_id': 'The employee cannot be changed.'})
        resignation = attrs.get('resignation_date', getattr(instance, 'resignation_date', None))
        last_day = attrs.get('last_working_day', getattr(instance, 'last_working_day', None))
        if resignation and last_day and last_day < resignation:
            raise serializers.ValidationError({'last_working_day': 'Last working day must follow the resignation date.'})
        tasks = attrs.get('checklist', getattr(instance, 'checklist', None))
        status = attrs.get('status', getattr(instance, 'status', HROffboardingPlan.Status.INITIATED))
        if status == HROffboardingPlan.Status.COMPLETED and (not last_day or not tasks or not all(task['done'] for task in tasks)):
            raise serializers.ValidationError({'status': 'Set the last working day and complete all tasks first.'})
        return attrs


class OffboardingReadSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.SerializerMethodField()

    class Meta:
        model = HROffboardingPlan
        fields = ['id', 'employee_id', 'employee_name', 'resignation_date', 'last_working_day',
                  'checklist', 'status', 'exit_interview_notes', 'completed_at', 'created_at', 'updated_at']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()


def audit_plan(request, action, plan, fields):
    AuditLog.objects.create(tenant=request.tenant, actor=request.user, action=action,
        object_type='HROffboardingPlan', object_id=str(plan.pk), metadata={'changed_fields': list(fields)})


class OffboardingCollection(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request):
        rows = HROffboardingPlan.objects.filter(tenant=request.tenant).select_related('employee')
        return Response(OffboardingReadSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        serializer = OffboardingWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        employee = get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant,
            pk=values.pop('employee_id'), status__in=[HREmployee.Status.ACTIVE, HREmployee.Status.ON_LEAVE])
        if HROffboardingPlan.objects.filter(tenant=request.tenant, employee=employee).exclude(status=HROffboardingPlan.Status.COMPLETED).exists():
            return Response({'error': 'An open offboarding plan already exists for this employee.'}, status=409)
        if values.get('status') == HROffboardingPlan.Status.COMPLETED:
            return Response({'error': 'Create the plan before completing it.'}, status=400)
        values.setdefault('checklist', [{'label': label, 'done': False} for label in DEFAULT_TASKS])
        plan = HROffboardingPlan.objects.create(tenant=request.tenant, employee=employee, created_by=request.user, **values)
        audit_plan(request, 'HR_OFFBOARDING_CREATED', plan, values.keys())
        from .workflow_actions import schedule_hr_event
        schedule_hr_event(request.tenant.pk, 'offboarding_start', plan.pk, employee.pk, request.user.pk)
        return Response(OffboardingReadSerializer(plan).data, status=201)


class OffboardingDetail(APIView):
    permission_classes = [KriyoHREntitlement]

    @transaction.atomic
    def patch(self, request, plan_id):
        plan = get_object_or_404(HROffboardingPlan.objects.select_for_update(), tenant=request.tenant, pk=plan_id)
        serializer = OffboardingWriteSerializer(plan, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        values.pop('employee_id', None)
        for field, value in values.items():
            setattr(plan, field, value)
        if plan.status == HROffboardingPlan.Status.COMPLETED:
            plan.completed_at = timezone.now()
        plan.save()
        audit_plan(request, 'HR_OFFBOARDING_UPDATED', plan, values.keys())
        return Response(OffboardingReadSerializer(plan).data)
