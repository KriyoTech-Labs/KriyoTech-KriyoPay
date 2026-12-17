"""
AI-Powered Contract Risk Detection Module.

Detects potential risks in contracts including unlimited liability, automatic renewal,
excessive penalties, unclear termination conditions, and more.

All AI output is marked as recommendations for human review, not legal advice.
"""

import logging
import re
from typing import List, Dict, Any, Optional

from contracts.models import ContractRisk, ContractClause

logger = logging.getLogger(__name__)

# ── Risk Severity Levels ────────────────────────────────────────────────────

SEVERITY_LEVELS = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"]
SEVERITY_ORDER = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3, "INFO": 4}


# ── Risk Detection Patterns ────────────────────────────────────────────────

# Comprehensive risk patterns extracted from legal contract analysis
RISK_PATTERNS: Dict[str, Dict[str, Any]] = {
    "unlimited_liability": {
        "patterns": [
            r"unlimited.*liability",
            r"without.*limit.*liability",
            r"full.*liability",
            r"unlimited.*responsibility",
            r"no.*cap.on.liability",
        ],
        "severity": "CRITICAL",
        "category": "Liability",
        "description": "Unlimited liability clause - potential for unbounded financial exposure",
        "suggested_action": "Negotiate liability cap or insurance requirements",
    },
    "automatic_renewal": {
        "patterns": [
            r"auto.?renew",
            r"evergreen",
            r"renewal unless notice",
            r"renewal unless.?written",
            r"deemed.renewed",
        ],
        "severity": "HIGH",
        "category": "Renewal",
        "description": "Automatic renewal clause - may bind parties without active decision",
        "suggested_action": "Set renewal notice period and review deadline",
    },
    "excessive_penalties": {
        "patterns": [
            r"liquidated.damages[^\n]{0,50}",
            r"penalty[^\n]{0,50}(?:%|percent|substantial)",
            r"excessive.*penalty",
            r"penalty.clause",
        ],
        "severity": "HIGH",
        "category": "Financial",
        "description": "Excessive penalty or liquidated damages clause",
        "suggested_action": "Negotiate reasonable penalty limits",
    },
    "unclear_termination": {
        "patterns": [
            r"terminate[^\n]{0,50}",
            r"exit.clause",
            r"without.cause[^\n]{0,50}",
            r"termination.for.convenience",
        ],
        "severity": "MEDIUM",
        "category": "Termination",
        "description": "Unclear or ambiguous termination conditions",
        "suggested_action": "Clarify termination rights and notice periods",
    },
    "missing_confidentiality": {
        "patterns": [
            r"missing.*confidential",
            r"no.*confidentiality",
            r"confidentiality.*absent",
            r"lack.of.confidentiality",
        ],
        "severity": "MEDIUM",
        "category": "Data Protection",
        "description": "Lack of confidentiality clause",
        "suggested_action": "Add mutual confidentiality obligations",
    },
    "missing_data_protection": {
        "patterns": [
            r"missing.*data.*protection",
            r"no.*GDPR",
            r"no.*data.*privacy",
            r"no.privacy.provision",
        ],
        "severity": "MEDIUM",
        "category": "Compliance",
        "description": "Missing data protection or privacy provisions",
        "suggested_action": "Add data protection and privacy clauses",
    },
    "unclear_sla": {
        "patterns": [
            r"SLA[^\n]{0,200}",
            r"service.level[^\n]{0,200}",
            r"performance[^\n]{0,200}",
        ],
        "severity": "MEDIUM",
        "category": "SLA",
        "description": "Unclear or missing SLA commitments",
        "suggested_action": "Define specific SLA metrics and penalties",
    },
    "missing_termination_notice": {
        "patterns": [
            r"termination.[^\n]{0,200}",
            r"notice.period",
            r".{0,50}days?.?notice",
        ],
        "severity": "MEDIUM",
        "category": "Termination",
        "description": "Missing or unclear termination notice period",
        "suggested_action": "Define clear termination notice period",
    },
    "one.sided_obligations": {
        "patterns": [
            r" buyer.shall",
            r" customer.must",
            r" lessee.shal[ll]",
            r" party.A.{0,200}obligation",
        ],
        "severity": "MEDIUM",
        "category": "Balance",
        "description": "Potentially one-sided obligations clause",
        "suggested_action": "Review for mutual obligations and fairness",
    },
}

# Additional risk keywords for ad-hoc detection
RISK_KEYWORDS: Dict[str, str] = {
    "unlimited_liability": "unlimited",
    "excessive_penalties": "penalty",
    "automatic_renewal": "renew",
    "missing_confidentiality": "confidential",
    "missing_data_protection": "data protection",
}


# ── Risk Detection Engine ──────────────────────────────────────────────────

class RiskDetector:
    """Detects potential risks in contract clauses and full text."""

    def __init__(self, severity_threshold: str = "MEDIUM"):
        self.severity_threshold = severity_threshold
        self.detected_risks: List[ContractRisk] = []

    def detect_risks_from_clauses(
        self, clauses: List[ContractClause], contract: Contract
    ) -> List[ContractRisk]:
        """Detect risks from extracted contract clauses.

        Args:
            clauses: List of ContractClause objects from the contract
            contract: The Contract object for context

        Returns:
            List of ContractRisk objects
        """
        self.detected_risks = []

        for clause in clauses:
            clause_text = clause.clause_text.lower()

            for risk_name, risk_data in RISK_PATTERNS.items():
                for pattern in risk_data["patterns"]:
                    if re.search(pattern, clause_text, re.IGNORECASE):
                        # Check if risk already detected for this contract
                        already_detected = any(
                            r.risk_id == f"CL_{risk_name}" for r in self.detected_risks
                        )

                        if not already_detected:
                            risk = ContractRisk.objects.create(
                                contract=contract,
                                risk_id=f"CL_{risk_name}",
                                title=self._generate_risk_title(risk_name),
                                description=risk_data["description"],
                                severity=risk_data["severity"],
                                risk_category=risk_data["category"],
                                related_clause=clause.id,
                                explanation=f"Detected from clause '{clause.title[:50]}...'",
                                suggested_action=risk_data["suggested_action"],
                                review_status="Pending Review",
                                ai_confidence=0.75,
                            )
                        self.detected_risks.append(risk)

        return self.detected_risks

    def detect_risks_from_text(self, contract: Contract) -> List[ContractRisk]:
        """Detect risks from full contract text using pattern matching.

        Args:
            contract: The Contract object

        Returns:
            List of ContractRisk objects
        """
        self.detected_risks = []

        full_text = contract.documents.first().extracted_metadata.get(
            "full_text", ""
        ) if contract.documents.exists() else ""

        if not full_text:
            return self.detected_risks

        for risk_name, risk_data in RISK_PATTERNS.items():
            for pattern in risk_data["patterns"]:
                if re.search(pattern, full_text, re.IGNORECASE):
                    # Check if already detected
                    already_detected = any(
                        r.risk_id == f"TF_{risk_name}" for r in self.detected_risks
                    )

                    if not already_detected:
                        risk = ContractRisk.objects.create(
                            contract=contract,
                            risk_id=f"TF_{risk_name}",
                            title=self._generate_risk_title(risk_name),
                            description=risk_data["description"],
                            severity=risk_data["severity"],
                            risk_category=risk_data["category"],
                            related_clause=None,
                            explanation=f"Detected from full contract text",
                            suggested_action=risk_data["suggested_action"],
                            review_status="Pending Review",
                            ai_confidence=0.65,
                        )
                        self.detected_risks.append(risk)

        return self.detected_risks

    def detect_custom_risks(self, contract: Contract) -> List[ContractRisk]:
        """Detect custom risks based on clause analysis.

        Args:
            contract: The Contract object

        Returns:
            List of ContractRisk objects for custom risks found
        """
        custom_risks = []

        # Get all clauses for the contract
        clauses = contract.clauses.all()

        # Check for one-sided obligations
        one_sided_keywords = ["shall", "must", "will be"]
        for clause in clauses:
            clause_text = clause.clause_text.lower()
            for keyword in one_sided_keywords:
                if keyword in clause_text:
                    # Check if this might be one-sided
                    risk = ContractRisk.objects.create(
                        contract=contract,
                        risk_id="CL_ONE_SIDED",
                        title="Potentially One-Sided Obligations",
                        description="Clause appears to place obligations primarily on one party",
                        severity="MEDIUM",
                        risk_category="Balance",
                        related_clause=clause.id,
                        explanation="Analysis of clause balance between parties",
                        suggested_action="Review for mutual obligations and fairness",
                        review_status="Pending Review",
                        ai_confidence=0.6,
                    )
                    custom_risks.append(risk)
                    break  # Only add one of these per contract

        # Check for missing key terms
        missing_terms = ["effective date", "expiry date", "payment terms"]
        found_terms = set()
        for clause in clauses:
            clause_text = clause.clause_text.lower()
            for term in missing_terms:
                if term in clause_text:
                    found_terms.add(term)

        missing = set(missing_terms) - found_terms
        if missing:
            risk = ContractRisk.objects.create(
                contract=contract,
                risk_id="CL_MISSING_TERMS",
                title="Missing Key Contractual Terms",
                description=f"Missing identified terms: {', '.join(missing)}",
                severity="HIGH" if len(missing) > 2 else "MEDIUM",
                risk_category="Completeness",
                related_clause="",
                explanation=f"Missing identified terms: {', '.join(missing)}",
                suggested_action="Ensure all essential contract terms are included",
                review_status="Pending Review",
                ai_confidence=0.8,
            )
            custom_risks.append(risk)

        return custom_risks

    def _generate_risk_title(self, risk_name: str) -> str:
        """Generate a human-readable risk title from risk name."""
        title_map = {
            "unlimited_liability": "Unlimited Liability Clause",
            "automatic_renewal": "Automatic Renewal Provision",
            "excessive_penalties": "Excessive Penalty Clause",
            "unclear_termination": "Unclear Termination Conditions",
            "missing_confidentiality": "Missing Confidentiality Clause",
            "missing_data_protection": "Missing Data Protection Provisions",
            "unclear_sla": "Unclear SLA Commitments",
            "missing_termination_notice": "Missing Termination Notice Period",
            "one.sided_obligations": "Potentially One-Sided Obligations",
            "missing_termination_terms": "Missing Termination Terms",
        }
        return title_map.get(risk_name, f"Potential Risk: {risk_name}")

    def get_risks_by_severity(self, severity: str) -> List[ContractRisk]:
        """Get risks filtered by severity level."""
        return [
            r for r in self.detected_risks
            if r.severity == severity
        ]

    def get_risks_by_category(self, category: str) -> List[ContractRisk]:
        """Get risks filtered by category."""
        return [
            r for r in self.detected_risks
            if r.risk_category == category
        ]

    def get_pending_reviews(self) -> List[ContractRisk]:
        """Get risks pending human review."""
        return [
            r for r in self.detected_risks
            if r.review_status == "Pending Review"
        ]

    def mark_reviewed(self, risk_id: str, reviewed_by, status: str, notes: str = "") -> None:
        """Mark a risk as reviewed by a human."""
        try:
            risk = ContractRisk.objects.get(risk_id=risk_id)
            risk.review_status = status
            if reviewed_by:
                risk.reviewed_by = reviewed_by
            if notes:
                # In production, would add to a notes field
                pass
            risk.save()
        except ContractRisk.DoesNotExist:
            logger.warning(f"Risk {risk_id} not found for marking as reviewed")


# ── Obligation Extraction from Clauses ─────────────────────────────────────

class ObligationExtractor:
    """Extracts contractual obligations from contract clauses."""

    FREQUENCY_PATTERNS = {
        "ONE_TIME": {
            "patterns": [r"one.time", r"single.time", r"upon.agreement", r"once"],
            "due_date": "contract_end",
        },
        "MONTHLY": {
            "patterns": [r"monthl", r"every.month", r"monthly.basis", r"per.month"],
            "due_date": "start_of_next_month",
        },
        "QUARTERLY": {
            "patterns": [r"quarterl", r"every.quarter", r"quarterly.basis", r"per.quarter"],
            "due_date": "end_of_quarter",
        },
        "ANNUAL": {
            "patterns": [r"annual", r"every.year", r"per.year", "per annum"],
            "due_date": "anniversary_date",
        },
        "EVENT_BASED": {
            "patterns": [r"event.?based", r"triggered.by", r"when.?event"],
            "due_date": "event_occurrence",
        },
    }

    def extract_obligations_from_contract(self, contract: Contract) -> List[Dict[str, Any]]:
        """Extract obligations from a contract's clauses and text.

        Args:
            contract: The Contract object

        Returns:
            List of extracted obligation dictionaries
        """
        obligations = []

        # Get all clauses for the contract
        clauses = contract.clauses.all()
        full_text = ""

        # Collect full text from document if available
        try:
            if contract.documents.exists():
                doc = contract.documents.first()
                # Would have extracted_text in metadata
                # full_text = doc.extracted_metadata.get("full_text", "")
        except Exception:
            pass

        # Also use full text from analysis if available
        # In production, would have analysis results stored

        # Extract from clauses
        for clause in clauses:
            clause_obligations = self._extract_from_clause(clause)
            obligations.extend(clause_obligations)

        # Also scan full text if available
        # if full_text:
        #     clause_obligations = self.extract_obligations(full_text)
        #     obligations.extend(clause_obligations)

        # Deduplicate obligations
        unique_obligations = self._deduplicate_obligations(obligations)

        return unique_obligations

    def _extract_from_clause(self, clause: ContractClause) -> List[Dict[str, Any]]:
        """Extract obligations from a single clause."""
        obligations = []
        sentence = clause.clause_text.lower()

        # Check for obligation markers
        obligation_markers = ["shall", "must", "will", "agrees to", "obligated to"]
        has_marker = any(marker in sentence for marker in obligation_markers)

        if not has_marker:
            return obligations

        # Determine frequency
        frequency = "ONE_TIME"
        for freq_name, freq_data in self.FREQUENCY_PATTERNS.items():
            for pattern in freq_data["patterns"]:
                if re.search(pattern, clause.clause_text, re.IGNORECASE):
                    frequency = freq_name
                    break

        # Extract responsible party (simplified)
        responsible_party = "Unknown"
        # In production, would use NER or clause party analysis

        # Extract due date
        due_date = None
        if frequency == "ONE_TIME":
            # For one-time obligations, due date might be contract expiry
            due_date = "contract_expiry"
        elif frequency == "MONTHLY":
            due_date = "monthly_cycle"
        elif frequency == "QUARTERLY":
            due_date = "quarterly_cycle"
        elif frequency == "ANNUAL":
            due_date = "anniversary_date"

        # Extract description (remove obligation markers)
        description = clause.clause_text
        for marker in obligation_markers:
            description = description.replace(marker, "").replace(marker.capitalize(), "")

        description = description.strip().rstrip(",").rstrip(".")
        if len(description) < 20:
            return obligations  # Too short to be a meaningful obligation

        obligation = {
            "description": description,
            "responsible_party": responsible_party,
            "frequency": frequency,
            "due_date": due_date,
            "related_clause_id": str(clause.id),
            "ai_confidence": 0.75,
        }

        obligations.append(obligation)
        return obligations

    def _deduplicate_obligations(self, obligations: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Remove duplicate obligations."""
        seen = set()
        unique = []

        for obligation in obligations:
            # Create a key based on description + frequency
            key = f"{obligation['description'][:60]}|{obligation['frequency']}"
            if key not in seen:
                seen.add(key)
                unique.append(obligation)

        return unique