"""Celery tasks for contract AI analysis and processing."""

from __future__ import absolute_import, unicode_literals

# Import tasks from the ai submodule for advanced NLP
from .ai.clause_extraction import *
from .ai.risk_detection import *
from .financial.contract_financial_intelligence import *

# Background task: extract contract text
from .management.commands.extract_contract import extract_text_from_file as _extract_text_from_file
from .management.commands.run_ai_analysis import run_full_ai_analysis as _run_full_ai_analysis

# Make functions available at module level for import
extract_contract_text = _extract_text_from_file
run_full_ai_analysis = _run_full_ai_analysis


# Optional: Periodic task for checking expiring contracts
# This would be registered in Celery Beat schedule

# Task: check contracts expiring within next 90 days
# check_expiry = None  # Defined in beat schedule

# Task: process pending AI analysis queue
# process_ai_queue = None

# Task: send obligation reminders
# send_obligation_reminders = None