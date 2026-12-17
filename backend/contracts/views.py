from rest_framework import viewsets, status
from rest_framework.response import Response
from rest_framework.decorators import action
from django.shortcuts import get_object_or_404
from django.db.models import Q
from django.utils import timezone

from .models import (
    Contract,
    ContractType,
    Contract,
    ContractDocument,
    ContractVersion,
    ContractParty,
    ContractClause,
    ContractClauseCategory,
    ContractRisk,
    ContractRisk,
    ContractObligation,
    ContractSLA,
    ContractRenewal,
)
from .serializers import (
    ContractSerializer,
    ContractListSerializer,
    ContractTypeSerializer,
    ContractDocumentSerializer,
    ContractVersionSerializer,
    ContractPartySerializer,
    ContractClauseSerializer,
    ContractClauseCategorySerializer,
    ContractRiskSerializer,
    ContractObligationSerializer,
    ContractSLASerializer,
    ContractRenewalSerializer,
    ContractDocumentUploadSerializer,
    ClauseExtractionRequestSerializer,
    RiskIdentificationRequestSerializer,
)
from .financial.contract_financial_intelligence import (
    ContractFinancialMetrics,
    ContractInvoiceIntegration,
    ContractPaymentBatchIntegration,
)


class ContractViewSet(viewsets.ViewSet):
    """ViewSet for contract management operations."""

    def get_queryset(self):
        """Get contracts for the current tenant."""
        from tenants.models import Tenant
        tenant = Tenant.objects.first()  # Simplified - would use request.user.tenant in production
        return Contract.objects.filter(tenant=tenant).select_related(
            "tenant", "owner", "contract_type", "vendor"
        )

    def get_serializer_class(self):
        """Return appropriate serializer based on action."""
        action_to_serializer = {
            "list": ContractListSerializer,
            "retrieve": ContractSerializer,
            "upload": type("DynamicSerializer", (), {
                'Meta': type('Meta', (), {'model': None, 'fields': []})(),
            })(),
            "extract_clauses": ClauseExtractionRequestSerializer,
            "identify_risks": RiskIdentificationRequestSerializer,
            "financial-metrics": type("DynamicSerializer", (), {
                'Meta': type('Meta', (), {'model': None, 'fields': []})(),
            })(),
            "invoice-integration": type("DynamicSerializer", (), {
                'Meta': type('Meta', (), {'model': None, 'fields': []})(),
            })(),
            "payment-schedule": type("DynamicSerializer", (), {
                'Meta': type('Meta', (), {'model': None, 'fields': []})(),
            })(),
        }
        return action_to_serializer.get(self.action, ContractSerializer)

    def list(self, request):
        """List contracts with filtering."""
        queryset = self.get_queryset()
        # Filter by status
        status = request.query_params.get("status")
        if status:
            queryset = queryset.filter(status=status)
        # Filter by counterparty
        counterparty = request.query_params.get("counterparty")
        if counterparty:
            queryset = queryset.filter(counterparty__icontains=counterparty)
        # Filter by contract type
        ct = request.query_params.get("type")
        if ct:
            queryset = queryset.filter(contract_type_id=ct)
        # Search
        query = request.query_params.get("q")
        if query:
            queryset = queryset.filter(
                Q(title__icontains=query)
                | Q(contract_number__icontains=query)
                | Q(counterparty__icontains=query)
            )
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    def retrieve(self, request, pk=None):
        """Retrieve a specific contract."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        serializer = ContractSerializer(contract)
        return Response(serializer.data)

    def create(self, request):
        """Create a new contract."""
        serializer = ContractSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def update(self, request, pk=None):
        """Update a contract."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        serializer = ContractSerializer(contract, data=request.data)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def destroy(self, request, pk=None):
        """Delete a contract."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        contract.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    # ── Document Upload ────────────────────────────────────────────────
    
    @action(methods=["post"], detail=True, url_path="upload")
    def contract_document_upload(self, request, pk=None):
        """Upload a contract document."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        serializer = type("DynamicSerializer", (), {
            'Meta': type('Meta', (), {'model': None, 'fields': []})(),
        })()
        # In a real implementation, would use ContractDocumentUploadSerializer
        # with contract context
        return Response(
            {"status": "placeholder", "message": "Document upload endpoint"},
            status=status.HTTP_200_OK,
        )

    @action(methods=["get"], detail=True, url_path="documents")
    def contract_document_list(self, request, pk=None):
        """List contract documents."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        documents = contract.documents.all()
        serializer = ContractDocumentSerializer(documents, many=True)
        return Response(serializer.data)

    # ── AI Analysis ────────────────────────────────────────────────────
    
    @action(methods=["post"], detail=True, url_path="analyze")
    def contract_analyze(self, request, pk=None):
        """Trigger AI analysis of a contract."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        # TODO: Trigger background task for AI analysis
        # For now, return placeholder
        return Response(
            {
                "status": "analysis_queued",
                "message": "AI analysis started. This may take a few moments.",
                "contract_id": str(contract.id),
            },
            status=status.HTTP_202_ACCEPTED,
        )

    @action(methods=["get"], detail=True, url_path="analysis")
    def contract_analysis_detail(self, request, pk=None):
        """Get AI analysis details for a contract."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        # TODO: Return actual analysis results
        return Response(
            {
                "status": "not_yet_analyzed",
                "message": "Contract has not been analyzed yet. Use /analyze/ to start.",
                "clauses_found": 0,
                "risks_found": 0,
                "obligations_found": 0,
            }
        )

    # ── Clause Extraction ──────────────────────────────────────────────
    
    @action(methods=["post"], detail=True, url_path="extract-clauses")
    def contract_extract_clauses(self, request, pk=None):
        """Extract clauses from contract document."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        serializer = ClauseExtractionRequestSerializer(data=request.data)
        
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        
        # Get the current/active document
        try:
            document = contract.documents.get(is_current=True)
        except ContractDocument.DoesNotExist:
            return Response(
                {"error": "No current document found for this contract"},
                status=status.HTTP_404_NOT_FOUND,
            )
        
        # Check extraction status
        if document.extraction_status != "EXTRACTED":
            return Response(
                {"error": "Document must be extracted before clause extraction"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        
        # TODO: In production, call the NLP pipeline with the full extracted text
        # For now, return placeholder structure
        return Response(
            {
                "status": "clause_extraction_pending",
                "message": "Clause extraction started. Processing document text via NLP pipeline.",
                "contract_id": str(contract.id),
                "document_version": document.version,
                "total_pages": document.extracted_metadata.get("num_pages", 1) if document.extracted_metadata else 1,
                "clauses_found": 0,
                "risks_found": 0,
                "obligations_found": 0,
                "note": "This is a placeholder. Full NLP pipeline would be triggered here.",
            }
        )

    # ── Risk Identification ────────────────────────────────────────────
    
    @action(methods=["post"], detail=True, url_path="identify-risks")
    def contract_identify_risks(self, request, pk=None):
        """Identify risks from extracted clauses."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        
        serializer = RiskIdentificationRequestSerializer(data=request.data)
        
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        
        # Get the current/active document
        try:
            document = contract.documents.get(is_current=True)
        except ContractDocument.DoesNotExist:
            return Response(
                {"error": "No current document found for this contract"},
                status=status.HTTP_404_NOT_FOUND,
            )
        
        # TODO: In production, call the risk detection engine with extracted clauses
        # For now, return placeholder structure
        return Response(
            {
                "status": "risk_identification_pending",
                "message": "Risk identification started. AI analysis of clauses for potential risks.",
                "contract_id": str(contract.id),
                "document_version": document.version,
                "severity_threshold": serializer.validated_data.get("severity_threshold", "MEDIUM"),
                "risks_found": 0,
                "critical_risks": 0,
                "high_risks": 0,
                "medium_risks": 0,
                "note": "This is a placeholder. Full risk detection engine would be triggered here.",
            }
        )

    # ── Obligation Extraction ──────────────────────────────────────────
    
    @action(methods=["post"], detail=True, url_path="extract-obligations")
    def contract_extract_obligations(self, request, pk=None):
        """Extract contractual obligations from contract."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        
        # TODO: In production, call the obligation extraction NLP pipeline
        # For now, return placeholder structure
        return Response(
            {
                "status": "obligation_extraction_pending",
                "message": "Obligation extraction started. AI analysis of contractual obligations.",
                "contract_id": str(contract.id),
                "note": "This is a placeholder. Full NLP pipeline would be triggered here.",
            }
        )

    # ── SLA Extraction ─────────────────────────────────────────────────
    
    @action(methods=["post"], detail=True, url_path="extract-slas")
    def contract_extract_slas(self, request, pk=None):
        """Extract SLA terms from contract."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        
        # TODO: In production, call the SLA extraction NLP pipeline
        # For now, return placeholder structure
        return Response(
            {
                "status": "sla_extraction_pending",
                "message": "SLA extraction started. AI analysis of service level agreement terms.",
                "contract_id": str(contract.id),
                "note": "This is a placeholder. Full NLP pipeline would be triggered here.",
            }
        )

    # ── Financial Metrics ──────────────────────────────────────────────
    
    @action(methods=["get"], detail=True, url_path="financial-metrics")
    def contract_financial_metrics(self, request, pk=None):
        """Get comprehensive financial metrics for a contract."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        
        try:
            metrics = ContractFinancialMetrics(contract).compute_metrics()
            return Response(metrics)
        except Exception as e:
            logger.error(f"Financial metrics error: {e}")
            return Response(
                {"error": f"Failed to compute financial metrics: {str(e)[:200]}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    # ── Invoice Integration ────────────────────────────────────────────
    
    @action(methods=["get"], detail=True, url_path="invoice-integration")
    def contract_invoice_integration(self, request, pk=None):
        """Get invoice integration data for a contract."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        
        try:
            integration = ContractInvoiceIntegration(contract)
            unpaid_data = integration.compute_unpaid_contract_amount()
            outstanding = integration.get_outstanding_obligations_by_date()
            
            return Response({
                "unpaid_contract_amount": unpaid_data,
                "outstanding_obligations": outstanding,
                "associated_invoices": integration.find_associated_invoices(),
            })
        except Exception as e:
            logger.error(f"Invoice integration error: {e}")
            return Response(
                {"error": f"Failed to compute invoice integration: {str(e)[:200]}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    # ── Payment Schedule ───────────────────────────────────────────────
    
    @action(methods=["get"], detail=True, url_path="payment-schedule")
    def contract_payment_schedule(self, request, pk=None):
        """Get payment schedule recommendations for a contract."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        
        try:
            integration = ContractPaymentBatchIntegration(contract)
            can_schedule = integration.can_schedule_payment()
            schedule = integration.get_payment_schedule_recommendations()
            
            return Response({
                "can_schedule_payment": can_schedule,
                "payment_schedule_recommendations": schedule,
            })
        except Exception as e:
            logger.error(f"Payment schedule error: {e}")
            return Response(
                {"error": f"Failed to compute payment schedule: {str(e)[:200]}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    # ── Risk Summary ───────────────────────────────────────────────────
    
    @action(methods=["get"], detail=True, url_path="risk-summary")
    def contract_risk_summary(self, request, pk=None):
        """Get risk summary for a contract."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        
        try:
            from contracts.ai.risk_detection import RiskDetector
            
            risk_detector = RiskDetector(severity_threshold="MEDIUM")
            
            # Get clauses
            clauses = contract.clauses.all()
            
            # Detect risks from clauses
            risks_from_clauses = risk_detector.detect_risks_from_clauses(clauses, contract)
            
            # Detect risks from text
            risks_from_text = risk_detector.detect_risks_from_text(contract)
            
            # Custom risks
            custom_risks = risk_detector.detect_custom_risks(contract)
            
            all_risks = list(risks_from_clauses) + list(risks_from_text) + list(custom_risks)
            
            # Group by severity
            severity_levels = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"]
            risk_summary = {}
            for severity in severity_levels:
                severity_risks = [r for r in all_risks if r.severity == severity]
                risk_summary[severity] = {
                    "count": len(severity_risks),
                    "risk_ids": [r.risk_id for r in severity_risks],
                }
            
            # Group by category
            categories = set(r.risk_category for r in all_risks)
            category_summary = {}
            for category in categories:
                category_risks = [r for r in all_risks if r.risk_category == category]
                category_summary[category] = {
                    "count": len(category_risks),
                    "risk_ids": [r.risk_id for r in category_risks],
                }
            
            # Count pending reviews
            pending_reviews = risk_detector.get_pending_reviews()
            
            return Response({
                "total_risks": len(all_risks),
                "risk_summary_by_severity": risk_summary,
                "risk_summary_by_category": category_summary,
                "pending_reviews": len(pending_reviews),
                "critical_risks": len([r for r in all_risks if r.severity == "CRITICAL"]),
                "high_risks": len([r for r in all_risks if r.severity == "HIGH"]),
                "medium_risks": len([r for r in all_risks if r.severity == "MEDIUM"]),
            })
        except Exception as e:
            logger.error(f"Risk summary error: {e}")
            return Response(
                {"error": f"Failed to compute risk summary: {str(e)[:200]}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    # ── Contract Comparison ────────────────────────────────────────────
    
    @action(methods=["get"], detail=True, url_path="compare/<uuid:other_contract_id>")
    def contract_compare(self, request, pk=None, other_contract_id=None):
        """Compare two contracts."""
        contract = get_object_or_404(self.get_queryset(), pk=pk)
        other_contract = get_object_or_404(self.get_queryset(), pk=other_contract_id)
        
        # TODO: Implement contract comparison logic
        # Would compare:
        # - Clauses added/removed/modified
        # - Payment terms changes
        # - Liability changes
        # - Renewal condition changes
        # - SLA commitments changes
        
        return Response(
            {
                "status": "comparison_pending",
                "message": "Contract comparison pending implementation.",
                "contract_1": {
                    "id": str(contract.id),
                    "title": contract.title,
                    "contract_number": contract.contract_number,
                },
                "contract_2": {
                    "id": str(other_contract.id),
                    "title": other_contract.title,
                    "contract_number": other_contract.contract_number,
                },
                "comparison_type": "side_by_side",
                "note": "Full comparison implementation pending.",
            }
        )

    # ── AI Assistant Query ─────────────────────────────────────────────
    
    @action(methods=["post"], url_path="assistant/query")
    def contract_assistant_query(self, request):
        """Query the AI contract assistant."""
        query = request.data.get("query", "")
        
        if not query:
            return Response(
                {"error": "Query parameter is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        
        # TODO: Implement RAG-based contract assistant
        # Would:
        # 1. Search for relevant documents
        # 2. Extract relevant text passages
        # 3. Use LLM to answer the question with citations
        # 4. Return answer with document references
        
        return Response(
            {
                "status": "pending",
                "query": query,
                "response": "AI assistant response. This feature will use RAG over contracted documents with proper citations.",
                "source_contracts": [],
                "citations": [],
            }
        )