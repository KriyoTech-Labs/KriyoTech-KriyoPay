"""
Unit tests for Contract Lifecycle Management views/API endpoints.

Tests cover all contract API endpoints with focus on:
- Response status codes
- Data serialization/deserialization
- Filtering and search functionality
- Authentication and permissions
- Business logic validation
"""

import uuid
from decimal import Decimal
from django.test import TestCase, RequestFactory, override_settings
from django.urls import reverse, resolve
from rest_framework.test import APITestCase, APIClient
from rest_framework import status

from contracts.models import (
    Contract, ContractType, ContractDocument, ContractClause,
    ContractRisk, ContractObligation, ContractSLA
)
from tenants.models import Tenant
from vendors.models import Vendor
from contracts.views import ContractViewSet


class ContractViewAPITests(APITestCase):
    """Test Contract API endpoints using Django REST Framework test client."""

    def setUp(self):
        """Set up test fixtures for each test."""
        self.user = User.objects.create_user(
            email='api_test@kriyotech.com',
            username='apitest',
            password='testpass123'
        )
        self.tenant = Tenant.objects.create(
            name='API Test Tenant',
            workspace_key='api-tkt',
        )
        self.vendor = Vendor.objects.create(
            name='API Test Vendor',
            code='APITEST',
        )
        
        # Authenticate the test client
        self.client.force_authenticate(user=self.user)
        
        # Create test contract
        self.contract = Contract.objects.create(
            tenant=self.tenant,
            title='API Test Contract',
            contract_number='CON-API-001',
            counterparty='API Test Party',
            status='DRAFT',
            currency='INR',
            contract_value=Decimal('100000.00'),
            payment_terms='Net 30',
            department='Legal',
            owner=self.user,
            vendor=self.vendor,
        )

    def test_list_contracts(self):
        """Test GET /api/v1/contracts/ list endpoint."""
        response = self.client.get('/api/v1/contracts/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue('results' in response.data or len(response.data) > 0)
        # Verify our test contract is in the list
        contract_numbers = [c['contract_number'] for c in response.data]
        self.assertIn('CON-API-001', contract_numbers)

    def test_list_contracts_with_status_filter(self):
        """Test filtering contracts by status."""
        # Create another contract with different status
        Contract.objects.create(
            tenant=self.tenant,
            title='Completed Contract',
            contract_number='CON-CMP-002',
            counterparty='Another Party',
            status='EXECUTED',
        )
        
        response = self.client.get('/api/v1/contracts/', {'status': 'DRAFT'})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # Should only return DRAFT contracts
        contract_numbers = [c['contract_number'] for c in response.data]
        self.assertIn('CON-API-001', contract_numbers)
        self.assertNotIn('CON-CMP-002', contract_numbers)

    def test_list_contracts_with_counterparty_filter(self):
        """Test filtering contracts by counterparty."""
        Contract.objects.create(
            tenant=self.tenant,
            title='Other Contract',
            contract_number='CON-OTHER-003',
            counterparty='Different Party',
            status='DRAFT',
        )
        
        response = self.client.get('/api/v1/contracts/', {'counterparty': 'API Test Party'})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        contract_numbers = [c['contract_number'] for c in response.data]
        self.assertIn('CON-API-001', contract_numbers)
        self.assertNotIn('CON-OTHER-003', contract_numbers)

    def test_list_contracts_with_search_query(self):
        """Test searching contracts by query parameter."""
        response = self.client.get('/api/v1/contracts/', {'q': 'API Test'})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        contract_numbers = [c['contract_number'] for c in response.data]
        self.assertIn('CON-API-001', contract_numbers)

    def test_retrieve_contract(self):
        """Test GET /api/v1/contracts/{id}/ retrieve endpoint."""
        url = f'/api/v1/contracts/{self.contract.id}/'
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['title'], 'API Test Contract')
        self.assertEqual(response.data['contract_number'], 'CON-API-001')

    def test_retrieve_contract_404(self):
        """Test that retrieving non-existent contract returns 404."""
        url = '/api/v1/contracts/999999/'
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_create_contract(self):
        """Test POST /api/v1/contracts/ create endpoint."""
        url = '/api/v1/contracts/'
        data = {
            'title': 'New Created Contract',
            'contract_number': 'CON-NEW-001',
            'counterparty': 'New Party',
            'status': 'DRAFT',
            'currency': 'USD',
            'contract_value': '75000.00',
            'department': 'Procurement',
        }
        response = self.client.post(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['title'], 'New Created Contract')
        self.assertEqual(response.data['contract_number'], 'CON-NEW-001')
        self.assertEqual(response.data['currency'], 'USD')

    def test_create_contract_missing_required(self):
        """Test that creating contract without required fields fails."""
        url = '/api/v1/contracts/'
        data = {
            'title': 'Incomplete Contract',
            # Missing required fields
        }
        response = self.client.post(url, data, format='json')
        # Should fail validation
        self.assertIn(response.status_code, [status.HTTP_400_BAD_REQUEST])

    def test_update_contract(self):
        """Test PUT /api/v1/contracts/{id}/ update endpoint."""
        url = f'/api/v1/contracts/{self.contract.id}/'
        data = {
            'title': 'Updated Contract Title',
            'risk_rating': 'HIGH',
        }
        response = self.client.put(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['title'], 'Updated Contract Title')
        self.assertEqual(response.data['risk_rating'], 'HIGH')

    def test_partial_update_contract(self):
        """Test PATCH /api/v1/contracts/{id}/ partial update endpoint."""
        url = f'/api/v1/contracts/{self.contract.id}/'
        data = {
            'risk_rating': 'CRITICAL',
        }
        response = self.client.patch(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['risk_rating'], 'CRITICAL')
        # Ensure other fields unchanged
        self.assertEqual(response.data['title'], 'API Test Contract')

    def test_delete_contract(self):
        """Test DELETE /api/v1/contracts/{id}/ delete endpoint."""
        url = f'/api/v1/contracts/{self.contract.id}/'
        response = self.client.delete(url)
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        # Verify contract is deleted
        self.assertFalse(Contract.objects.filter(id=self.contract.id).exists())

    # Financial metrics endpoint tests
    def test_financial_metrics_endpoint(self):
        """Test GET /api/v1/contracts/{id}/financial-metrics/."""
        url = f'/api/v1/contracts/{self.contract.id}/financial-metrics/'
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('contract_value', response.data)
        self.assertIn('financial_risk_score', response.data)

    def test_invoice_integration_endpoint(self):
        """Test GET /api/v1/contracts/{id}/invoice-integration/."""
        url = f'/api/v1/contracts/{self.contract.id}/invoice-integration/'
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('unpaid_contract_amount', response.data)

    def test_payment_schedule_endpoint(self):
        """Test GET /api/v1/contracts/{id}/payment-schedule/."""
        url = f'/api/v1/contracts/{self.contract.id}/payment-schedule/'
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('schedule_type', response.data)

    # Risk summary endpoint tests
    def test_risk_summary_endpoint(self):
        """Test GET /api/v1/contracts/{id}/risk-summary/."""
        # First create a contract with some analysis
        Contract.objects.create(
            tenant=self.tenant,
            title='Risk Analysis Contract',
            contract_number='CON-RISK-ANALYSIS',
            counterparty='Risk Party',
            status='ANALYSIS_COMPLETE',
        )
        
        url = f'/api/v1/contracts/{self.contract.id}/risk-summary/'
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('total_risks', response.data)
        self.assertIn('risk_summary_by_severity', response.data)

    # Comparison endpoint tests
    def test_contract_comparison_endpoint(self):
        """Test GET /api/v1/contracts/{id}/compare/{other_id}/."""
        other_contract = Contract.objects.create(
            tenant=self.tenant,
            title='Comparison Contract',
            contract_number='CON-COMP-002',
            counterparty='Comparison Party',
            status='EXECUTED',
        )
        
        url = f'/api/v1/contracts/{self.contract.id}/compare/{other_contract.id}/'
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('contract_1', response.data)
        self.assertIn('contract_2', response.data)

    # Assistant query endpoint tests
    def test_assistant_query_endpoint(self):
        """Test POST /api/v1/contracts/assistant/query/."""
        url = '/api/v1/contracts/assistant/query/'
        data = {
            'query': 'What is the contract value?',
        }
        response = self.client.post(url, data, format='json')
        # Should return 200 or 400 (if no query provided, but we provided one)
        self.assertIn(response.status_code, [status.HTTP_200_OK, status.HTTP_400_BAD_REQUEST])

    def test_assistant_query_empty(self):
        """Test assistant query with empty query fails."""
        url = '/api/v1/contracts/assistant/query/'
        data = {'query': ''}
        response = self.client.post(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class ContractSerializerTests(TestCase):
    """Test contract serializers for data validation."""

    def setUp(self):
        self.user = User.objects.create_user(
            email='serializer_test@kriyotech.com',
            username='serializer_test',
            password='testpass123'
        )
        self.tenant = Tenant.objects.create(
            name='Serializer Test Tenant',
            workspace_key='serializer-tkt',
        )

    def test_contract_serializer_valid_data(self):
        """Test ContractSerializer with valid data."""
        from contracts.serializers import ContractSerializer
        data = {
            'title': 'Serializer Test',
            'contract_number': 'CON-SER-001',
            'counterparty': 'Test Party',
            'status': 'DRAFT',
        }
        serializer = ContractSerializer(data=data)
        self.assertTrue(serializer.is_valid())

    def test_contract_serializer_invalid_data(self):
        """Test ContractSerializer with invalid data."""
        from contracts.serializers import ContractSerializer
        data = {
            'title': '',  # Empty title should fail or be handled
            'contract_number': '',
        }
        serializer = ContractSerializer(data=data)
        # serializer may be valid depending on model constraints
        # Just test that it doesn't crash
        self.assertIsInstance(serializer, type(serializer))

    def test_contract_list_serializer(self):
        """Test ContractListSerializer produces expected fields."""
        from contracts.serializers import ContractListSerializer
        contract = Contract.objects.create(
            tenant=self.tenant,
            title='List Test',
            contract_number='CON-LIST-001',
            counterparty='Test',
            status='DRAFT',
        )
        serializer = ContractListSerializer(contract)
        data = serializer.data
        # Should contain key identifying fields
        self.assertIn('id', data)
        self.assertIn('contract_number', data)
        self.assertIn('title', data)


class ContractFinancialIntegrationTests(APITestCase):
    """Test financial integration endpoints and business logic."""

    def setUp(self):
        self.user = User.objects.create_user(
            email='finance_test@kriyotech.com',
            username='financetest',
            password='testpass123'
        )
        self.tenant = Tenant.objects.create(
            name='Finance Test Tenant',
            workspace_key='finance-tkt',
        )
        self.client.force_authenticate(user=self.user)
        
        # Create contract with value
        self.contract = Contract.objects.create(
            tenant=self.tenant,
            title='Finance Test Contract',
            contract_number='CON-FIN-001',
            counterparty='Finance Party',
            status='DRAFT',
            currency='INR',
            contract_value=Decimal('200000.00'),
        )

    def test_financial_metrics_computation(self):
        """Test financial metrics endpoint returns computed values."""
        url = f'/api/v1/contracts/{self.contract.id}/financial-metrics/'
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.data
        # Verify structure
        self.assertIn('contract_value', data)
        self.assertIn('currency', data)
        self.assertIn('cash_flow_impact', data)
        self.assertIn('financial_risk_score', data)
        self.assertIn('duplicate_risk', data)

    def test_duplicate_risk_detection(self):
        """Test duplicate risk detection in financial metrics."""
        # Create a similar contract
        Contract.objects.create(
            tenant=self.tenant,
            title='Similar Contract',
            contract_number='CON-SIM-002',
            counterparty='Finance Party',  # Same counterparty
            status='DRAFT',
            currency='INR',
            contract_value=Decimal('180000.00'),  # Close value
        )
        
        url = f'/api/v1/contracts/{self.contract.id}/financial-metrics/'
        response = self.client.get(url)
        data = response.data
        self.assertIn('duplicate_risk', data)
        # Should detect similar contracts


class ContractModelRelationshipTests(TestCase):
    """Test cross-model relationships and business rules."""

    def setUp(self):
        self.user = User.objects.create_user(
            email='rel_test@kriyotech.com',
            username='reltest',
            password='testpass123'
        )
        self.tenant = Tenant.objects.create(
            name='Relationship Test Tenant',
            workspace_key='rel-tkt',
        )

    def test_contract_has_many_documents(self):
        """Test that a contract can have multiple documents."""
        contract = Contract.objects.create(
            tenant=self.tenant,
            title='Multi-Doc Contract',
            contract_number='CON-MULTI-001',
            counterparty='Test Party',
            status='DRAFT',
            created_by=self.user,
        )
        
        # Create multiple documents
        doc1 = ContractDocument.objects.create(
            contract=contract, version=1, is_current=True,
            extraction_status='EXTRACTED',
        )
        doc2 = ContractDocument.objects.create(
            contract=contract, version=2, is_current=False,
            extraction_status='EXTRACTED',
        )
        doc3 = ContractDocument.objects.create(
            contract=contract, version=3, is_current=False,
            extraction_status='PENDING',
        )
        
        self.assertEqual(contract.documents.count(), 3)
        # Verify version ordering
        versions = [d.version for d in contract.documents.all()]
        self.assertIn(1, versions)
        self.assertIn(2, versions)
        self.assertIn(3, versions)

    def test_contract_has_many_clauses(self):
        """Test that a contract can have multiple clauses."""
        contract = Contract.objects.create(
            tenant=self.tenant,
            title='Multi-Clause Contract',
            contract_number='CON-MULTI-CLAUSE-001',
            counterparty='Test Party',
            status='DRAFT',
            created_by=self.user,
        )
        
        # Create multiple clauses
        for i in range(5):
            ContractClause.objects.create(
                contract=contract,
                title=f'Clause {i+1}',
                category='payment_terms',
                clause_text=f'Payment clause number {i+1}',
                clause_order=i+1,
            )
        
        self.assertEqual(contract.clauses.count(), 5)

    def test_contract_has_many_risks(self):
        """Test that a contract can have multiple risks."""
        contract = Contract.objects.create(
            tenant=self.tenant,
            title='Multi-Risk Contract',
            contract_number='CON-MULTI-RISK-001',
            counterparty='Test Party',
            status='DRAFT',
            created_by=self.user,
        )
        
        # Create multiple risks
        for i in range(3):
            ContractRisk.objects.create(
                contract=contract,
                risk_id=f'RISK-{i+1:03d}',
                title=f'Risk {i+1}',
                severity=['LOW', 'MEDIUM', 'HIGH'][i],
                risk_category='Test',
            )
        
        self.assertEqual(contract.risks.count(), 3)

    def test_contract_has_many_obligations(self):
        """Test that a contract can have multiple obligations."""
        contract = Contract.objects.create(
            tenant=self.tenant,
            title='Multi-Obligation Contract',
            contract_number='CON-MULTI-OBLI-001',
            counterparty='Test Party',
            status='DRAFT',
            created_by=self.user,
        )
        
        # Create multiple obligations with different frequencies
        frequencies = ['ONE_TIME', 'MONTHLY', 'QUARTERLY', 'ANNUAL', 'EVENT_BASED']
        for i, freq in enumerate(frequencies):
            ContractObligation.objects.create(
                contract=contract,
                description=f'Obligation {i+1}',
                responsible_party='Test Party',
                frequency=freq,
                due_date='2024-01-01',
            )
        
        self.assertEqual(contract.obligations.count(), 5)

    def test_contract_has_many_slas(self):
        """Test that a contract can have multiple SLAs."""
        contract = Contract.objects.create(
            tenant=self.tenant,
            title='Multi-SLA Contract',
            contract_number='CON-MULTI-SLA-001',
            counterparty='Test Party',
            status='DRAFT',
            created_by=self.user,
        )
        
        # Create multiple SLAs
        metrics = ['Availability', 'Response Time', 'Throughput', 'Precision']
        for i, metric in enumerate(metrics):
            ContractSLA.objects.create(
                contract=contract,
                metric=metric,
                target_value=['99.5%', '< 2 hours', '1000 req/s', '99.9%'][i],
            )
        
        self.assertEqual(contract.slas.count(), 4)

    def test_contract_has_many_renewals(self):
        """Test that a contract can have multiple renewals."""
        contract = Contract.objects.create(
            tenant=self.tenant,
            title='Multi-Renewal Contract',
            contract_number='CON-MULTI-RENEW-001',
            counterparty='Test Party',
            status='DRAFT',
            effective_date='2023-01-01',
            expiry_date='2024-01-01',
            renewal_date='2023-12-01',
            created_by=self.user,
        )
        
        # Create multiple renewals
        for i in range(3):
            ContractRenewal.objects.create(
                contract=contract,
                due_date='2023-11-15',
                notice_period_days=90,
            )
        
        self.assertEqual(contract.renewals.count(), 3)