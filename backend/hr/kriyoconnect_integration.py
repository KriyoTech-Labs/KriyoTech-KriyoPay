import uuid
import hashlib
import hmac
import json
import base64
import requests
from datetime import datetime, timedelta

from django.db import models
from django.conf import settings
from django.utils import timezone
from django.urls import reverse
from rest_framework import serializers
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from admin_console.totp import encrypt_secret, decrypt_secret

from .hr_permissions import KriyoHREntitlement
from .models import HREmployee, HRDepartment, HRDesignation


# ============================================================
# KRIYOCONNECT INTEGRATION MODELS
# ============================================================

from .integration_models import (KriyoConnectIntegration, KriyoConnectEmployeeSync, KriyoConnectDepartmentSync, KriyoConnectDesignationSync)

def integration_token(integration):
    token = integration.access_token
    return decrypt_secret(token) if token.startswith('fernet:') else token


class KriyoConnectIntegrationSerializer(serializers.ModelSerializer):
    """Serializer for KriyoConnectIntegration model."""
    
    class Meta:
        model = KriyoConnectIntegration
        fields = [
            'id', 'name', 'description', 'status', 'connected_at', 'disconnected_at',
            'api_base_url', 'client_id', 'client_secret', 'access_token', 'token_expires_at',
            'sync_direction', 'sync_type', 'employee_field_mapping', 
            'department_field_mapping', 'designation_field_mapping',
            'sync_schedule', 'last_sync_at', 'next_sync_at',
            'last_sync_status', 'last_sync_error',
            'last_sync_records_processed', 'last_sync_records_successful',
            'last_sync_records_failed', 'retry_enabled', 'max_retry_attempts',
            'retry_delay_minutes', 'webhook_url', 'is_active', 'is_verified',
            'verification_log', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at', 'connected_at', 'disconnected_at', 'status', 'is_verified', 'verification_log', 'last_sync_at', 'last_sync_status', 'last_sync_error', 'last_sync_records_processed', 'last_sync_records_successful', 'last_sync_records_failed']
        extra_kwargs = {'client_secret': {'write_only': True}, 'access_token': {'write_only': True}}
    
    def save(self, **kwargs):
        for field in ('client_secret', 'access_token'):
            value = self.validated_data.get(field)
            if value:
                self.validated_data[field] = encrypt_secret(value)
        return super().save(**kwargs)


class KriyoConnectEmployeeSyncSerializer(serializers.ModelSerializer):
    """Serializer for KriyoConnectEmployeeSync model."""
    
    class Meta:
        model = KriyoConnectEmployeeSync
        fields = [
            'id', 'integration', 'employee', 'sync_status', 'sync_action',
            'sync_initiated_at', 'sync_completed_at',
            'hr_data_snapshot', 'kriyoconnect_data_snapshot',
            'field_mapping_used', 'transformation_notes',
            'error_code', 'error_message', 'retry_count',
            'synced_by', 'audit_notes'
        ]
        read_only_fields = ['id', 'sync_initiated_at', 'hr_data_snapshot']


class KriyoConnectDepartmentSyncSerializer(serializers.ModelSerializer):
    """Serializer for KriyoConnectDepartmentSync model."""
    
    class Meta:
        model = KriyoConnectDepartmentSync
        fields = [
            'id', 'integration', 'department', 'sync_status', 'sync_action',
            'sync_initiated_at', 'sync_completed_at',
            'hr_data_snapshot', 'kriyoconnect_data_snapshot',
            'field_mapping_used', 'transformation_notes',
            'error_code', 'error_message', 'retry_count',
            'synced_by', 'audit_notes'
        ]
        read_only_fields = ['id', 'sync_initiated_at']


class KriyoConnectDesignationSyncSerializer(serializers.ModelSerializer):
    """Serializer for KriyoConnectDesignationSync model."""
    
    class Meta:
        model = KriyoConnectDesignationSync
        fields = [
            'id', 'integration', 'designation', 'sync_status', 'sync_action',
            'sync_initiated_at', 'sync_completed_at',
            'hr_data_snapshot', 'kriyoconnect_data_snapshot',
            'field_mapping_used', 'transformation_notes',
            'error_code', 'error_message', 'retry_count',
            'synced_by', 'audit_notes'
        ]
        read_only_fields = ['id', 'sync_initiated_at']


# ============================================================
# INTEGRATION VIEW SETS
# ============================================================

class KriyoConnectIntegrationViewSet(viewsets.ModelViewSet):
    """
    ViewSet for managing KriyoConnect integrations.
    
    Provides CRUD operations for integration configurations,
    connection testing, and sync triggering.
    """
    permission_classes = [KriyoHREntitlement]
    lookup_url_kwarg = 'integration_id'
    throttle_scope = 'kriyoconnect_integration'
    
    def get_queryset(self):
        return KriyoConnectIntegration.objects.filter(tenant=self.request.tenant)
    
    def get_serializer_class(self):
        if self.action in ['create', 'update']:
            return KriyoConnectIntegrationSerializer
        return KriyoConnectIntegrationSerializer
    
    def perform_create(self, serializer):
        serializer.save(tenant=self.request.tenant, created_by=self.request.user)
    
    @action(methods=['post'], detail=True)
    def test_connection(self, request, integration_id=None):
        """Test the API connection to KriyoConnect."""
        integration = self.get_object()
        
        # Test the API connection
        try:
            # Prepare auth headers
            headers = {}
            if integration.client_id:
                headers['Client-Id'] = integration.client_id
            if integration.access_token:
                headers['Authorization'] = f'Bearer {integration_token(integration)}'
            
            # Test the connection with a simple API call
            test_url = f"{integration.api_base_url}/api/v1/health/"
            response = requests.get(test_url, headers=headers, timeout=10)
            
            if response.status_code == 200:
                integration.status = KriyoConnectIntegration.ConnectionStatus.CONNECTED
                integration.is_verified = True
                integration.verified_at = datetime.now()
                integration.verification_log = f"Connection tested successfully at {datetime.now()}"
                integration.save(update_fields=['status', 'is_verified', 'verified_at', 'verification_log'])
                
                return Response({
                    'status': 'success',
                    'message': 'Connection tested successfully',
                    'integration': KriyoConnectIntegrationSerializer(integration).data
                })
            else:
                integration.status = KriyoConnectIntegration.ConnectionStatus.ERROR
                integration.save(update_fields=['status'])
                return Response({
                    'status': 'error',
                    'message': f'Connection failed with status code: {response.status_code}',
                    'integration': KriyoConnectIntegrationSerializer(integration).data
                }, status=400)
                
        except requests.exceptions.RequestException as e:
            integration.status = KriyoConnectIntegration.ConnectionStatus.ERROR
            integration.save(update_fields=['status'])
            return Response({
                'status': 'error',
                'message': f'Connection failed: {str(e)}',
            }, status=500)
    
    @action(methods=['post'], detail=True)
    def disconnect(self, request, integration_id=None):
        """Disconnect from KriyoConnect."""
        integration = self.get_object()
        integration.status = KriyoConnectIntegration.ConnectionStatus.DISCONNECTED
        integration.is_verified = False
        integration.disconnected_at = datetime.now()
        integration.save(update_fields=['status', 'disconnected_at'])
        
        return Response({
            'status': 'success',
            'message': 'Integration disconnected successfully',
            'integration': KriyoConnectIntegrationSerializer(integration).data
        })
    
    def _sync(self, request, kind):
        integration = self.get_object()
        if not integration.can_sync or not integration.is_active:
            return Response({'message': 'Test an active connection before syncing.'}, status=400)
        if integration.sync_direction != KriyoConnectIntegration.SyncDirection.HR_TO_KRIYOCONNECT:
            return Response({'message': 'This action requires HR to KriyoConnect sync direction.'}, status=400)

        configs = {
            'employees': (HREmployee.objects.filter(tenant=integration.tenant, status=HREmployee.Status.ACTIVE)
                          .select_related('department_ref', 'designation_ref'),
                          KriyoConnectEmployeeSync, 'employee', prepare_employee_for_kriyoconnect_sync),
            'departments': (HRDepartment.objects.filter(tenant=integration.tenant, is_active=True),
                            KriyoConnectDepartmentSync, 'department', prepare_department_for_kriyoconnect_sync),
            'designations': (HRDesignation.objects.filter(tenant=integration.tenant, is_active=True),
                             KriyoConnectDesignationSync, 'designation', prepare_designation_for_kriyoconnect_sync),
        }
        rows, record_model, field, prepare = configs[kind]
        if request.data.get('retry_failed') is True:
            from django.db.models import OuterRef, Subquery
            latest = record_model.objects.filter(integration=integration, **{field: OuterRef('pk')}).order_by('-sync_initiated_at')
            rows = rows.annotate(latest_sync_status=Subquery(latest.values('sync_status')[:1])).filter(latest_sync_status='failed')
        headers = {'Client-Id': integration.client_id}
        if integration.access_token:
            headers['Authorization'] = f'Bearer {integration_token(integration)}'
        counts = {'records_processed': 0, 'records_successful': 0, 'records_failed': 0}
        url = f"{integration.api_base_url.rstrip('/')}/api/v1/{kind}/"
        for row in rows.iterator():
            defaults = {
                'sync_action': record_model.SyncAction.UPDATE,
                'sync_status': record_model.SyncStatus.IN_PROGRESS,
                'synced_by': request.user,
                'error_message': '',
                'sync_completed_at': None,
            }
            if kind == 'employees':
                record, _ = record_model.objects.update_or_create(
                    integration=integration, employee=row, defaults=defaults
                )
            else:
                record = record_model.objects.create(integration=integration, **{field: row}, **defaults)
            payload = prepare(row)
            record.hr_data_snapshot = payload
            counts['records_processed'] += 1
            try:
                response = requests.post(url, headers=headers, json=payload, timeout=30, allow_redirects=False)
                if response.status_code not in (200, 201):
                    record.error_message = f'Remote API returned HTTP {response.status_code}.'
                    record.sync_status = record_model.SyncStatus.FAILED
                    counts['records_failed'] += 1
                else:
                    record.sync_status = record_model.SyncStatus.COMPLETED
                    counts['records_successful'] += 1
            except requests.RequestException:
                record.error_message = 'Could not reach the remote API.'
                record.sync_status = record_model.SyncStatus.FAILED
                counts['records_failed'] += 1
            record.sync_completed_at = timezone.now()
            record.save()
        integration.last_sync_at = timezone.now()
        integration.last_sync_records_processed = counts['records_processed']
        integration.last_sync_records_successful = counts['records_successful']
        integration.last_sync_records_failed = counts['records_failed']
        integration.last_sync_status = 'failed' if counts['records_failed'] else 'completed'
        integration.last_sync_error = 'Some records failed to sync.' if counts['records_failed'] else ''
        integration.save(update_fields=['last_sync_at', 'last_sync_records_processed', 'last_sync_records_successful',
                                        'last_sync_records_failed', 'last_sync_status', 'last_sync_error'])
        return Response({'message': 'Synchronization finished.', 'summary': counts})

    @action(methods=['post'], detail=True)
    def sync_employees(self, request, integration_id=None):
        return self._sync(request, 'employees')

    @action(methods=['post'], detail=True)
    def sync_departments(self, request, integration_id=None):
        return self._sync(request, 'departments')

    @action(methods=['post'], detail=True)
    def sync_designations(self, request, integration_id=None):
        return self._sync(request, 'designations')


# ============================================================
# HELPER FUNCTIONS
# ============================================================

def calculate_integration_checksum(data):
    """
    Calculate SHA256 checksum for integration payload.
    Used for webhook signature verification and data integrity.
    """
    if isinstance(data, str):
        data = data.encode('utf-8')
    return hashlib.sha256(data).hexdigest()


def verify_webhook_signature(request_body, signature_header, secret):
    """
    Verify webhook signature from KriyoConnect.
    Ensures the webhook request genuinely comes from KriyoConnect.
    """
    if not secret:
        return False
    
    # Calculate expected signature
    expected = hmac.new(
        secret.encode('utf-8'),
        request_body,
        hashlib.sha256
    ).hexdigest()
    
    # Compare with provided signature
    return hmac.compare_digest(expected, signature_header)


def prepare_employee_for_kriyoconnect_sync(employee):
    """
    Prepare an HR employee record for synchronization to KriyoConnect.
    This is the data that would be sent via the REST API.
    
    Returns a dict with only the fields that are mapped and allowed for sharing.
    """
    # Base employee data
    employee_data = {
        'employee_id': employee.employee_code,
        'first_name': employee.first_name,
        'last_name': employee.last_name,
        'email': employee.work_email,
        'department': employee.department_ref.name if employee.department_ref else '',
        'designation': employee.designation_ref.name if employee.designation_ref else '',
        'hire_date': employee.joining_date.strftime('%Y-%m-%d') if employee.joining_date else '',
        'employment_status': employee.status,
        'phone': employee.phone,
    }
    
    # Apply field mapping would happen here
    # ... mapping logic would filter and transform fields
    
    return employee_data


def prepare_department_for_kriyoconnect_sync(department):
    """Prepare a HR department record for synchronization to KriyoConnect."""
    return {
        'department_id': str(department.id),
        'department_name': department.name,
    }


def prepare_designation_for_kriyoconnect_sync(designation):
    """Prepare a HR designation record for synchronization to KriyoConnect."""
    return {
        'designation_id': str(designation.id),
        'designation_name': designation.name,
    }


# ============================================================
# EXPORT FOR REGISTRY
# ============================================================

__all__ = [
    'KriyoConnectIntegration',
    'KriyoConnectEmployeeSync',
    'KriyoConnectDepartmentSync',
    'KriyoConnectDesignationSync',
    'KriyoConnectIntegrationSerializer',
    'KriyoConnectEmployeeSyncSerializer',
    'KriyoConnectDepartmentSyncSerializer',
    'KriyoConnectDesignationSyncSerializer',
    'calculate_integration_checksum',
    'verify_webhook_signature',
    'prepare_employee_for_kriyoconnect_sync',
    'prepare_department_for_kriyoconnect_sync',
    'prepare_designation_for_kriyoconnect_sync',
]


# ============================================================
# URL ROUTING (to be added to hr/urls.py)
# ============================================================

# The following endpoints should be added to hr/urls.py:
#
# path('integrations', KriyoConnectIntegrationViewSet.as_view({'get': 'list', 'post': 'create'}), name='kriyoconnect-integrations'),
# path('integrations/<uuid:integration_id>', KriyoConnectIntegrationViewSet.as_view({
#     'get': 'retrieve', 
#     'put': 'update', 
#     'patch': 'partial_update',
#     'delete': 'destroy'
# }), name='kriyoconnect-integration-detail'),
# path('integrations/<uuid:integration_id>/test-connection', KriyoConnectIntegrationViewSet.as_view({'post': 'test_connection'}), name='kriyoconnect-test-connection'),
# path('integrations/<uuid:integration_id>/disconnect', KriyoConnectIntegrationViewSet.as_view({'post': 'disconnect'}), name='kriyoconnect-disconnect'),
# path('integrations/<uuid:integration_id>/sync-employees', KriyoConnectIntegrationViewSet.as_view({'post': 'sync_employees'}), name='kriyoconnect-sync-employees'),
# path('integrations/<uuid:integration_id>/sync-departments', KriyoConnectIntegrationViewSet.as_view({'post': 'sync_departments'}), name='kriyoconnect-sync-departments'),
# path('integrations/<uuid:integration_id>/sync-designations', KriyoConnectIntegrationViewSet.as_view({'post': 'sync-designations'}), name='kriyoconnect-sync-designations'),


# ============================================================
# EXAMPLE FIELD MAPPINGS
# ============================================================

# Example employee field mapping:
# {
#     "employee_code": "employee_id",
#     "first_name": "first_name",
#     "last_name": "last_name",
#     "work_email": "email",
#     "phone": "phone",
#     "department_name": "department",
#     "designation_name": "designation",
#     "joining_date": "hire_date",
#     "status": "employment_status"
# }

# Example department field mapping:
# {
#     "id": "department_id",
#     "name": "department_name"
# }

# Example designation field mapping:
# {
#     "id": "designation_id",
#     "name": "designation_name"
# }

# ============================================================
# EXPORT FOR REGISTRY
# ============================================================

__all__ = [
    'KriyoConnectIntegration',
    'KriyoConnectEmployeeSync',
    'KriyoConnectDepartmentSync',
    'KriyoConnectDesignationSync',
    'KriyoConnectIntegrationSerializer',
    'KriyoConnectEmployeeSyncSerializer',
    'KriyoConnectDepartmentSyncSerializer',
    'KriyoConnectDesignationSyncSerializer',
    'calculate_integration_checksum',
    'verify_webhook_signature',
    'prepare_employee_for_kriyoconnect_sync',
    'prepare_department_for_kriyoconnect_sync',
    'prepare_designation_for_kriyoconnect_sync',
]
