from django.db import migrations


def update_kriyohr_catalog(apps, schema_editor):
    Price = apps.get_model('admin_console', 'KriyoHRPrice')
    core = ['employee_management', 'attendance_tracking', 'leave_management', 'payroll_processing', 'hr_reports', 'employee_self_service']
    growth = core + ['onboarding', 'offboarding', 'compensation_management', 'performance_review']
    plans = [
        {'code': 'starter', 'name': 'Starter', 'description': 'Core HR for teams up to 500 employees; ₹1,499/month includes 25 employees, then ₹45 per additional employee. Support reply in 1 business day.', 'max_employees': 500, 'active': True, 'included_features': core, 'monthly_base': 149900, 'included_employees': 25, 'additional_employee_price': 4500, 'monthly_price': 149900, 'quarterly_price': 449700, 'semi_annual_price': 899400, 'annual_price': 1499000},
        {'code': 'growth', 'name': 'Growth', 'description': 'Expanded HR operations for teams up to 500; ₹2,999/month includes 25 employees, then ₹75 per additional employee. Support reply in 8 hours.', 'max_employees': 500, 'active': True, 'included_features': growth, 'monthly_base': 299900, 'included_employees': 25, 'additional_employee_price': 7500, 'monthly_price': 299900, 'quarterly_price': 899700, 'semi_annual_price': 1799400, 'annual_price': 2999000},
        {'code': 'pro', 'name': 'Pro', 'description': 'Complete HR suite and KriyoConnect integration for teams up to 500; ₹4,999/month includes 25 employees, then ₹110 per additional employee. Support reply in 4 hours.', 'max_employees': 500, 'active': True, 'included_features': growth + ['recruitment_management'], 'monthly_base': 499900, 'included_employees': 25, 'additional_employee_price': 11000, 'monthly_price': 499900, 'quarterly_price': 1499700, 'semi_annual_price': 2999400, 'annual_price': 4999000},
    ]
    for price in Price.objects.all().iterator():
        price.plan_catalog = plans
        price.revision += 1
        price.save(update_fields=['plan_catalog', 'revision'])


class Migration(migrations.Migration):
    dependencies = [('admin_console', '0034_reconcile_kriyohr_feature_catalog')]
    operations = [migrations.RunPython(update_kriyohr_catalog, migrations.RunPython.noop)]
