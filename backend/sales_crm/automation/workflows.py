"""
Pre-built Automation Workflow Templates
"""
from typing import Dict, Any, List


# ============================================================
# Workflow Templates
# ============================================================

WORKFLOW_TEMPLATES = {
    'new_lead_nurture': {
        'name': 'New Lead Nurture Sequence',
        'description': 'Automated follow-up sequence for new leads',
        'trigger': 'LEAD_CREATED',
        'trigger_config': {},
        'steps': [
            {
                'name': 'immediate_email',
                'type': 'send_email',
                'delay_seconds': 0,
                'config': {
                    'template_id': '{{welcome_template_id}}',
                }
            },
            {
                'name': 'create_followup_task',
                'type': 'create_task',
                'delay_seconds': 0,
                'config': {
                    'title': 'Follow up with {{first_name}} {{last_name}}',
                    'type': 'CALL',
                    'priority': 'HIGH',
                    'due_in_days': 1,
                }
            },
            {
                'name': 'day3_email',
                'type': 'send_email',
                'delay_seconds': 259200,  # 3 days
                'config': {
                    'template_id': '{{followup_template_id}}',
                }
            },
            {
                'name': 'day7_email',
                'type': 'send_email',
                'delay_seconds': 604800,  # 7 days
                'config': {
                    'template_id': '{{value_template_id}}',
                }
            },
            {
                'name': 'day14_qualify',
                'type': 'qualify_lead',
                'delay_seconds': 1209600,  # 14 days
                'config': {}
            },
        ]
    },

    'qualified_to_opportunity': {
        'name': 'Qualified Lead to Opportunity',
        'description': 'Convert qualified lead and create opportunity',
        'trigger': 'LEAD_QUALIFIED',
        'trigger_config': {
            'min_score': 60,
        },
        'steps': [
            {
                'name': 'convert_lead',
                'type': 'webhook',
                'delay_seconds': 0,
                'config': {
                    'url': '{{api_base}}/sales/leads/{{lead_id}}/convert',
                    'method': 'POST',
                }
            },
            {
                'name': 'create_opportunity_task',
                'type': 'create_task',
                'delay_seconds': 0,
                'config': {
                    'title': 'Prepare proposal for {{company_name}}',
                    'type': 'PROPOSAL',
                    'priority': 'HIGH',
                    'due_in_days': 2,
                }
            },
            {
                'name': 'send_intro_email',
                'type': 'send_email',
                'delay_seconds': 3600,  # 1 hour
                'config': {
                    'template_id': '{{proposal_intro_template_id}}',
                }
            },
        ]
    },

    'proposal_sent_followup': {
        'name': 'Proposal Follow-up Sequence',
        'description': 'Follow up after proposal sent',
        'trigger': 'OPPORTUNITY_STAGE_CHANGED',
        'trigger_config': {
            'to_stage': 'PROPOSAL',
        },
        'steps': [
            {
                'name': 'immediate_task',
                'type': 'create_task',
                'delay_seconds': 0,
                'config': {
                    'title': 'Follow up on proposal for {{company_name}}',
                    'type': 'FOLLOW_UP',
                    'priority': 'HIGH',
                    'due_in_days': 2,
                }
            },
            {
                'name': 'day3_email',
                'type': 'send_email',
                'delay_seconds': 259200,  # 3 days
                'config': {
                    'template_id': '{{proposal_followup_template_id}}',
                }
            },
            {
                'name': 'day7_email',
                'type': 'send_email',
                'delay_seconds': 604800,  # 7 days
                'config': {
                    'template_id': '{{proposal_reminder_template_id}}',
                }
            },
            {
                'name': 'day14_task',
                'type': 'create_task',
                'delay_seconds': 1209600,  # 14 days
                'config': {
                    'title': 'Final follow up on proposal for {{company_name}}',
                    'type': 'CALL',
                    'priority': 'URGENT',
                    'due_in_days': 1,
                }
            },
        ]
    },

    'negotiation_support': {
        'name': 'Negotiation Support',
        'description': 'Tasks and reminders during negotiation',
        'trigger': 'OPPORTUNITY_STAGE_CHANGED',
        'trigger_config': {
            'to_stage': 'NEGOTIATION',
        },
        'steps': [
            {
                'name': 'create_negotiation_task',
                'type': 'create_task',
                'delay_seconds': 0,
                'config': {
                    'title': 'Review negotiation points for {{company_name}}',
                    'type': 'CONTRACT',
                    'priority': 'URGENT',
                    'due_in_days': 1,
                }
            },
            {
                'name': 'day2_checkin',
                'type': 'send_email',
                'delay_seconds': 172800,  # 2 days
                'config': {
                    'template_id': '{{negotiation_checkin_template_id}}',
                }
            },
        ]
    },

    'won_deal_onboarding': {
        'name': 'Won Deal - Customer Onboarding',
        'description': 'Trigger onboarding workflow when deal is won',
        'trigger': 'OPPORTUNITY_STAGE_CHANGED',
        'trigger_config': {
            'to_stage': 'WON',
        },
        'steps': [
            {
                'name': 'create_onboarding_task',
                'type': 'create_task',
                'delay_seconds': 0,
                'config': {
                    'title': 'Initiate customer onboarding for {{company_name}}',
                    'type': 'CONTRACT',
                    'priority': 'HIGH',
                    'due_in_days': 1,
                }
            },
            {
                'name': 'send_welcome_email',
                'type': 'send_email',
                'delay_seconds': 3600,  # 1 hour
                'config': {
                    'template_id': '{{welcome_customer_template_id}}',
                }
            },
            {
                'name': 'create_handoff_task',
                'type': 'create_task',
                'delay_seconds': 0,
                'config': {
                    'title': 'Handoff {{company_name}} to operations team',
                    'type': 'OTHER',
                    'priority': 'HIGH',
                    'due_in_days': 2,
                }
            },
        ]
    },

    'lost_deal_analysis': {
        'name': 'Lost Deal Analysis',
        'description': 'Capture loss reason and schedule re-engagement',
        'trigger': 'OPPORTUNITY_STAGE_CHANGED',
        'trigger_config': {
            'to_stage': 'LOST',
        },
        'steps': [
            {
                'name': 'create_loss_review_task',
                'type': 'create_task',
                'delay_seconds': 0,
                'config': {
                    'title': 'Document loss reason for {{company_name}}',
                    'type': 'RESEARCH',
                    'priority': 'MEDIUM',
                    'due_in_days': 3,
                }
            },
            {
                'name': 'schedule_reengagement',
                'type': 'create_task',
                'delay_seconds': 0,
                'config': {
                    'title': 'Schedule re-engagement for {{company_name}} in 90 days',
                    'type': 'FOLLOW_UP',
                    'priority': 'LOW',
                    'due_in_days': 90,
                }
            },
        ]
    },

    'email_reply_handler': {
        'name': 'Email Reply Handler',
        'description': 'Process and classify email replies',
        'trigger': 'EMAIL_REPLIED',
        'trigger_config': {},
        'steps': [
            {
                'name': 'classify_reply',
                'type': 'webhook',
                'delay_seconds': 0,
                'config': {
                    'url': '{{api_base}}/sales/ai/classify-reply',
                    'method': 'POST',
                }
            },
            {
                'name': 'interested_create_task',
                'type': 'create_task',
                'delay_seconds': 0,
                'config': {
                    'title': 'Respond to interested prospect {{company_name}}',
                    'type': 'CALL',
                    'priority': 'URGENT',
                    'due_in_days': 1,
                }
            },
            {
                'name': 'not_interested_suppress',
                'type': 'webhook',
                'delay_seconds': 0,
                'config': {
                    'url': '{{api_base}}/sales/suppression-list',
                    'method': 'POST',
                }
            },
        ]
    },

    'inactive_lead_reengage': {
        'name': 'Inactive Lead Re-engagement',
        'description': 'Re-engage leads with no activity for 30 days',
        'trigger': 'SCHEDULED',
        'trigger_config': {
            'cron': '0 9 * * *',  # Daily at 9 AM
        },
        'steps': [
            {
                'name': 'find_inactive_leads',
                'type': 'webhook',
                'delay_seconds': 0,
                'config': {
                    'url': '{{api_base}}/sales/leads/inactive',
                    'method': 'GET',
                }
            },
            {
                'name': 'send_reengage_email',
                'type': 'send_email',
                'delay_seconds': 0,
                'config': {
                    'template_id': '{{reengage_template_id}}',
                }
            },
        ]
    },
}


def get_workflow_template(template_id: str) -> Dict[str, Any]:
    """Get a workflow template by ID."""
    return WORKFLOW_TEMPLATES.get(template_id, {})


def list_workflow_templates() -> List[Dict[str, Any]]:
    """List all available workflow templates."""
    return [
        {
            'id': key,
            'name': value['name'],
            'description': value['description'],
            'trigger': value['trigger'],
        }
        for key, value in WORKFLOW_TEMPLATES.items()
    ]


def create_workflow_from_template(template_id: str, custom_config: Dict = None) -> Dict[str, Any]:
    """Create a workflow definition from a template with custom configuration."""
    template = get_workflow_template(template_id)
    if not template:
        return {}

    workflow = template.copy()
    if custom_config:
        # Merge custom config
        workflow['trigger_config'] = {**workflow.get('trigger_config', {}), **custom_config.get('trigger_config', {})}
        for step in workflow.get('steps', []):
            step_name = step.get('name')
            if step_name in custom_config.get('steps', {}):
                step['config'] = {**step.get('config', {}), **custom_config['steps'][step_name]}

    return workflow


# ============================================================
# n8n-Compatible Workflow Format
# ============================================================

def to_n8n_format(workflow: Dict) -> Dict:
    """Convert internal workflow format to n8n-compatible JSON."""
    # This would generate n8n workflow JSON for import
    # Placeholder for n8n integration
    return {
        'name': workflow.get('name'),
        'nodes': [],
        'connections': {},
    }


def from_n8n_format(n8n_workflow: Dict) -> Dict:
    """Convert n8n workflow JSON to internal format."""
    # Placeholder for n8n import
    return {
        'name': n8n_workflow.get('name'),
        'trigger': 'MANUAL',
        'steps': [],
    }