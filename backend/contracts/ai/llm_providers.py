"""
LLM Provider Abstraction Layer for Contract AI Analysis.

This module provides a unified interface for different LLM providers (OpenAI, Anthropic,
Google Gemini) while maintaining compatibility with the existing keyword-based AI pipeline.

All AI output is marked as recommendations for human review, not legal advice.
"""

import logging
import json
import time
from typing import Dict, Any, Optional, List, Union

from django.conf import settings

logger = logging.getLogger(__name__)

# ── LLM Provider Configuration ─────────────────────────────────────────────

class LLMEngine:
    """Base class for LLM engine implementations."""
    
    def __init__(self, name: str, model_name: str, api_key_env: str):
        self.name = name
        self.model_name = model_name
        self.api_key_env = api_key_env
        self.api_key = self._load_api_key()
        self._last_request_time = 0
        self.rpm_limit = 60  # Requests per minute default
        self.tpm_limit = 100000  # Tokens per minute default
    
    def _load_api_key(self) -> Optional[str]:
        """Load API key from Django settings or environment."""
        key = getattr(settings, f'{self.name.upper()}_API_KEY', None)
        if not key:
            import os
            key = os.environ.get(self.api_key_env)
        return key
    
    def _rate_limit(self):
        """Basic rate limiting between requests."""
        elapsed = time.time() - self._last_request_time
        min_interval = 60.0 / self.rpm_limit if self.rpm_limit > 0 else 0
        if elapsed < min_interval:
            time.sleep(min_interval - elapsed)
        self._last_request_time = time.time()
    
    def generate(self, prompt: str, **kwargs) -> Optional[str]:
        """Generate text from the LLM. Must be implemented by subclasses."""
        raise NotImplementedError()


# ── OpenAI Provider ───────────────────────────────────────────────────────

try:
    import openai
    OPENAI_AVAILABLE = True
except ImportError:
    OPENAI_AVAILABLE = False

class OpenAIEngine(LLMEngine):
    """OpenAI GPT engine for contract analysis."""
    
    def __init__(self, model_name: str = "gpt-4o-mini"):
        super().__init__(
            name="openai",
            model_name=model_name,
            api_key_env="OPENAI_API_KEY"
        )
        if OPENAI_AVAILABLE:
            openai.api_key = self.api_key
        else:
            logger.warning("openai package not installed")
    
    def generate(self, prompt: str, temperature: float = 0.0, 
                 max_tokens: int = 4000, response_format: str = "text") -> Optional[Dict[str, Any]]:
        """Generate completion using OpenAI API."""
        if not OPENAI_AVAILABLE or not self.api_key:
            logger.error("OpenAI not configured or package not available")
            return None
        
        try:
            self._rate_limit()
            
            response = openai.ChatCompletion.create(
                model=self.model_name,
                messages=[{"role": "user", "content": prompt}],
                temperature=temperature,
                max_tokens=max_tokens,
                response_format={"type": response_format},
            )
            
            return {
                "success": True,
                "content": response.choices[0].message.content,
                "usage": {
                    "prompt_tokens": response.usage.prompt_tokens,
                    "completion_tokens": response.usage.completion_tokens,
                    "total_tokens": response.usage.total_tokens,
                },
                "model": response.model,
                "finish_reason": response.choices[0].finish_reason,
            }
        except Exception as e:
            logger.error(f"OpenAI API error: {e}")
            return {
                "success": False,
                "error": str(e),
            }


# ── Anthropic Provider ──────────────────────────────────────────────────

try:
    import anthropic
    ANTHROPIC_AVAILABLE = True
except ImportError:
    ANTHROPIC_AVAILABLE = False

class AnthropicEngine(LLMEngine):
    """Anthropic Claude engine for contract analysis."""
    
    def __init__(self, model_name: str = "claude-3-haiku-20240307"):
        super().__init__(
            name="anthropic",
            model_name=model_name,
            api_key_env="ANTHROPIC_API_KEY"
        )
        if ANTHROPIC_AVAILABLE:
            self.client = anthropic.Anthropic(api_key=self.api_key)
        else:
            logger.warning("anthropic package not installed")
    
    def generate(self, prompt: str, temperature: float = 0.0, 
                 max_tokens: int = 4000, system: str = "") -> Optional[Dict[str, Any]]:
        """Generate completion using Anthropic API."""
        if not ANTHROPIC_AVAILABLE or not self.api_key:
            logger.error("Anthropic not configured or package not available")
            return None
        
        try:
            self._rate_limit()
            
            response = self.client.messages.create(
                model=self.model_name,
                max_tokens=max_tokens,
                temperature=temperature,
                system=system,
                messages=[{"role": "user", "content": prompt}],
            )
            
            return {
                "success": True,
                "content": response.content[0].text if response.content else "",
                "usage": {
                    "input_tokens": response.usage.input_tokens,
                    "output_tokens": response.usage.output_tokens,
                } if hasattr(response, 'usage') else {},
                "model": response.model,
            }
        except Exception as e:
            logger.error(f"Anthropic API error: {e}")
            return {
                "success": False,
                "error": str(e),
            }


# ── Google Gemini Provider ──────────────────────────────────────────────

try:
    import google.generativeai as genai
    GEMINI_AVAILABLE = True
except ImportError:
    GEMINI_AVAILABLE = False

class GeminiEngine(LLMEngine):
    """Google Gemini engine for contract analysis."""
    
    def __init__(self, model_name: str = "gemini-1.5-flash"):
        super().__init__(
            name="gemini",
            model_name=model_name,
            api_key_env="GEMINI_API_KEY"
        )
        if GEMINI_AVAILABLE:
            genai.configure(api_key=self.api_key)
        else:
            logger.warning("google-generativeai package not installed")
    
    def generate(self, prompt: str, temperature: float = 0.0, 
                 max_output_tokens: int = 4000) -> Optional[Dict[str, Any]]:
        """Generate content using Gemini API."""
        if not GEMINI_AVAILABLE or not self.api_key:
            logger.error("Gemini not configured or package not available")
            return None
        
        try:
            self._rate_limit()
            
            model = genai.GenerativeModel(self.model_name)
            response = model.generate_content(
                prompt,
                generation_config=genai.GenerationConfig(
                    temperature=temperature,
                    max_output_tokens=max_output_tokens,
                )
            )
            
            return {
                "success": True,
                "content": response.text if response.text else "",
                "usage": {
                    "prompt_tokens": response.usage_metadata.prompt_token_count if hasattr(response, 'usage_metadata') else None,
                    "completion_tokens": response.usage_metadata.candidates_token_count if hasattr(response, 'usage_metadata') else None,
                    "total_tokens": None,
                } if hasattr(response, 'usage_metadata') else {},
                "model": self.model_name,
            }
        except Exception as e:
            logger.error(f"Gemini API error: {e}")
            return {
                "success": False,
                "error": str(e),
            }


# ── Provider Factory ─────────────────────────────────────────────────────

class LLMRouter:
    """Routes LLM requests to the appropriate provider."""
    
    PROVIDERS = {
        "openai": OpenAIEngine,
        "anthropic": AnthropicEngine,
        "gemini": GeminiEngine,
    }
    
    @classmethod
    def get_engine(
        cls, 
        provider: str = None, 
        model: str = None
    ) -> Optional[LLMEngine]:
        """Get an LLM engine instance for the specified provider."""
        if not provider:
            # Auto-detect based on available API keys
            provider = cls._detect_provider()
        
        if not provider or provider not in cls.PROVIDERS:
            logger.warning(f"No LLM provider configured. Available: {list(cls.PROVIDERS.keys())}")
            return None
        
        engine_class = cls.PROVIDERS[provider]
        try:
            engine = engine_class(model_name=model or cls._get_default_model(provider))
            return engine
        except Exception as e:
            logger.error(f"Failed to initialize LLM engine {provider}: {e}")
            return None
    
    @classmethod
    def _detect_provider(cls) -> Optional[str]:
        """Auto-detect which LLM provider has API keys configured."""
        for provider in cls.PROVIDERS.keys():
            engine_class = cls.PROVIDERS[provider]
            # Try to instantiate to check if API key is available
            try:
                if provider == "openai":
                    from django.conf import settings
                    if getattr(settings, 'OPENAI_API_KEY', None) or \
                       (hasattr(__import__('os'), 'environ') and __import__('os').environ.get('OPENAI_API_KEY')):
                        return provider
                elif provider == "anthropic":
                    from django.conf import settings
                    if getattr(settings, 'ANTHROPIC_API_KEY', None) or \
                       (hasattr(__import__('os'), 'environ') and __import__('os').environ.get('ANTHROPIC_API_KEY')):
                        return provider
                elif provider == "gemini":
                    from django.conf import settings
                    if getattr(settings, 'GEMINI_API_KEY', None) or \
                       (hasattr(__import__('os'), 'environ') and __import__('os').environ.get('GEMINI_API_KEY')):
                        return provider
            except Exception:
                continue
        return None
    
    @classmethod
    def _get_default_model(cls, provider: str) -> str:
        """Get the default model for the specified provider."""
        defaults = {
            "openai": "gpt-4o-mini",
            "anthropic": "claude-3-haiku-20240307",
            "gemini": "gemini-1.5-flash",
        }
        return defaults.get(provider, "gpt-4o-mini")


# ── Prompt Templates for Contract Analysis ───────────────────────────────

# Prompt templates for various contract analysis tasks

CLAUSE_EXTRACTION_PROMPT = """You are a legal AI assistant specialized in contract analysis. 
Extract all meaningful clauses from the following contract text. For each clause, provide:
1. A short title/description
2. The clause category (from this list: parties_involved, effective_date, expiration_date, 
   renewal_terms, termination_clauses, payment_terms, liability_limitations, confidentiality, 
   service_level_agreements, dispute_resolution, price_escalation, non_compete, audit_rights, other)
3. The risk classification (critical, high, medium, low, informational) based on legal risk
4. The exact clause text
5. A confidence score from 0.0 to 1.0
6. A brief explanation of the clause's purpose and business implications

Return the results in JSON format with a "clauses" array containing these fields for each clause.

CONTRACT TEXT:
{contract_text}

IMPORTANT: Return ONLY valid JSON. Do not include any reasoning, explanations, or text outside the JSON.
"""

RISK_DETECTION_PROMPT = """You are a legal AI assistant specialized in contract risk analysis. 
Analyze the following contract text and identify potential legal risks. For each risk found, provide:
1. A risk ID (unique identifier within this contract)
2. A title describing the risk
3. The severity level (critical, high, medium, low, informational)
4. The risk category (liability, renewal, financial, termination, data_protection, compliance, 
   SLA, balance, completeness)
5. A detailed description of the risk and potential business impact
6. A suggested action for mitigation or review
7. The specific clause or section reference
8. A confidence score from 0.0 to 1.0

Also provide a summary at the end:
- Total risks found by severity
- Total risks found by category
- Most critical risk identified

CONTRACT TEXT:
{contract_text}

IMPORTANT: Return valid JSON. Include a "summary" key with the summary statistics.
"""

OBLIGATION_EXTRACTION_PROMPT = """You are a legal AI assistant specialized in contract analysis. 
Extract all contractual obligations from the following text. For each obligation, provide:
1. A description of the obligation
2. The responsible party (which party is obligated)
3. The frequency type (one_time, monthly, quarterly, annual, event_based)
4. The due date or timeframe (if specified)
5. The obligation marker found (shall, must, will, agrees to, obligated to)
6. A confidence score from 0.0 to 1.0
7. Any related entities or conditions

Return the results in JSON format with an "obligations" array containing these fields for each obligation.

CONTRACT TEXT:
{contract_text}

IMPORTANT: Return ONLY valid JSON. Do not include any reasoning outside the JSON.
"""

SLA_EXTRACTION_PROMPT = """You are a legal AI assistant specialized in contract analysis. 
Extract all Service Level Agreement (SLA) terms from the following contract text. For each SLA, provide:
1. The SLA metric (availability, response_time, throughput, precision, latency, or other)
2. The target value (e.g., "99.5%", "< 2 hours", "1000 req/s")
3. A description of the SLA commitment
4. The confidence score from 0.0 to 1.0
5. Whether this is a primary SLA (true/false)

Return the results in JSON format with an "slas" array containing these fields for each SLA.

CONTRACT TEXT:
{contract_text}

IMPORTANT: Return ONLY valid JSON.
"""

FINANCIAL_ANALYSIS_PROMPT = """You are a legal AI assistant specialized in contract financial analysis. 
Analyze the following contract text and extract financial information. For the overall contract, provide:
1. The total contract value (if mentioned, otherwise null)
2. The currency (INR, USD, EUR, GBP, or other)
3. Payment terms analysis (net days, early payment discounts, payment frequency)
4. Key financial milestones (effective date, expiry date, renewal dates)
5. Estimated annual value
6. Any penalty or liquidated damages clauses with amounts if specified
7. Financial risk factors identified (unlimited liability, excessive penalties, etc.)

Also list any identified obligations with financial impact:
- Obligation description
- Financial impact estimate (annual or one-time)
- Responsible party

Return the results in JSON format with "contract_financials" and "obligations" keys.

CONTRACT TEXT:
{contract_text}

IMPORTANT: Return ONLY valid JSON.
"""

CONTRACT_COMPARISON_PROMPT = """You are a legal AI assistant specialized in contract comparison. 
Compare the following two contracts and identify differences and similarities. For each contract, 
provide a summary, then identify:

1. Differences in key terms (payment, liability, termination, renewal, SLA)
2. Similarities in structure or terms
3. Relative risk assessment (which contract has higher risk factors)
4. Value comparison (which is higher value, or if comparable)
5. Recommendations for aligning terms

Return the results in JSON format with "contract_1_summary", "contract_2_summary", 
"differences", "similarities", "risk_comparison", and "recommendations" keys.

CONTRACT TEXT 1:
{contract_1_text}

CONTRACT TEXT 2:
{contract_2_text}

IMPORTANT: Return ONLY valid JSON.
"""

ASSISTANT_QUERY_PROMPT = """You are a legal AI assistant for the KriyoConnect Contract Lifecycle Management system. 
Answer the user's question based on the contract context provided below. The AI's role is to 
provide information and insights from the contract documents - all outputs are recommendations 
for human review, not legal advice.

Context: You have access to the following contract information:
- Contract title and number
- Key dates (effective, expiry, renewal)
- Counterparty
- Extracted clauses with categories and risk classifications
- Identified risks with severity levels
- Contractual obligations with due dates
- SLA terms and metrics

User question: {user_question}

Guidelines:
1. Answer based strictly on the provided contract context
2. If the answer cannot be determined from the context, say so clearly
3. Cite specific clauses, risks, or obligations when supporting your answer
4. Mark all outputs as AI recommendations for human review
5. Do not provide legal advice - suggest consulting legal counsel for important decisions
6. If asking for multi-sentence answers, provide a concise summary first, then details
7. If the context doesn't contain sufficient information, state what additional information would be helpful

Answer:"""