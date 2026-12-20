from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from .hr_permissions import KriyoHRLeaveAccess
from .models import HRLeaveBalance, HRAttendance, HRPayrollStatement
from admin_console.services import entitlements_for
from audit.models import AuditLog


class HRVoiceQuery(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def post(self, request):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'detail': 'A linked employee profile is required.'}, status=403)
        query = str(request.data.get('query', '')).strip().lower().rstrip('?.!')
        features = entitlements_for(request.tenant)['features']
        if query in {'my attendance', 'check my attendance', 'attendance'}:
            if not features.get('attendance_tracking', {}).get('enabled'):
                return Response({'detail': 'Attendance access is disabled.'}, status=403)
            row = HRAttendance.objects.filter(tenant=request.tenant, employee=employee,
                                             attendance_date=timezone.localdate()).first()
            return Response({'text': f"Today: {row.get_status_display()}." if row else 'No attendance record for today.'})
        if query in {'my payslip', 'latest payslip', 'check my payslip'}:
            if not features.get('payroll_processing', {}).get('enabled'):
                return Response({'detail': 'Payroll access is disabled.'}, status=403)
            row = HRPayrollStatement.objects.filter(tenant=request.tenant, employee=employee,
                payroll_run__status__in=['COMPLETED', 'LOCKED']).select_related('payroll_run').order_by(
                '-payroll_run__period_year', '-payroll_run__period_month').first()
            if not row:
                return Response({'text': 'No completed payslip is available.'})
            AuditLog.objects.create(tenant=request.tenant, actor=request.user, action='HR_PAYROLL_STATEMENT_VIEWED',
                object_type='HRPayrollStatement', object_id=str(row.pk), metadata={})
            run = row.payroll_run
            return Response({'text': f'Net pay for {run.period_month}/{run.period_year}: {run.currency} {row.net_pay}.'})
        if query in {'request leave', 'apply for leave'}:
            if not features.get('leave_management', {}).get('enabled'):
                return Response({'detail': 'Leave access is disabled.'}, status=403)
            return Response({'intent': 'request_leave', 'text': 'Enter the dates and leave type to submit your request.'})
        if query not in {'leave balance', 'my leave balance', 'check my leave balance'}:
            return Response({'text': 'Try my leave balance, my attendance, my payslip or request leave.'})
        if not features.get('leave_management', {}).get('enabled'):
            return Response({'detail': 'Leave access is disabled.'}, status=403)
        balances = HRLeaveBalance.objects.filter(
            tenant=request.tenant, employee=employee, year=timezone.localdate().year
        ).select_related('leave_type')
        parts = [
            f'{row.leave_type.name}: {row.granted_days - row.used_days} days available'
            for row in balances
        ]
        return Response({'text': '; '.join(parts) if parts else 'No leave balances are configured for this year.'})
