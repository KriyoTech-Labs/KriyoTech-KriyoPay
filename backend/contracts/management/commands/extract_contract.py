from django.core.management.base import BaseCommand
from django.db import transaction
from django.conf import settings
import os
import logging

from contracts.models import Contract, ContractDocument
from accounts.models import User
from contracts.ai.invoice_extraction import extract_invoice_from_document

logger = logging.getLogger(__name__)


# ── OCR and Document Extraction ─────────────────────────────────────────────

try:
    import fitz  # PyMuPDF
    PYMUPDF_AVAILABLE = True
except ImportError:
    PYMUPDF_AVAILABLE = False

try:
    from docx import Document as DocxDocument
    PYDOCX_AVAILABLE = True
except ImportError:
    PYDOCX_AVAILABLE = False


# ── Text Extraction Helpers ────────────────────────────────────────────────

def extract_text_from_pdf(file_path: str) -> dict:
    """Extract text and metadata from a PDF document using PyMuPDF."""
    if not PYMUPDF_AVAILABLE:
        return {"success": False, "error": "PyMuPDF not available", "text": ""}

    try:
        doc = fitz.open(file_path)
        full_text = ""
        page_texts = []
        metadata = {
            "num_pages": len(doc),
            "title": doc.metadata.get("title", "") if doc.metadata else "",
            "author": doc.metadata.get("author", "") if doc.metadata else "",
            "subject": doc.metadata.get("subject", "") if doc.metadata else "",
        }

        for page_num in range(len(doc)):
            page = doc[page_num]
            text = page.get_text("text")
            page_texts.append({
                "page_number": page_num + 1,
                "text": text,
            })
            full_text += text + "\n"

        doc.close()

        return {
            "success": True,
            "num_pages": len(doc_texts) if False else len(doc),
            "full_text": full_text.strip(),
            "page_texts": page_texts,
            "metadata": metadata,
        }
    except Exception as e:
        logger.error(f"PDF extraction error for {file_path}: {e}")
        return {"success": False, "error": str(e), "text": ""}


def extract_text_from_docx(file_path: str) -> dict:
    """Extract text from a DOCX document."""
    if not PYDOCX_AVAILABLE:
        return {"success": False, "error": "python-docx not available", "text": ""}

    try:
        doc = DocxDocument(file_path)
        full_text = ""
        page_texts = []

        # DOCX doesn't have explicit pages, but we can track paragraphs
        for i, paragraph in enumerate(doc.paragraphs):
            full_text += paragraph.text + "\n"

        # Estimate "pages" based on number of paragraphs
        estimated_pages = max(1, len(doc.paragraphs) // 50)

        doc.close()

        return {
            "success": True,
            "num_pages": estimated_pages,
            "full_text": full_text.strip(),
            "page_texts": page_texts,
            "metadata": {
                "num_paragraphs": len(doc.paragraphs),
            },
        }
    except Exception as e:
        logger.error(f"DOCX extraction error for {file_path}: {e}")
        return {"success": False, "error": str(e), "text": ""}


def extract_text_from_file(file_path: str, filename: str) -> dict:
    """Extract text from any supported document file."""
    ext = os.path.splitext(filename)[1].lower()

    if ext == ".pdf":
        return extract_text_from_pdf(file_path)
    elif ext == ".docx":
        return extract_text_from_docx(file_path)
    elif ext == ".doc":
        # TODO: Use antiword or similar for .doc files
        return {"success": False, "error": ".doc format not yet supported", "text": ""}
    elif ext in [".txt", ".text"]:
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                text = f.read()
            return {
                "success": True,
                "num_pages": 1,
                "full_text": text,
                "page_texts": [{"page_number": 1, "text": text}],
                "metadata": {"encoding": "utf-8"},
            }
        except Exception as e:
            return {"success": False, "error": str(e), "text": ""}
    else:
        return {"success": False, "error": f"Unsupported format: {ext}"}


# ── Contract Document Processing ────────────────────────────────────────────

def process_contract_document(contract_document: ContractDocument, user: User) -> dict:
    """Process a contract document: extract text, update status, trigger analysis."""
    file_path = contract_document.document.path
    filename = os.path.basename(file_path)

    # Step 1: Extract text from document
    extraction_result = extract_text_from_file(file_path, filename)

    if not extraction_result["success"]:
        contract_document.extraction_status = "FAILED"
        contract_document.save(update_fields=["extraction_status"])
        return {
            "success": False,
            "error": extraction_result.get("error", "Unknown extraction error"),
        }

    # Step 2: Update document metadata
    contract_document.extracted_metadata = {
        "full_text_length": len(extraction_result["full_text"]),
        "num_pages": extraction_result.get("num_pages", 1),
        "extraction_method": "PyMuPDF" if PYMUPDF_AVAILABLE else "fallback",
    }

    # Step 3: Save page-level text for search/indexing
    # In a full implementation, would store in search index
    contract_document.extraction_status = "EXTRACTED"
    contract_document.save(update_fields=["extraction_status", "extracted_metadata"])

    # Step 4: Trigger AI analysis (placeholder - would call background task)
    # TODO: Call AI analysis pipeline (clause extraction, risk detection, etc.)

    return {
        "success": True,
        "num_pages": extraction_result.get("num_pages", 1),
        "full_text": extraction_result["full_text"][:1000] + "..." if len(extraction_result["full_text"]) > 1000 else extraction_result["full_text"],
        "extraction_method": extraction_result.get("extraction_method", "unknown"),
        "message": "Document extracted successfully. AI analysis ready to be triggered.",
    }


# ── Django Management Command ───────────────────────────────────────────────

class Command(BaseCommand):
    help = "Extract text from contract documents and update status"

    def add_arguments(self, parser):
        parser.add_argument(
            "--contract-id",
            type=uuid.UUID,
            help="Contract ID to process documents for",
        )
        parser.add_argument(
            "--document-id",
            type=uuid.UUID,
            help="Specific document ID to process (processes all if omitted)",
        )
        parser.add_argument(
            "--user-id",
            type=uuid.UUID,
            help="User ID triggering the extraction",
        )
        parser.add_argument(
            "--extract-invoices",
            action="store_true",
            help="Extract invoice data from contract documents",
        )

    def handle(self, *args, **options):
        contract_id = options.get("contract_id")
        document_id = options.get("document_id")
        user_id = options.get("user_id")
        extract_invoices = options.get("extract_invoices", False)

        try:
            from accounts.models import User as UserModel
            user = UserModel.objects.get(pk=user_id) if user_id else None
        except Exception:
            user = None

        # Get contracts to process
        if contract_id:
            contracts = Contract.objects.filter(pk=contract_id)
        else:
            # Process all contracts with unprocessed documents
            contracts = Contract.objects.filter(
                documents__extraction_status="PENDING"
            ).distinct()

            if not contracts.exists():
                self.stdout.write(self.style.SUCCESS("No contracts with pending extraction found."))
                return

        total_processed = 0
        total_failed = 0

        for contract in contracts:
            # Determine which documents to process
            documents = contract.documents.all()
            if document_id:
                documents = documents.filter(pk=document_id)

            for document in documents:
                self.stdout.write(f"Processing: {contract.contract_number} - {document.version}")

                try:
                    # Step 1: Extract text from document
                    result = process_contract_document(document, user)
                    
                    if not result["success"]:
                        total_failed += 1
                        self.stdout.write(
                            self.style.ERROR(f"  ✗ Text extraction failed: {result.get('error', 'unknown')}")
                        )
                        continue
                    
                    total_processed += 1
                    
                    # Step 2: Optionally extract invoice data
                    if extract_invoices:
                        self.stdout.write("  → Extracting invoice data...")
                        try:
                            invoice_result = extract_invoice_from_document(document)
                            
                            if result["success"] and invoice_result["success"]:
                                invoice_data = invoice_result["invoice_data"]
                                self.stdout.write(
                                    self.style.SUCCESS(
                                        f"  ✓ Invoice extracted: {invoice_data.get('invoice_number', 'N/A')}"
                                    )
                                    )
                                total_processed += 1
                            else:
                                error_msg = invoice_result.get("error", "Unknown error")
                                self.stdout.write(
                                    self.style.ERROR(f"  ✗ Invoice extraction failed: {error_msg}")
                                )
                                total_failed += 1
                        except Exception as e:
                            total_failed += 1
                            logger.error(f"Error extracting invoice from document {document.id}: {e}")
                            self.stdout.write(
                                self.style.ERROR(f"  ✗ Error: {str(e)[:100]}")
                            )
                    else:
                        self.stdout.write(
                            self.style.SUCCESS(
                                f"  ✓ Extracted {result['num_pages']} pages from {document.version}"
                            )
                        )
                    
                except Exception as e:
                    total_failed += 1
                    logger.error(f"Error processing document {document.id}: {e}")
                    self.stdout.write(
                        self.style.ERROR(f"  ✗ Error: {str(e)}")
                    )

        self.stdout.write(
            self.style.SUCCESS(
                f"\nProcessed: {total_processed} successful, {total_failed} failed"
            )
        )