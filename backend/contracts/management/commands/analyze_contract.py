from django.core.management.base import BaseCommand
from django.db import transaction
from contracts.models import Contract, ContractDocument
from accounts.models import User
import logging

logger = logging.getLogger(__name__)


# ── AI Clause Extraction ────────────────────────────────────────────────────

# In a full implementation, this would use:
# - Sentence Transformers for embeddings
# - spaCy for NLP parsing
# - Custom-trained ML models for clause classification
# - Or LLM API calls (OpenAI, Anthropic, etc.)

CLAUSE_CATEGORIES = [
    "Parties Involved",
    "Contract Duration",
    "Effective Date",
    "Expiration/Expiry Date",
    "Renewal Terms",
    "Termination Clauses",
    "Payment Terms",
    "Late Payment Penalties",
    "Liability Limitations",
    "Indemnification",
    "Confidentiality",
    "Data Protection",
    "Intellectual Property",
    "Service Level Agreements",
    "Force Majeure",
    "Dispute Resolution",
    "Jurisdiction & Governing Law",
    "Exclusivity",
    "Non-Compete",
    "Warranty",
    "Insurance Requirements",
    "Audit Rights",
    "Penalty Clauses",
    "Price Escalation Clauses",
]

RISK_KEYWORDS = {
    "unlimited_liability": ["unlimited", "without limit", "unlimited liability", "indemnify and hold harmless"],
    "automatic_renewal": ["auto-renew", "renewal unless notice", "evergreen", "automatic renewal"],
    "excessive_penalties": ["penalty", "liquidated damages", "excessive", "penalty clause"],
    "unclear_termination": ["terminate", "termination", "exit", "without cause"],
    "unclear_sla": ["sla", "service level", "performance", "uptime"],
    "missing_confidentiality": ["confidential", "non-disclosure", "NDA"],
    "missing_data_protection": ["data protection", "privacy", "GDPR", "PIPA"],
}


def extract_clauses_from_text(text: str, document_pages: list = None) -> list:
    """Extract and classify clauses from contract text.
    
    In production, this would use:
    - spaCy NLP parsing
    - Keyword-based clause identification
    - Sentence Transformers for semantic similarity
    - LLM API for complex clause extraction
    """
    clauses = []
    sentences = text.split(". ") if text else []
    
    for sentence in sentences:
        sentence = sentence.strip()
        if not sentence:
            continue
        
        # Simple keyword-based classification
        category = "Other"
        risk = "Low"
        confidence = 0.6
        
        text_lower = sentence.lower()
        
        # Try to categorize based on keywords
        for cat_keywords, cat_name in [
            (["party", "parties", "between", "seller", "buyer", "vendor", "client"], "Parties Involved"),
            (["effective date", "commencement", "starts on"], "Effective Date"),
            (["expiry", "expiration", "expires on", "termination date"], "Expiration/Expiry Date"),
            (["renew", "renewal", "evergreen", "extend"], "Renewal Terms"),
            (["terminate", "termination", "end the agreement"], "Termination Clauses"),
            (["payment", "pay", "payable", "due date"], "Payment Terms"),
            (["penalty", "liquidated damages", "late fee"], "Late Payment Penalties"),
            (["liability", "indemnify", "hold harmless"], "Liability Limitations"),
            (["confidential", "non-disclosure", "NDA"], "Confidentiality"),
            (["data protection", "privacy", "personal data"], "Data Protection"),
            (["SLA", "service level", "uptime", "performance"], "Service Level Agreements"),
            (["force majeure", "caso fortuito"], "Force Majeure"),
            (["jurisdiction", "governing law", "court"], "Jurisdiction & Governing Law"),
            (["exclusivity", "exclusive"], "Exclusivity"),
            (["non-compete", "noncompete", "restrictive covenant"], "Non-Compete"),
            (["warranty", "guarantee"], "Warranty"),
            (["insurance", "coverage"], "Insurance Requirements"),
            (["audit", "right to audit"], "Audit Rights"),
            (["price escalation", "increase", "escalation"], "Price Escalation Clauses"),
        ]:
            for keyword in cat_keywords:
                if keyword in text_lower:
                    category = cat_name
                    break
            if category != "Other":
                break
        
        # Determine risk level based on keywords
        for risk_name, risk_keywords in RISK_KEYWORDS.items():
            for kw in risk_keywords:
                if kw in text_lower:
                    if risk == "Low":
                        risk = "Medium"
                    # Could add more logic here
        
        clauses.append({
            "title": sentence[:100] + ("..." if len(sentence) > 100 else ""),
            "original_text": sentence,
            "category": category,
            "risk_classification": risk,
            "ai_confidence": round(confidence, 2),
            "page_number": document_pages[0] if document_pages else None,
        })
    
    return clauses


def identify_risks_from_clauses(clauses: list) -> list:
    """Identify potential risks from extracted clauses."""
    risks = []
    
    for clause in clauses:
        risk = clause.get("risk_classification", "Low")
        title = clause.get("title", "")
        original_text = clause.get("original_text", "")
        
        # Create risk entry if risk is Medium or above
        if risk in ["Medium", "High", "Critical"]:
            risks.append({
                "risk_id": f"RISK_{hash(original_text) % 10000:04d}",
                "title": f"Potential risk identified in clause",
                "description": f"Clause identified that may present {risk.lower()} risk: {original_text[:200]}",
                "severity": risk,
                "related_clause": title,
                "explanation": "AI-identified for human review",
                "suggested_action": "Review this clause with legal counsel",
                "review_status": "Pending Review",
            })
    
    return risks


# ── Django Management Command ───────────────────────────────────────────────

class Command(BaseCommand):
    help = "Analyze contract with AI: extract clauses and identify risks"

    def add_arguments(self, parser):
        parser.add_argument(
            "--contract-id",
            type=uuid.UUID,
            help="Contract ID to analyze",
        )

    def handle(self, *args, **options):
        contract_id = options.get("contract_id")
        
        if not contract_id:
            self.stderr.write(self.style.ERROR("Contract ID is required"))
            return
        
        try:
            contract = Contract.objects.get(pk=contract_id)
        except Contract.DoesNotExist:
            self.stderr.write(self.style.ERROR(f"Contract {contract_id} not found"))
            return
        
        # Get the current/active document
        try:
            document = contract.documents.get(is_current=True)
        except ContractDocument.DoesNotExist:
            self.stderr.write(self.style.ERROR(f"No current document found for contract {contract_id}"))
            return
        
        self.stdout.write(f"Analyzing contract: {contract.contract_number}")
        self.stdout.write(f"Document: {document.version} ({document.extraction_status})")
        
        if document.extraction_status != "EXTRACTED":
            self.stderr.write(self.style.ERROR("Document must be extracted before analysis"))
            return
        
        # In a real implementation, we would have the full extracted text
        # For now, we'll use a placeholder and demonstrate the pipeline
        
        self.stdout.write("Extracting clauses from document text...")
        
        # TODO: In production, pass the full extracted text to the NLP pipeline
        # For now, use a placeholder
        sample_text = """
        This Agreement is entered into between Party A and Party B effective January 1, 2024.
        The term of this Agreement shall be for a period of one year, expiring on December 31, 2024.
        This Agreement may be renewed for additional periods of one year upon mutual written agreement.
        The SLA requires the vendor to maintain 99.5% availability with penalties for non-compliance.
        The confidential information of both parties shall be protected under this Agreement.
        Late payments shall incur a penalty of 1.5% per month.
        """
        
        self.stdout.write("Extracting clauses...")
        clauses = extract_clauses_from_text(sample_text, document_page=[1])
        
        self.stdout.write(f"Found {len(clauses)} clauses")
        
        for clause in clauses[:5]:  # Show first 5
            self.stdout.write(f"  - {clause['title'][:60]}... (Category: {clause['category']}, Risk: {clause['risk_classification']})")
        
        self.stdout.write("Identifying risks from clauses...")
        risks = identify_risks_from_clauses(clauses)
        
        self.stdout.write(f"Identified {len(risks)} potential risks")
        
        for risk in risks[:5]:  # Show first 5
            self.stdout.write(f"  - [{risk['severity']}] {risk['title']}")
        
        self.stdout.write(
            self.style.SUCCESS(
                f"\nAnalysis complete: {len(clauses)} clauses, {len(risks)} risks identified"
            )
        )
        
        # TODO: Save extracted clauses and risks to database
        # contract.clauses.set(...) or create ContractClause objects
        # contract.risks.set(...) or create ContractRisk objects