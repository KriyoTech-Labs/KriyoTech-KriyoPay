"""Create repeatable synthetic CRM records for the existing demo owner."""

from datetime import timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from accounts.models import Membership, User
from sales_crm.models import (
    Activity,
    Company,
    Contact,
    Lead,
    Opportunity,
    SalesLeadSource,
    SalesPipeline,
    SalesPipelineStage,
    Task,
)
from tenants.models import Tenant


OWNER_EMAIL = "owner@kriyopay.demo"
COMPANIES = [
    {"name": "Asteron Industrial Systems", "industry": "Manufacturing", "city": "Bengaluru", "state": "Karnataka", "website": "https://asteron.example.com", "employees": 420, "revenue": "18500000"},
    {"name": "BluePeak Freight Network", "industry": "Logistics", "city": "Mumbai", "state": "Maharashtra", "website": "https://bluepeak.example.com", "employees": 280, "revenue": "12600000"},
    {"name": "Cedarline Foods", "industry": "Food & Beverage", "city": "Pune", "state": "Maharashtra", "website": "https://cedarline.example.com", "employees": 160, "revenue": "8400000"},
    {"name": "DeltaForge Components", "industry": "Automotive", "city": "Chennai", "state": "Tamil Nadu", "website": "https://deltaforge.example.com", "employees": 610, "revenue": "29400000"},
    {"name": "Everwell Medical Supply", "industry": "Healthcare", "city": "Hyderabad", "state": "Telangana", "website": "https://everwell.example.com", "employees": 95, "revenue": "5700000"},
    {"name": "Fieldstone Retail Group", "industry": "Retail", "city": "Ahmedabad", "state": "Gujarat", "website": "https://fieldstone.example.com", "employees": 340, "revenue": "15200000"},
    {"name": "GreenArc Packaging", "industry": "Packaging", "city": "Nashik", "state": "Maharashtra", "website": "https://greenarc.example.com", "employees": 130, "revenue": "6800000"},
    {"name": "Harborlight Equipment Co.", "industry": "Industrial Equipment", "city": "Kochi", "state": "Kerala", "website": "https://harborlight.example.com", "employees": 75, "revenue": "4300000"},
]
LEADS = [
    ("Maya", "Iyer", 0, "NEW", "Website", "1850000", 72),
    ("Rohan", "Mehta", 1, "NEW", "Referral", "2400000", 66),
    ("Nisha", "Kulkarni", 2, "NEW", "Trade show", "920000", 59),
    ("Arjun", "Rao", 3, "CONTACTED", "LinkedIn", "3200000", 81),
    ("Tara", "Nair", 4, "CONTACTED", "Website", "760000", 64),
    ("Kabir", "Shah", 5, "RESPONDED", "Referral", "1450000", 78),
    ("Ananya", "Menon", 6, "QUALIFIED", "Partner", "2100000", 88),
    ("Vikram", "Desai", 7, "CONVERTED", "Outbound", "1120000", 91),
    ("Ishita", "Patel", 2, "LOST", "Trade show", "680000", 43),
]
OPPORTUNITIES = [
    (0, "Warehouse automation rollout", "DISCOVERY", "1850000", 25, 42),
    (1, "Regional fleet expansion", "PROPOSAL", "2400000", 65, 24),
    (3, "Parts replenishment program", "NEGOTIATION", "3200000", 80, 15),
    (4, "Cold-chain delivery pilot", "NEW", "760000", 10, 58),
    (5, "Multi-site distribution setup", "WON", "1450000", 100, -12),
    (6, "Sustainable packaging supply", "LOST", "2100000", 0, -21),
]


class Command(BaseCommand):
    help = "Seed synthetic companies, leads, opportunities, activities, and tasks for the CRM demo owner."

    @transaction.atomic
    def handle(self, *args, **options):
        owner = User.objects.filter(email__iexact=OWNER_EMAIL, is_active=True).first()
        if not owner:
            raise CommandError(f"Active demo owner {OWNER_EMAIL} was not found. Run seed_demo first.")

        membership = Membership.objects.filter(user=owner, is_active=True, role=Membership.Role.OWNER).select_related("tenant").first()
        if not membership:
            raise CommandError(f"{OWNER_EMAIL} has no active owner workspace membership.")
        tenant = membership.tenant
        if tenant.workspace_key != "kriyo-demo":
            raise CommandError(f"Refusing to seed CRM data outside the kriyo-demo workspace (found {tenant.workspace_key}).")

        pipeline, _ = SalesPipeline.objects.get_or_create(
            tenant=tenant,
            is_default=True,
            defaults={"name": "Sales Pipeline"},
        )
        stages = [
            ("New", 1, 10, False, False, "#4387df"),
            ("Discovery", 2, 25, False, False, "#5d8fd6"),
            ("Requirements", 3, 40, False, False, "#7a78cb"),
            ("Proposal", 4, 60, False, False, "#a36bc4"),
            ("Negotiation", 5, 80, False, False, "#d18d42"),
            ("Won", 6, 100, True, False, "#25865a"),
            ("Lost", 7, 0, False, True, "#c94c4c"),
        ]
        for name, order, probability, is_won, is_lost, color in stages:
            SalesPipelineStage.objects.get_or_create(
                pipeline=pipeline,
                name=name,
                defaults={"order": order, "probability": probability, "is_won": is_won, "is_lost": is_lost, "color": color},
            )

        sources = [("Website", "Inbound"), ("Referral", "Partner"), ("Trade show", "Event"), ("LinkedIn", "Social"), ("Partner", "Partner"), ("Outbound", "Outbound")]
        for name, category in sources:
            SalesLeadSource.objects.get_or_create(tenant=tenant, name=name, defaults={"category": category, "is_active": True})

        companies = []
        for details in COMPANIES:
            name = details["name"]
            company, _ = Company.objects.get_or_create(
                tenant=tenant,
                name=name,
                defaults={
                    "industry": details["industry"],
                    "city": details["city"],
                    "state": details["state"],
                    "country": "India",
                    "website": details["website"],
                    "owner": owner,
                    "company_size": "SMB" if details["employees"] < 250 else "Mid-market",
                    "employee_count": details["employees"],
                    "annual_revenue": Decimal(details["revenue"]),
                    "relationship_status": "PROSPECT",
                    "notes": "Synthetic CRM demo record.",
                },
            )
            companies.append(company)

        contacts = []
        contact_details = [
            ("Maya", "Iyer", "Operations Director", "maya.iyer@asteron.example.com", "+91 80 5550 0142", True),
            ("Rohan", "Mehta", "VP, Supply Chain", "rohan.mehta@bluepeak.example.com", "+91 22 5550 0178", True),
            ("Nisha", "Kulkarni", "Procurement Manager", "nisha.kulkarni@cedarline.example.com", "+91 20 5550 0126", False),
            ("Arjun", "Rao", "Commercial Head", "arjun.rao@deltaforge.example.com", "+91 44 5550 0191", True),
            ("Tara", "Nair", "Logistics Lead", "tara.nair@everwell.example.com", "+91 40 5550 0108", False),
            ("Kabir", "Shah", "Distribution Director", "kabir.shah@fieldstone.example.com", "+91 79 5550 0163", True),
            ("Ananya", "Menon", "Sourcing Manager", "ananya.menon@greenarc.example.com", "+91 253 5550 0135", True),
            ("Vikram", "Desai", "Operations Manager", "vikram.desai@harborlight.example.com", "+91 484 5550 0184", False),
        ]
        for index, (first, last, title, email, phone, decision_maker) in enumerate(contact_details):
            contact, _ = Contact.objects.get_or_create(
                tenant=tenant,
                email=email,
                defaults={
                    "company": companies[index], "first_name": first, "last_name": last,
                    "title": title, "phone": phone, "decision_maker": decision_maker,
                    "is_primary": True, "metadata": {"synthetic_demo": True},
                },
            )
            contacts.append(contact)

        today = timezone.localdate()
        leads = []
        for first, last, company_index, status, source, value, score in LEADS:
            company = companies[company_index]
            contact = contacts[company_index]
            lead, _ = Lead.objects.get_or_create(
                tenant=tenant,
                email=f"{first.lower()}.{last.lower()}@{company.name.lower().replace(' ', '').replace('&', 'and')}.example.com",
                defaults={
                    "first_name": first, "last_name": last, "company": company,
                    "company_name": company.name, "phone": contact.phone,
                    "website": company.website, "industry": company.industry,
                    "city": company.city, "state": company.state, "country": "India",
                    "source": source, "business_type": company.industry,
                    "status": status, "score": score, "estimated_value": Decimal(value),
                    "owner": owner, "notes": "Synthetic CRM demo lead.",
                    "next_follow_up": today + timedelta(days=(company_index % 6) - 2),
                },
            )
            leads.append(lead)

        opportunities = []
        for company_index, name, stage, value, probability, close_in in OPPORTUNITIES:
            company = companies[company_index]
            opportunity, _ = Opportunity.objects.get_or_create(
                tenant=tenant,
                name=name,
                company=company,
                defaults={
                    "contact": contacts[company_index], "stage": stage,
                    "value": Decimal(value), "probability": probability,
                    "expected_close": today + timedelta(days=close_in), "owner": owner,
                    "pipeline": pipeline, "service_required": "KriyoConnect logistics operations",
                    "description": "Synthetic opportunity for CRM module demonstration.",
                    "tags": ["demo", "synthetic"],
                },
            )
            opportunities.append(opportunity)

        activity_rows = [
            ("CALL_MADE", "Discovery call completed", "Reviewed delivery volumes and current operating workflow.", leads[3], companies[3], contacts[3], opportunities[2], 1),
            ("EMAIL_SENT", "Proposal shared for review", "Sent a tailored proposal with phased rollout options.", leads[1], companies[1], contacts[1], opportunities[1], 2),
            ("MEETING_SCHEDULED", "Pilot planning meeting", "Aligning stakeholders on scope, timing, and success measures.", leads[6], companies[6], contacts[6], None, 3),
            ("LEAD_CONVERTED", "Lead converted to customer", "Converted qualified interest into a won opportunity.", leads[7], companies[7], contacts[7], opportunities[4], 4),
        ]
        for kind, subject, details, lead, company, contact, opportunity, _age in activity_rows:
            Activity.objects.get_or_create(
                tenant=tenant, subject=subject, lead=lead,
                defaults={"kind": kind, "details": details, "company": company, "contact": contact, "opportunity": opportunity, "created_by": owner},
            )

        task_rows = [
            ("Call Maya about the rollout scope", leads[0], contacts[0], None, 1, "HIGH"),
            ("Review BluePeak proposal feedback", leads[1], contacts[1], opportunities[1], 2, "HIGH"),
            ("Prepare DeltaForge negotiation brief", leads[3], contacts[3], opportunities[2], 3, "URGENT"),
            ("Schedule Cedarline qualification call", leads[2], contacts[2], None, 4, "MEDIUM"),
            ("Send GreenArc follow-up summary", leads[6], contacts[6], None, -1, "MEDIUM"),
        ]
        for title, lead, contact, opportunity, due_in, priority in task_rows:
            Task.objects.get_or_create(
                tenant=tenant, title=title, assigned_to=owner,
                defaults={
                    "lead": lead, "contact": contact, "opportunity": opportunity,
                    "type": "FOLLOW_UP", "priority": priority,
                    "due_at": timezone.now() + timedelta(days=due_in),
                    "created_by": owner, "metadata": {"synthetic_demo": True},
                },
            )

        self.stdout.write(self.style.SUCCESS(
            f"Seeded CRM demo records for {OWNER_EMAIL} in {tenant.name}: "
            f"{len(companies)} companies, {len(contacts)} contacts, {len(leads)} leads, "
            f"{len(opportunities)} opportunities, {len(activity_rows)} activities, {len(task_rows)} tasks."
        ))
