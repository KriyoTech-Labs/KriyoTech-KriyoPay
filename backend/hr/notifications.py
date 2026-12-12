from accounts.models import Membership
from notifications.models import Notification, NotificationPreference


def _notify(tenant, user, title, body, link):
    preference = NotificationPreference.objects.filter(tenant=tenant, user=user).first()
    if preference and preference.preferences.get('hr', True) is False:
        return
    Notification.objects.create(
        tenant=tenant,
        recipient=user,
        channel='IN_APP',
        status='UNREAD',
        payload={'title': title, 'body': body, 'link': link, 'category': 'hr'},
    )


def notify_hr_reviewers(tenant, employee, title, body, link):
    """Notify the employee's same-workspace manager and HR/owner reviewers."""
    memberships = Membership.objects.filter(
        tenant=tenant,
        is_active=True,
        role__in=[Membership.Role.OWNER, Membership.Role.HR],
    ).select_related('user')
    recipients = {membership.user_id: membership.user for membership in memberships}
    manager = getattr(employee, 'manager', None)
    if manager and manager.user_id:
        membership = Membership.objects.filter(
            tenant=tenant, user_id=manager.user_id, is_active=True,
        ).select_related('user').first()
        if membership:
            recipients[membership.user_id] = membership.user
    for user in recipients.values():
        _notify(tenant, user, title, body, link)


def notify_hr_employee(employee, title, body, link):
    if employee.user_id:
        _notify(employee.tenant, employee.user, title, body, link)
