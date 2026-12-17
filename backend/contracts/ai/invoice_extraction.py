"""
AI-Powered Invoice Extraction Module.

Extracts structured invoice data from contract documents using:
1. Rule-based pattern matching (fast, no LLM required)
2. LLM-enhanced extraction (OpenAI/Anthropic/Gemini for better accuracy)

All AI output is marked as recommendations for human review, not legal/fiscal advice.
"""

import logging
import re
from typing import List, Dict, Any, Optional, Tuple

from django.conf import settings
from django.core.files.base import ContentFile

from contracts.models import Contract, ContractDocument
from contracts.ai.clause_extraction import ClauseExtractor, CLAUSE_CATEGORIES
from contracts.ai.risk_detection import RiskDetector, RISK_PATTERNS
from django.contrib.auth.models import User

logger = logging.getLogger(__name__)

# ── Invoice Field Patterns ─────────────────────────────────────────────────

# Common invoice field patterns for rule-based extraction
INVOICE_PATTERNS = {
    "invoice_number": {
        "patterns": [
            r"invoice\s*[#:]?\s*(\d+)",
            r"tax invoice[#:]?\s*(\d+)",
            r"bill[#:]?\s*(\d+)",
            r"invoice no[.:]?\s*(\d+)",
            r"\bINV[-\s]?(\d+)",
        ],
        "description": "Invoice number pattern matching",
    },
    "invoice_date": {
        "patterns": [
            r"invoice\s*date[#:]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})",
            r"date[#:]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})",
            r"\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\s*$",
        ],
        "description": "Invoice date pattern matching",
    },
    "due_date": {
        "patterns": [
            r"due\s*date[#:]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})",
            r"payable[#:]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})",
            r"net\s+\d+[^a-z]*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})",
        ],
        "description": "Due date pattern matching",
    },
    "amount": {
        "patterns": [
            r"total[#:]?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*(?:rupees|rs|inr|\$)?" ,
            r"amount[#:]?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*(?:rupees|rs|inr|\$)?" ,
            r"grand[#:]?\s*total[#:]?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)" ,
        ],
        "description": "Total amount pattern matching",
    },
    "currency": {
        "patterns": [
            r"\b(INR|USD|EUR|GBP|AED)\b",
            r"currency[#:]?\s*([A-Z]{3})",
        ],
        "description": "Currency code pattern matching",
    },
    "vendor_name": {
        "patterns": [
            r"from[^·]{0,100}(?:seller|vendor|provider)",
            r"seller[^·]{0,100}",
            r"vendor[^·]{0,100}",
            r"^([A-Z][A-Za-z0-9\s&.]{3,50})",
        ],
        "description": "Vendor name pattern matching",
    },
    "client_name": {
        "patterns": [
            r"to[^·]{0,100}(?:buyer|client|customer)",
            r"bill[^·]{0,100}to[^·]{0,100}",
        ],
        "description": "Client/customer name pattern matching",
    },
}

# ── Invoice Data Structure ─────────────────────────────────────────────────

class ExtractedInvoiceData:
    """Structured invoice data extracted from document text."""
    
    def __init__(self):
        self.invoice_number: Optional[str] = None
        self.invoice_date: Optional[str] = None
        self.due_date: Optional[str] = None
        self.amount: Optional[float] = None
        self.currency: Optional[str] = "INR"
        self.vendor_name: Optional[str] = None
        self.client_name: Optional[str] = None
        "confidence_scores": Dict[str, float] = {}
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary, excluding None values."""
        return {k: v for k, v in self.__dict__.items() if v is not None}
    
    def confidence(self, field: str) -> float:
        """Get confidence score for a field."""
        return self.confidence_scores.get(field, 0.0)


# ── Rule-Based Extraction ─────────────────────────────────────────────────

class RuleBasedInvoiceExtractor:
    """Extracts invoice data using regex pattern matching."""
    
    def __init__(self):
        self.patterns = INVOICE_PATTERNS
    
    def extract(self, text: str) -> ExtractedInvoiceData:
        """Extract invoice data from text using rule-based patterns."""
        data = ExtractedInvoiceData()
        
        # Extract invoice number
        for pattern_name, pattern_data in self.patterns.items():
            for pattern in pattern_data["patterns"]:
                match = re.search(pattern, text, re.IGNORECASE | re.MULTILINE)
                if match:
                    value = match.group(1).strip()
                    # Normalize based on field type
                    if pattern_name == "invoice_number":
                        data.invoice_number = value
                        data.confidence_scores["invoice_number"] = 0.7
                    elif pattern_name == "invoice_date":
                        data.invoice_date = value
                        data.confidence_scores["invoice_date"] = 0.6
                    elif pattern_name == "due_date":
                        data.due_date = value
                        data.confidence_scores["due_date"] = 0.6
                    elif pattern_name == "amount":
                        # Clean the amount value
                        clean_value = re.sub(r"[^\d.]", "", value)
                        try:
                            data.amount = float(clean_value)
                            data.confidence_scores["amount"] = 0.7
                        except ValueError:
                            pass
                    elif pattern_name == "currency":
                        data.currency = value.upper()
                        data.confidence_scores["currency"] = 0.5
                    elif pattern_name == "vendor_name":
                        data.vendor_name = value
                        data.confidence_scores["vendor_name"] = 0.5
                    elif pattern_name == "client_name":
                        data.client_name = value
                        data.confidence_scores["client_name"] = 0.5
        
        return data
    
    def extract_with_context(self, text: str, context_hints: Dict[str, str] = None) -> ExtractedInvoiceData:
        """Extract invoice data with contextual hints to improve accuracy."""
        data = self.extract(text)
        
        if context_hints:
            # Boost confidence for fields that match hints
            for field, hint in context_hints.items():
                if hint and field in data.confidence_scores:
                    data.confidence_scores[field] = min(data.confidence_scores[field] + 0.2, 1.0)
        
        return data


# ── LLM-Enhanced Extraction ──────────────────────────────────────────────

class LlmBasedInvoiceExtractor:
    """Extracts invoice data using LLM providers."""
    
    def __init__(self, engine=None):
        self.engine = engine or self._initialize_engine()
    
    def _initialize_engine(self):
        """Initialize the best available LLM engine."""
        from contracts.ai.llm_integration import get_llm_engine
        engine = get_llm_engine()
        if engine:
            logger.info(f"LLM invoice extraction enabled: {engine.name}")
            return engine
        logger.info("No LLM engine available, using rule-based extraction only")
        return None
    
    def extract(self, text: str, contract_id: str = None) -> Optional[ExtractedInvoiceData]:
        """Extract invoice data using LLM if available."""
        if not self.engine:
            return None
        
        # Use invoice extraction prompt
        from contracts.ai.llm_providers import FINANCIAL_ANALYSIS_PROMPT
        prompt = FINANCIAL_ANALYSIS_PROMPT.format(contract_text=text)
        
        try:
            result = self.engine.generate(
                prompt=prompt,
                temperature=0.0,
                max_tokens=4000,
            )
            
            if result and result.get("success"):
                content = result["content"]
                # Try to parse JSON
                # Remove code block markers
                if "```json" in content:
                    content = content.split("```json")[1].split("```")[0]
                elif "```" in content:
                    content = content.split("```")[1].split("```")[0]
                
                try:
                    parsed = json.loads(content)
                    invoice_data = parsed.get("contract_financials", {})
                    
                    # Transform to our structure
                    extracted = ExtractedInvoiceData()
                    cfin = parsed.get("contract_financials", {})
                    
                    if cfin.get("contract_value"):
                        extracted.amount = float(cfin["contract_value"])
                        extracted.confidence_scores["amount"] = cfin.get("ai_confidence", 0.5)
                    
                    if cfin.get("currency"):
                        extracted.currency = cfin["currency"]
                        extracted.confidence_scores["currency"] = cfin.get("ai_confidence", 0.5)
                    
                    # Extract payment terms for due date inference
                    payment_terms = cfin.get("payment_term_analysis", {})
                    if payment_terms.get("net_days"):
                        # Infer due date based on net days from invoice date
                        extracted.confidence_scores["due_date"] = payment_terms.get("net_days", 0)
                    
                    return extracted
                    
                except json.JSONDecodeError:
                    logger.warning("Failed to parse LLM invoice JSON response")
            
            return None
            
        except Exception as e:
            logger.error(f"LLM invoice extraction error: {e}")
            return None


# ── Hybrid Invoice Extractor ──────────────────────────────────────────────

class HybridInvoiceExtractor:
    """Combines rule-based and LLM-based extraction for best results."""
    
    def __init__(self):
        self.rules = RuleBasedInvoiceExtractor()
        self.llm = LlmBasedInvoiceExtractor()
    
    def extract(self, text: str, contract_id: str = None, use_llm: bool = True) -> ExtractedInvoiceData:
        """Extract invoice data using hybrid approach."""
        # Start with rule-based extraction
        data = self.rules.extract(text)
        
        # Try LLM enhancement if available and requested
        if use_llm and self.llm.engine:
            llm_data = self.llm.extract(text, contract_id)
            if llm_data and llm_data.confidence_scores:
                # Merge LLM results, preferring higher confidence
                for field in llm_data.confidence_scores:
                    if field in data.confidence_scores:
                        # Use the higher confidence score
                        if llm_data.confidence_scores[field] > data.confidence_scores[field]:
                            # Keep the LLM value if its confidence is higher
                            if llm_data.__dict__.get(field) is not None:
                                data.__dict__[field] = llm_data.__dict__[field]
                                data.confidence_scores[field] = llm_data.confidence_scores[field]
                    else:
                        # Field not in rule-based result, add from LLM
                        if llm_data.__dict__.get(field) is not None:
                            data.__dict__[field] = llm_data.__dict__[field]
                            data.confidence_scores[field] = llm_data.confidence_scores[field]
        
        # Minimum confidence threshold
        min_confidence = 0.3
        for field, confidence in data.confidence_scores.items():
            if confidence < min_confidence:
                data.__dict__[field] = None
                # Don't remove from dict, just set value to None
        
        return data


# ── Document OCR Integration ──────────────────────────────────────────────

def extract_invoice_from_document(document: ContractDocument) -> Dict[str, Any]:
    """
    Extract invoice data from a contract document.
    
    This function integrates with the existing document extraction pipeline
    and attempts to pull out invoice-specific data from the document text.
    
    Args:
        document: ContractDocument instance with extracted text metadata
    
    Returns:
        Dict with extracted invoice data and confidence scores
    """
    # Get the full extracted text from document metadata
    extracted_metadata = document.extracted_metadata or {}
    full_text = extracted_metadata.get("full_text", "")
    
    if not full_text:
        return {
            "success": False,
            "error": "No extracted text available. Run text extraction first.",
            "invoice_data": None,
        }
    
    # Initialize hybrid extractor
    extractor = HybridInvoiceExtractor()
    
    # Extract invoice data
    invoice_data = extractor.extract(full_text, str(document.contract_id))
    
    # Build result
    result = {
        "success": True,
        "invoice_data": invoice_data.to_dict() if invoice_data else {},
        "confidence": {
            field: data.confidence_scores.get(field, 0.0)
            for field, data in invoice_data.__dict__.items()
            if data.confidence_scores.get(field, 0) > 0.3
        },
        "extraction_method": "hybrid" if extractor.llm.engine else "rule-based",
    }
    
    # Add metadata about the extraction
    if invoice_data:
        result["extraction_details"] = {
            "invoice_number": invoice_data.invoice_number,
            "invoice_date": invoice_data.invoice_date,
            "due_date": invoice_data.due_date,
            "amount": invoice_data.amount,
            "currency": invoice_data.currency,
            "vendor_name": invoice_data.vendor_name,
        }
    
    return result


# ── Management Command ────────────────────────────────────────────────────

# from django.core.management.base import BaseCommand
# from django.db import transaction
# from contracts.models import ContractDocument
# from contracts.ai.invoice_extraction import extract_invoice_from_document
# import logging
#
# logger = logging.getLogger(__name__)
#
# class Command(BaseCommand):
#     help = "Extract invoice data from contract documents"
#     
#     def add_arguments(self, parser):
#         parser.add_argument(
#             "--contract-id",
#             type=uuid.UUID,
#             help="Contract ID to extract invoice from",
#         )
#         parser.add_argument(
#             "--document-id",
#             type=uuid.UUID,
#             help="Specific document ID to process (processes all if omitted)",
#         )
#         
#     def handle(self, *args, **options):
#         contract_id = options.get("contract-id")
#         document_id = options.get("document-id")
#         
#         # Get contracts to process
#         if contract_id:
#             contracts = Contract.objects.filter(pk=contract_id)
#         else:
#             contracts = Contract.objects.filter(
#                 documents__extraction_status="EXTRACTED"
#             ).distinct()
#         
#         total_processed = 0
#         total_failed = 0
#         
#         for contract in contracts:
#             # Determine which documents to process
#             documents = contract.documents.all()
#             if document_id:
#                 documents = documents.filter(pk=document_id)
#             
#             for document in documents:
#                 if document.extraction_status != "EXTRACTED":
#                     total_failed += 1
#                     continue
#                 
#                 self.stdout.write(f"Processing: {contract.contract_number} - {document.version}")
#                 
#                 try:
#                     result = extract_invoice_from_document(document)
#                     
#                     if result["success"]:
#                         total_processed += 1
#                         self.stdout.write(
#                             self.style.SUCCESS(
#                                 f"  ✓ Invoice extracted: {result['invoice_data'].get('invoice_number', 'N/A')}"
#                             )
#                         )
#                         # Optionally save invoice data to the contract or a new model
#                     else:
#                         total_failed += 1
#                         self.stdout.write(
#                             self.style.ERROR(f"  ✗ Extraction failed: {result.get('error', 'unknown')}")
#                         )
#                 except Exception as e:
#                     total_failed += 1
#                     logger.error(f"Error processing document {document.id}: {e}")
#                     self.stdout.write(
#                         self.style.ERROR(f"  ✗ Error: {str(e)[:100]}")
#                     )
#         
#         self.stdout.write(
#             self.style.SUCCESS(
#                 f"\nProcessed: {total_processed} successful, {total_failed} failed"
#             )
#         )