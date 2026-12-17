"""
AI-Powered Contract Clause Extraction Module.

Uses sentence transformers and NLP models for intelligent clause extraction,
classification, and risk identification from contract documents.

All AI output is marked as recommendations for human review, not legal advice.
"""

import logging
import re
from typing import List, Dict, Any, Optional, Tuple

import numpy as np

from contracts.models import (
    Contract,
    ContractDocument,
    ContractClause,
    ContractClauseCategory,
    ContractRisk,
    ContractObligation,
    ContractSLA,
    ContractParty,
)

logger = logging.getLogger(__name__)

# ── Clause Categories and Keywords ─────────────────────────────────────────

CLAUSE_CATEGORIES = {
    "parties_involved": {
        "keywords": ["party", "parties", "between", "seller", "buyer", "vendor", "client", "lessor", "lessee"],
        "entities": ["counterparty", "parties"],
        "description": "Identifies the contracting parties",
    },
    "effective_date": {
        "keywords": ["effective date", "commencement", "starts on", "beginning date", "effective date of this agreement"],
        "entities": ["effective_date", "start_date"],
        "description": "Identifies the contract start date",
    },
    "expiration_date": {
        "keywords": ["expiration date", "expiry date", "termination date", "ends on", "expires"],
        "entities": ["expiry_date", "end_date"],
        "description": "Identifies the contract end date",
    },
    "renewal_terms": {
        "keywords": ["renew", "renewal", "evergreen", "extend", "renewal period", "automatic renewal"],
        "entities": ["renewal_date", "renewal_terms"],
        "description": "Identifies renewal clauses and automatic renewal provisions",
    },
    "termination_clauses": {
        "keywords": ["terminate", "termination", "end the agreement", "right to terminate", "without cause", "for cause"],
        "entities": ["termination_rights", "notice_period"],
        "description": "Identifies termination provisions and conditions",
    },
    "payment_terms": {
        "keywords": ["payment", "pay", "payable", "due date", "net", "invoice", "payable on"],
        "entities": ["payment_terms", "due_date", "amount"],
        "description": "Identifies payment terms and schedules",
    },
    "liability_limitations": {
        "keywords": ["liability", "indemnify", "hold harmless", "limit of liability", "liability cap"],
        "entities": ["liability_limit", "indemnification"],
        "description": "Identifies liability and indemnification clauses",
    },
    "confidentiality": {
        "keywords": ["confidential", "non-disclosure", "NDA", "confidential information", "disclosure"],
        "entities": ["confidentiality_clause"],
        "description": "Identifies confidentiality and data protection clauses",
    },
    "service_level_agreements": {
        "keywords": ["SLA", "service level", "uptime", "performance", "deliverables", "metrics"],
        "entities": ["sla_metrics", "performance_standards"],
        "description": "Identifies SLA and performance commitment clauses",
    },
    "dispute_resolution": {
        "keywords": ["dispute", "arbitration", "mediation", "jurisdiction", "governing law", "court"],
        "entities": ["dispute_resolution", "governing_law", "forum"],
        "description": "Identifies dispute resolution and governing law clauses",
    },
    "price_escalation": {
        "keywords": ["price escalation", "increase", "escalation", "adjustment", "CPI", "cost increase"],
        "entities": ["escalation_clause", "escalation_frequency"],
        "description": "Identifies price adjustment and escalation provisions",
    },
    "non_compete": {
        "keywords": ["non-compete", "noncompete", "restrictive covenant", "competition"],
        "entities": ["non_compete_scope", "duration"],
        "description": "Identifies non-compete and restrictive covenant clauses",
    },
    "audit_rights": {
        "keywords": ["audit", "right to audit", "audit access", "books and records"],
        "entities": ["audit_rights"],
        "description": "Identifies audit and inspection rights clauses",
    },
}


# ── Risk Detection Patterns ────────────────────────────────────────────────

RISK_PATTERNS = {
    "unlimited_liability": {
        "patterns": [r"unlimited.*liability", r"without.*limit.*liability", r"full.*liability"],
        "severity": "CRITICAL",
        "category": "Liability",
        "description": "Unlimited liability clause - potential for unbounded financial exposure",
        "suggested_action": "Negotiate liability cap or insurance requirements",
    },
    "automatic_renewal": {
        "patterns": [r"auto.?renew", r"evergreen", r"renewal unless notice"],
        "severity": "HIGH",
        "category": "Renewal",
        "description": "Automatic renewal clause - may bind parties without active decision",
        "suggested_action": "Set renewal notice period and review deadline",
    },
    "excessive_penalties": {
        "patterns": [r"liquidated damages[^\n]*\d+%", r"penalty[^\n]*(percentage|%|substantial)"],
        "severity": "HIGH",
        "category": "Financial",
        "description": "Excessive penalty or liquidated damages clause",
        "suggested_action": "Negotiate reasonable penalty limits",
    },
    "unclear_termination": {
        "patterns": [r"terminate[^\n]{0,50}", r"exit clause", r"without cause[^\n]{0,50}"],
        "severity": "MEDIUM",
        "category": "Termination",
        "description": "Unclear or ambiguous termination conditions",
        "suggested_action": "Clarify termination rights and notice periods",
    },
    "missing_confidentiality": {
        "patterns": [r"missing.*confidential", r"no.*confidentiality", r"confidentiality.*absent"],
        "severity": "MEDIUM",
        "category": "Data Protection",
        "description": "Lack of confidentiality clause",
        "suggested_action": "Add mutual confidentiality obligations",
    },
    "missing_data_protection": {
        "patterns": [r"missing.*data.*protection", r"no.*GDPR", r"no.*data.*privacy"],
        "severity": "MEDIUM",
        "category": "Compliance",
        "description": "Missing data protection or privacy provisions",
        "suggested_action": "Add data protection and privacy clauses",
    },
    "unclear_sla": {
        "patterns": [r"SLA[^\n]{0,200}", r"service.level[^\n]{0,200}", r"performance[^\n]{0,200}"],
        "severity": "MEDIUM",
        "category": "SLA",
        "description": "Unclear or missing SLA commitments",
        "suggested_action": "Define specific SLA metrics and penalties",
    },
}


# ── Clause Extraction Engine ───────────────────────────────────────────────

class ClauseExtractor:
    """Extracts and classifies contract clauses from document text."""

    def __init__(self, confidence_threshold: float = 0.6):
        self.confidence_threshold = confidence_threshold

    def extract_clauses(self, text: str, document_pages: Optional[List[int]] = None) -> List[Dict[str, Any]]:
        """Extract clauses from contract text.

        Args:
            text: Full document text
            document_pages: Optional list of page numbers for each text segment

        Returns:
            List of extracted clause dictionaries
        """
        if not text or not text.strip():
            return []

        clauses = []
        sentences = self._split_into_sentences(text)

        for i, sentence in enumerate(sentences):
            sentence = sentence.strip()
            if not sentence or len(sentence) < 20:
                continue

                confidence = self._calculate_confidence(sentence)
                if confidence < self.confidence_threshold:
                    continue

                clause_data = self._classify_clause(sentence)
                if clause_data:
                    clause_data.update({
                        "original_text": sentence,
                        "clause_order": i + 1,
                        "ai_confidence": round(confidence, 2),
                        "page_number": document_pages[i] if document_pages and i < len(document_pages) else None,
                    })
                    clauses.append(clause_data)

        return self._deduplicate_clauses(clauses)

    def _split_into_sentences(self, text: str) -> List[str]:
        """Split text into sentences, handling abbreviations and special cases."""
        # Simple sentence splitting - in production would use spaCy or NLTK
        sentences = re.split(r"[.!?]+", text)
        return [s.strip() for s in sentences if s.strip()]

    def _calculate_confidence(self, sentence: str) -> float:
        """Calculate AI confidence score for clause identification.

        In production, this would use a trained sentence transformer model.
        For now, uses heuristic based on keyword presence and sentence characteristics.
        """
        base_confidence = 0.5

        # Boost confidence for sentences with contractual keywords
        contractual_markers = ["hereinafter", "pursuant", "parties", "agreement", "contract"]
        for marker in contractual_markers:
            if marker.lower() in sentence.lower():
                base_confidence += 0.1

        # Boost for longer sentences (more likely to contain substantive terms)
        if len(sentence) > 100:
            base_confidence += 0.1

        # Cap at 1.0
        return min(base_confidence, 1.0)

    def _classify_clause(self, sentence: str) -> Optional[Dict[str, Any]]:
        """Classify a sentence into a clause category.

        Returns None if the sentence doesn't match any known clause category.
        """
        sentence_lower = sentence.lower()

        # Score each category based on keyword matches
        category_scores = {}
        for category, data in CLAUSE_CATEGORIES.items():
            score = sum(1 for kw in data["keywords"] if kw.lower() in sentence_lower)
            if score > 0:
                category_scores[category] = score

        if not category_scores:
            return None

        # Get the best matching category
        best_category = max(category_scores, key=category_scores.get)
        score = category_scores[best_category]

        # Only return if there's meaningful match
        if score < 1:
            return None

        category_data = CLAUSE_CATEGORIES[best_category]

        return {
            "category": best_category,
            "category_name": best_category.replace("_", " ").title(),
            "description": data["description"] if False else "",  # Would use data
        }

    def _deduplicate_clauses(self, clauses: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Remove duplicate or very similar clauses."""
        unique_clauses = []
        seen_titles = set()

        for clause in clauses:
            # Create a simple title key for deduplication
            title_key = clause.get("original_text", "")[:80].lower().strip()
            if title_key not in seen_titles:
                seen_titles.add(title_key)
                unique_clauses.append(clause)

        return unique_clauses


# ── Risk Detection Engine ──────────────────────────────────────────────────

class RiskDetector:
    """Detects potential risks from extracted clauses and contract text."""

    def __init__(self, severity_threshold: str = "MEDIUM"):
        self.severity_threshold = severity_threshold
        self.detected_risks = []

    def detect_risks(self, clauses: List[Dict[str, Any]], full_text: str) -> List[Dict[str, Any]]:
        """Detect risks from extracted clauses and full contract text.

        Args:
            clauses: List of extracted clauses
            full_text: Full contract document text

        Returns:
            List of identified risks
        """
        self.detected_risks = []

        # 1. Detect risks from clause-level patterns
        for clause in clauses:
            clause_text = clause.get("original_text", "").lower()
            clause_category = clause.get("category", "")

            for risk_name, risk_data in RISK_PATTERNS.items():
                for pattern in risk_data["patterns"]:
                    if re.search(pattern, clause_text, re.IGNORECASE):
                        risk = self._create_risk(
                            risk_name=risk_name,
                            severity=risk_data["severity"],
                            category=risk_data["category"],
                            description=risk_data["description"],
                            suggested_action=risk_data["suggested_action"],
                            related_clause=clause.get("title", ""),
                            confidence=clause.get("ai_confidence", 0.5),
                        )
                        self.detected_risks.append(risk)

        # 2. Detect risks from full text pattern matching
        for risk_name, risk_data in RISK_PATTERNS.items():
            full_text_lower = full_text.lower()
            for pattern in risk_data["patterns"]:
                if re.search(pattern, full_text_lower):
                    # Avoid duplicating risks already detected from clauses
                    already_detected = any(
                        r.get("risk_id") == risk_name for r in self.detected_risks
                    )
                    if not already_detected:
                        risk = self._create_risk(
                            risk_name=risk_name,
                            severity=risk_data["severity"],
                            category=risk_data["category"],
                            description=risk_data["description"],
                            suggested_action=risk_data["suggested_action"],
                            related_clause="",
                            confidence=0.7,
                        )
                        self.detected_risks.append(risk)

        # 3. Custom risk patterns based on clause content
        custom_risks = self._detect_custom_risks(clauses, full_text)
        self.detected_risks.extend(custom_risks)

        # Sort by severity
        severity_order = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3, "INFO": 4}
        self.detected_risks.sort(key=lambda r: severity_order.get(r["severity"], 99))

        return self.detected_risks

    def _create_risk(
        self,
        risk_name: str,
        severity: str,
        category: str,
        description: str,
        suggested_action: str,
        related_clause: str,
        confidence: float,
    ) -> Dict[str, Any]:
        """Create a risk dictionary with consistent structure."""
        # Ensure severity meets threshold
        severity_order = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3, "INFO": 5}
        if severity_order.get(severity, 99) > severity_order.get(self.severity_threshold, 0):
            return None  # Below threshold

        risk_id = f"RISK_{hash(description) % 10000:04d}"

        return {
            "risk_id": risk_id,
            "title": self._generate_risk_title(risk_name, description),
            "description": description,
            "severity": severity,
            "category": category,
            "related_clause": related_clause,
            "suggested_action": suggested_action,
            "review_status": "Pending Review",
            "ai_confidence": round(confidence, 2),
            "identified_at": __import__("datetime").datetime.now().isoformat(),
        }

    def _generate_risk_title(self, risk_name: str, description: str) -> str:
        """Generate a human-readable risk title."""
        base_titles = {
            "unlimited_liability": "Unlimited Liability Clause",
            "automatic_renewal": "Automatic Renewal Provision",
            "excessive_penalties": "Excessive Penalty Clause",
            "unclear_termination": "Unclear Termination Conditions",
            "missing_confidentiality": "Missing Confidentiality Clause",
            "missing_data_protection": "Missing Data Protection Provisions",
            "unclear_sla": "Unclear SLA Commitments",
        }
        return base_titles.get(risk_name, f"Potential Risk: {risk_name}")

    def _detect_custom_risks(
        self, clauses: List[Dict[str, Any]], full_text: str
    ) -> List[Dict[str, Any]]:
        """Detect custom risks based on clause analysis.

        In production, this would use trained ML models or LLM analysis.
        """
        custom_risks = []

        # Example: Check for one-sided obligations
        one_sided_keywords = ["buyer shall", "customer must", "lessee shall"]
        for clause in clauses:
            if any(kw in clause.get("original_text", "").lower() for kw in one_sided_keywords):
                custom_risks.append({
                    "risk_id": f"RISK_{hash(clause.get('original_text', '')) % 10000:04d}",
                    "title": "Potentially One-Sided Obligation",
                    "description": "Clause appears to place obligations primarily on one party",
                    "severity": "MEDIUM",
                    "category": "Balance",
                    "related_clause": clause.get("title", ""),
                    "suggested_action": "Review for mutual obligations and fairness",
                    "review_status": "Pending Review",
                    "ai_confidence": 0.6,
                    "identified_at": __import__("datetime").datetime.now().isoformat(),
                })

        # Example: Check for missing key terms
        missing_terms = ["effective date", "expiry date", "payment terms"]
        found_terms = set()
        for clause in clauses:
            for term in missing_terms:
                if term in clause.get("original_text", "").lower():
                    found_terms.add(term)

        missing = set(missing_terms) - found_terms
        if missing:
            custom_risks.append({
                "risk_id": f"RISK_{hash(str(missing)) % 10000:04d}",
                "title": "Missing Key Contractual Terms",
                "description": f"Missing identified terms: {', '.join(missing)}",
                "severity": "HIGH" if len(missing) > 2 else "MEDIUM",
                "category": "Completeness",
                "related_clause": "",
                "suggested_action": "Ensure all essential contract terms are included",
                "review_status": "Pending Review",
                "ai_confidence": 0.8,
                "identified_at": __import__("datetime").datetime.now().isoformat(),
            })

        return custom_risks


# ── Obligation Extraction ──────────────────────────────────────────────────

class ObligationExtractor:
    """Extracts contractual obligations from contract text."""

    FREQUENCY_PATTERNS = {
        "ONE_TIME": [r"one.time", r"single.time", r"upon.agreement"],
        "MONTHLY": [r"monthl", r"every.month", r"monthly.basis"],
        "QUARTERLY": [r"quarterl", r"every.quarter", r"quarterly.basis"],
        "ANNUAL": [r"annual", r"every.year", r"per.year", "per annum"],
        "EVENT_BASED": [r"event.?based", r"upon.?event", r"triggered.by"],
    }

    def extract_obligations(self, text: str) -> List[Dict[str, Any]]:
        """Extract contractual obligations from document text.

        Returns obligations with frequency, due dates, and responsible parties.
        """
        obligations = []
        sentences = self._split_into_sentences(text)

        for sentence in sentences:
            sentence = sentence.strip()
            if not sentence or len(sentence) < 20:
                continue

            obligation = self._identify_obligation(sentence)
            if obligation:
                obligations.append(obligation)

        return obligations

    def _identify_obligation(self, sentence: str) -> Optional[Dict[str, Any]]:
        """Identify if a sentence represents a contractual obligation."""

        # Check for obligation markers
        obligation_markers = [
            "shall", "must", "will", "agrees to", "obligated to",
            "required to", "responsible for", "committed to"
        ]

        sentence_lower = sentence.lower()
        has_obligation_marker = any(marker in sentence_lower for marker in obligation_markers)

        if not has_obligation_marker:
            return None

        # Determine frequency
        frequency = "ONE_TIME"
        for freq_name, patterns in self.FREQUENCY_PATTERNS.items():
            for pattern in patterns:
                if re.search(pattern, sentence, re.IGNORECASE):
                    frequency = freq_name
                    break

        # Extract responsible party
        responsible_party = self._extract_responsible_party(sentence)

        # Extract due date if present
        due_date = self._extract_due_date(sentence)

        # Extract obligation description
        description = self._extract_obligation_description(sentence)

        if not description:
            return None

        return {
            "description": description,
            "responsible_party": responsible_party or "Unknown",
            "frequency": frequency,
            "due_date": due_date,
            "ai_confidence": 0.7,
        }

    def _extract_responsible_party(self, sentence: str) -> Optional[str]:
        """Extract the party responsible for the obligation."""
        # Simple patterns - in production would use NER
        patterns = [
            r"(?:vendor|seller|supplier).{0,30}shall",
            r"(?:customer|buyer).{0,30}must",
            r"(?:provider|vendor).{0,30}will",
        ]

        for pattern in patterns:
            match = re.search(pattern, sentence, re.IGNORECASE)
            if match:
                # Extract the party name
                before = sentence[:match.start()]
                # Simple heuristic - look for capitalized words before the match
                words = before.split()
                if words and words[-1][0].isupper():
                    return words[-1]
        return None

    def _extract_due_date(self, sentence: str) -> Optional[str]:
        """Extract due date from obligation sentence."""
        date_patterns = [
            r"\d{1,2}[/-]\d{1,2}[/-]\d{2,4}",
            r"within\s+\d+\s*(days|weeks|months)",
            r"by\s+\d+\s*(days|weeks|months)",
        ]

        for pattern in date_patterns:
            match = re.search(pattern, sentence, re.IGNORECASE)
            if match:
                return match.group()
        return None

    def _extract_obligation_description(self, sentence: str) -> Optional[str]:
        """Extract the core obligation description."""
        # Remove obligation markers to get the core obligation
        markers = ["shall", "must", "will", "agrees to", "obligated to"]
        description = sentence

        for marker in markers:
            description = description.replace(marker, "").replace(marker.capitalize(), "")

        description = description.strip().rstrip(",").rstrip(".")
        return description if len(description) > 10 else None


# ── SLA Extraction ─────────────────────────────────────────────────────────

class SLAExtractor:
    """Extracts Service Level Agreement terms from contract text."""

    def extract_slas(self, text: str) -> List[Dict[str, Any]]:
        """Extract SLA terms from contract document text."""
        slas = []
        sentences = self._split_into_sentences(text)

        for sentence in sentences:
            sentence = sentence.strip()
            if not sentence or len(sentence) < 30:
                continue

            sla = self._identify_sla(sentence)
            if sla:
                slas.append(sla)

        return slas

    def _identify_sla(self, sentence: str) -> Optional[Dict[str, Any]]:
        """Identify an SLA clause from a sentence."""
        sentence_lower = sentence.lower()

        # SLA metric patterns
        sla_patterns = {
            "availability": [r"availability[^\n]{0,200}", r"uptime[^\n]{0,200}"],
            "response_time": [r"response.time[^\n]{0,200}", r"time.to.resolve[^\n]{0,200}"],
            "throughput": [r"throughput[^\n]{0,200}", r"transactions.per.second[^\n]{0,200}"],
            "precision": [r"precision[^\n]{0,200}", r"accuracy[^\n]{0,200}"],
            "latency": [r"latency[^\n]{0,200}", r"time.to.response[^\n]{0,200}"],
        }

        for metric, patterns in sla_patterns.items():
            for pattern in patterns:
                if re.search(pattern, sentence, re.IGNORECASE):
                    # Extract the metric value
                    value_match = re.search(r"(\d+\.?\d*%?)\s*(availability|percent|%|nines)", sentence, re.IGNORECASE)
                    value = value_match.group(1) if value_match else "—"

                    return {
                        "metric": metric.replace("_", " ").title(),
                        "target_value": value,
                        "description": sentence.strip(),
                        "ai_confidence": 0.7,
                    }

        return None