from django.contrib import admin

from hr.models import (
    HREmployee, HRLeaveType, HRLeaveRequest, HRAttendance, HRShift,
    HRPayrollRun, HRPayrollStatement, HRPayrollComponent, HRLeaveBalance,
    HRReimbursementClaim, HRFormTemplate, HRCertification, HRGoal,
    HRKPI, HRSurvey, HRSurveyQuestion, HRShiftSwapRequest,
    HRHalfDayRequest, HRLeaveEncashment
)

# Register all models with basic admin
admin.site.register(HREmployee)
admin.site.register(HRLeaveType)
admin.site.register(HRLeaveRequest)
admin.site.register(HRAttendance)
admin.site.register(HRShift)
admin.site.register(HRPayrollRun)
admin.site.register(HRPayrollStatement)
admin.site.register(HRPayrollComponent)
admin.site.register(HRLeaveBalance)
admin.site.register(HRReimbursementClaim)
admin.site.register(HRFormTemplate)
admin.site.register(HRCertification)
admin.site.register(HRGoal)
admin.site.register(HRKPI)
admin.site.register(HRSurvey)
admin.site.register(HRSurveyQuestion)
admin.site.register(HRShiftSwapRequest)
admin.site.register(HRHalfDayRequest)
admin.site.register(HRLeaveEncashment)

# Set site header and title
admin.site.site_header = 'KriyoTech HR Administration'
admin.site.site_title = 'KriyoTech HR Admin'
admin.site.index_title = 'HR Administration Dashboard'