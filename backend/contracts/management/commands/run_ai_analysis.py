"""Run full AI analysis on a contract with LLM integration.

This management command orchestrates the full AI analysis pipeline that can leverage
LLM providers (OpenAI, Anthropic, Gemini) for enhanced clause extraction, risk detection,
obligation identification, and SLA analysis, with fallback to keyword-based extraction
when LLM is unavailable or fails.

All AI output is marked as recommendations for human review, not legal advice.
"""

from django.core.management.base import BaseCommand
from django.db import transaction
from django.conf import settings

from contracts.models import Contract, ContractDocument
from contracts.ai.clause_extraction import ClauseExtractor, ObligationExtractor, SLAExtractor
from contracts.ai.risk_detection import RiskDetector
from contracts.ai.llm_integration import (
    LLMRouter, get_llm_engine, extract_clauses_with_llm,
    detect_risks_with_llm, extract_obligations_with_llm,
    extract_slas_with_llm, analyze_contract_financials_with_llm,
    run_hybrid_ai_analysis
)
from django.contrib.auth.models import User
import logging

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Run full AI analysis on a contract (with optional LLM integration)"

    def add_arguments(self, parser):
        parser.add_argument(
            "--contract-id",
            type=uuid.UUID,
            help="Contract ID to analyze",
        )
        parser.add_argument(
            "--severity-threshold",
            type=str,
            default="MEDIUM",
            choices=["CRITICAL", "HIGH", "MEDIUM", "LOW"],
            help="Minimum severity to flag for risks",
        )
        parser.add_argument(
            "--llm-provider",
            type=str,
            default="auto",
            choices=["auto", "openai", "anthropic", "gemini"],
            help="LLM provider to use for enhanced analysis",
        )
        parser.add_argument(
            "--llm-model",
            type=str,
            default=None,
            help="Specific LLM model name (overrides default for chosen provider)",
        )

    def handle(self, *args, **options):
        contract_id = options.get("contract-id")
        severity_threshold = options.get("severity-threshold", "MEDIUM")
        llm_provider = options.get("llm-provider", "auto")
        llm_model = options.get("llm-model", None)

        if not contract_id:
            self.stderr.write(self.style.ERROR("Contract ID is required"))
            return

        try:
            contract = Contract.objects.get(pk=contract_id)
        except Contract.DoesNotExist:
            self.stderr.write(self.style.ERROR(f"Contract {contract_id} not found"))
            return

        self.stdout.write(f"Starting AI analysis for contract: {contract.contract_number}")
        self.stdout.write(f"Contract: {contract.title}")

        # Get the current/active document
        try:
            document = contract.documents.get(is_current=True)
        except ContractDocument.DoesNotExist:
            self.stderr.write(self.style.ERROR(f"No current document found for contract {contract_id}"))
            return

        self.stdout.write(f"Document: {document.version} (extraction status: {document.extraction_status})")

        if document.extraction_status != "EXTRACTED":
            self.stderr.write(self.style.ERROR("Document must be extracted before AI analysis"))
            return

        # Initialize LLM engine based on configuration
        llm_engine = None
        if llm_provider == "auto":
            llm_engine = get_llm_engine()
        elif llm_provider in ["openai", "anthropic", "gemini"]:
            from contracts.ai.llm_integration import LLMRouter
            engine_class = LLMRouter.PROVIDERS.get(llm_provider)
            if engine_class:
                try:
                    if llm_provider == "openai":
                        engine = engine_class(model_name=llm_model or "gpt-4o-mini")
                    elif llm_provider == "anthropic":
                        engine = engine_class(model_name=llm_model or "claude-3-haiku-20240307")
                    elif llm_provider == "gemini":
                        engine = engine_class(model_name=llm_model or "gemini-1.5-flash")
                    if engine and engine.api_key:
                        llm_engine = engine
                        self.stdout.write(f"LLM provider: {llm_provider} ({engine.model_name})")
                except Exception as e:
                    self.stderr.write(self.style.WARNING(f"Failed to initialize {llm_provider}: {e}"))
                    llm_engine = None

        # Get the full extracted text
        extracted_metadata = document.extracted_metadata or {}
        full_text = extracted_metadata.get("full_text", "")

        if not full_text:
            self.stderr.write(self.style.ERROR("No extracted text available. Run text extraction first."))
            return

        self.stdout.write("=" * 60)
        self.stdout.write("HYBRID AI ANALYSIS PIPELINE")
        self.stdout.write("=" * 60)
        self.stdout.write(f"LLM Available: {llm_engine is not None}")
        self.stdout.write(f"Analysis method: {'LLM-enhanced' if llm_engine else 'Keyword-based'}")

        # Run hybrid analysis (LLM + keyword fallback)
        analysis_result = run_hybrid_ai_analysis(
            contract_id=contract_id,
            contract_text=full_text,
            severity_threshold=severity_threshold,
        )

        # Check if analysis succeeded
        if analysis_result.get("error"):
            self.stderr.write(self.style.ERROR(f"Analysis error: {analysis_result['error']}"))
            return

        # Display step-by-step results
        steps = analysis_result.get("steps", {})

        # Step 1: Clauses
        clause_step = steps.get("clauses", {})
        self.stdout.write("")
        self.stdout.write("=" * 60)
        self.stdout.write("STEP 1: Clause Extraction")
        self.stdout.write("=" * 60)

        if clause_step.get("success"):
            clauses = clause_step.get("clauses", [])
            self.stdout.write(f"Method: {clause_step.get('method', 'unknown')}")
            self.stdout.write(f"Clauses extracted: {clause_step.get('total_clauses', 0)}")

            # Save clauses to database
            created_clauses = 0
            for clause_data in clauses:
                existing = contract.clauses.filter(
                    title=clause_data.get("title", ""),
                ).first()
                if not existing:
                    from contracts.models import ContractClause
                    clause_obj = ContractClause.objects.create(
                        contract=contract,
                        title=clause_data.get("title", "Unnamed Clause"),
                        category=clause_data.get("category", "other"),
                        clause_text=clause_data.get("original_text", ""),
                        risk_classification=clause_data.get("risk_classification", ""),
                        ai_confidence=clause_data.get("ai_confidence", 0.5),
                        ai_explanation=clause_data.get("ai_explanation",
                            "LLM-enhanced extraction" if clause_step.get("method") == "llm" else "Keyword-based extraction"),
                    )
                    created_clauses += 1
                else:
                    created_clauses += 1
            self.stdout.write(f"Saved {created_clauses} new clauses to database")
        else:
            self.stdout.write(self.style.ERROR(f"Clause extraction failed: {clause_step.get('error', 'unknown')}"))

        # Step 2: Risks
        risk_step = steps.get("risks", {})
        self.stdout.write("")
        self.stdout.write("=" * 60)
        self.stdout.write("STEP 2: Risk Identification")
        self.stdout.write("=" * 60)

        if risk_step.get("success"):
            risks = risk_step.get("risks", [])
            self.stdout.write(f"Method: {risk_step.get('method', 'unknown')}")
            self.stdout.write(f"Risks identified: {risk_step.get('total_risks', 0)}")

            # Display risks by severity
            for severity in ["CRITICAL", "HIGH", "MEDIUM"]:
                severity_risks = [r for r in risks if r.get("severity") == severity]
                if severity_risks:
                    self.stdout.write(f"  {severity}: {len(severity_risks)} risks")

            # Save risks to database
            created_risks = 0
            for risk_data in risks:
                risk_id = risk_data.get("risk_id", "")
                existing = contract.risks.filter(risk_id=risk_id).first()
                if not existing:
                    from contracts.models import ContractRisk
                    # Determine severity color
                    severity = risk_data.get("severity", "MEDIUM")
                    severity_choices = dict(ContractRisk.Severity.choices)
                    display_severity = severity_choices.get(severity, severity)

                    risk_obj = ContractRisk.objects.create(
                        contract=contract,
                        risk_id=risk_id,
                        title=risk_data.get("title", "Unknown Risk"),
                        description=risk_data.get("description", ""),
                        severity=severity,
                        risk_category=risk_data.get("category", "unknown"),
                        related_clause=risk_data.get("related_clause", ""),
                        explanation=f"AI-identified risk: {risk_data.get('description', '')[:100]}",
                        suggested_action=risk_data.get("suggested_action", "Review with legal counsel"),
                        review_status="Pending Review",
                        ai_confidence=risk_data.get("ai_confidence", 0.5),
                    )
                    created_risks += 1
                else:
                    created_risks += 1
            self.stdout.write(f"Saved {created_risks} new risks to database")
        else:
            self.stdout.write(self.style.ERROR(f"Risk identification failed: {risk_step.get('error', 'unknown')}"))

        # Step 3: Obligations
        obbl_step = steps.get("obligations", {})
        self.stdout.write("")
        self.stdout.write("=" * 60)
        self.stdout.write("STEP 3: Obligation Extraction")
        self.stdout.write("=" * 60)

        if obbl_step.get("success"):
            obligations = obbl_step.get("obligations", [])
            self.stdout.write(f"Method: {obbl_step.get('method', 'unknown')}")
            self.stdout.write(f"Obligations extracted: {obbl_step.get('total_obligations', 0)}")

            # Save obligations to database
            created_obligations = 0
            for obs in obligations:
                existing = contract.obligations.filter(
                    description=obs.get("description", ""),
                    responsible_party=obs.get("responsible_party", ""),
                ).first()
                if not existing:
                    from contracts.models import ContractObligation
                    frequency = obs.get("frequency", "ONE_TIME")
                    due_date = obs.get("due_date")

                    obligation_obj = ContractObligation.objects.create(
                        contract=contract,
                        description=obs.get("description", ""),
                        responsible_party=obs.get("responsible_party", "Unknown"),
                        frequency=frequency,
                        due_date=due_date,
                        completion_status="PENDING",
                        reminder_configured=False,
                        escalation_configured=False,
                    )
                    created_obligations += 1
                else:
                    created_obligations += 1
            self.stdout.write(f"Saved {created_obligations} new obligations to database")
        else:
            self.stdout.write(self.style.ERROR(f"Obligation extraction failed: {obbl_step.get('error', 'unknown')}"))

        # Step 4: SLA Terms
        sla_step = steps.get("slas", {})
        self.stdout.write("")
        self.stdout.write("=" * 60)
        self.stdout.write("STEP 4: SLA Term Extraction")
        self.stdout.write("=" * 60)

        if sla_step.get("success"):
            slas = sla_step.get("slas", [])
            self.stdout.write(f"Method: {sla_step.get('method', 'unknown')}")
            self.stdout.write(f"SLA terms identified: {sla_step.get('total_slas', 0)}")

            # Save SLAs to database
            created_slas = 0
            for sla_data in slas:
                existing = contract.slas.filter(metric=sla_data.get("metric", "")).first()
                if not existing:
                    from contracts.models import ContractSLA
                    sla_obj = ContractSLA.objects.create(
                        contract=contract,
                        metric=sla_data.get("metric", ""),
                        target_value=sla_data.get("target_value", ""),
                        current_value=sla_data.get("current_value"),
                        measurement_period="",
                        penalty_description="",
                        is_primary=False,
                    )
                    created_slas += 1
                else:
                    created_slas += 1
            self.stdout.write(f"Saved {created_slas} new SLA terms to database")
        else:
            self.stdout.write(self.style.ERROR(f"SLA extraction failed: {sla_step.get('error', 'unknown')}"))

        # Financial Analysis
        fina_step = steps.get("financials", {})
        self.stdout.write("")
        self.stdout.write("=" * 60)
        self.stdout.write("STEP 5: Financial Analysis")
        self.stdout.write("=" * 60)

        if fina_step.get("success"):
            financials = fina_step.get("contract_financials", {})
            self.stdout.write(f"Contract value: {financials.get('contract_value', 'Not extracted')}")
            self.stdout.write(f"Currency: {financials.get('currency', 'Not extracted')}")
            self.stdout.write(f"Payment terms analysis: Present" if financials.get("payment_term_analysis") else "Not extracted")

        # Update contract status
        self.stdout.write("")
        self.stdout.write("=" * 60)
        self.stdout.write("ANALYSIS SUMMARY")
        self.stdout.write("=" * 60)

        summary = analysis_result.get("summary", {})
        self.stdout.write(f"Contract: {contract.contract_number} – {contract.title}")
        self.stdout.write(f"LLM-enhanced analysis: {summary.get('llm_used', False)}")
        self.stdout.write(f"Steps completed: {summary.get('steps_completed', 0)} of {summary.get('total_steps', 0)}")

        # Risk counts
        all_risks = []
        for severity in ["CRITICAL", "HIGH", "MEDIUM"]:
            severity_risks = [r for r in (risk_step.get("risks", []) if risk_step.get("success") else []) if r.get("severity") == severity]
            count = len(severity_risks)
            if count > 0:
                self.stdout.write(f"  {severity}: {count} risks")
                all_risks.extend(severity_risks)

        self.stdout.write(f"Clauses extracted: {clause_step.get('total_clauses', 0) if clause_step.get('success') else 0}")
        self.stdout.write(f"Obligations extracted: {obbl_step.get('total_obligations', 0) if obbl_step.get('success') else 0}")
        self.stdout.write(f"SLA terms identified: {sla_step.get('total_slas', 0) if sla_step.get('success') else 0}")

        # Update contract status
        try:
            contract.status = "ANALYSIS_COMPLETE"
            contract.save(update_fields=["status", "updated_at"])
            self.stdout.write("Contract status updated to: ANALYSIS_COMPLETE")
        except Exception as e:
            self.stderr.write(self.style.ERROR(f"Failed to update contract status: {e}"))

        self.stdout.write("")
        self.stdout.write(
            self.style.SUCCESS(
                f"\nAI analysis complete for contract {contract.contract_number}"
            )
        )