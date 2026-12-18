#!/usr/bin/env python3
import re

with open('E:\\Companies_Work\\GearLogic_Automation\\Projects\\KriyoTech-CollectFlow\\Frontend\\src\\components\\admin\\feature-catalog.tsx', 'r') as f:
    content = f.read()

# Define the old and new sections
old_section = """  // KriyoHR
  employee_management: {
    description:
      "Manage employee records, profiles, departments, and organizational structure.",
    useCase: "Track employee information and organizational hierarchy.",
  },
  payroll_processing: {
    description:
      "Process monthly salary cycles, generate payslips, and handle tax calculations.",
    useCase: "Automate salary disbursement and tax compliance.",
  },
  attendance_tracking: {
    description:
      "Track employee attendance, leaves, overtime, and shift schedules.",
    useCase: "Monitor work hours and manage leave requests.",
  },
  performance_review: {
    description:
      "Conduct performance reviews, set goals, and track employee achievements.",
    useCase: "Evaluate employee performance and development.",
  },
  leave_management: {
    description:
      "Manage employee leave types, approvals, and accrual balances.",
    useCase: "Handle sick leave, vacation, and other absence types.",
  },
  hr_reports: {
    description:
      "Generate HR reports: headcount, turnover, department stats, and compliance.",
    useCase: "Provide HR analytics for decision-making.",
  },
  onboarding: {
    description:
      "Manage new hire onboarding: documentation, orientation, and setup.",
    useCase: "Streamline the process of bringing new employees onboard.",
  },
  offboarding: {
    description:
      "Manage employee offboarding: exit formalities, documentation, and clearance.",
    useCase: "Handle employee offboarding processes professionally.",
  },
  compensation_management: {
    description:
      "Manage salary structures, bonuses, incentives, and compensation reviews.",
    useCase: "Control compensation budget and ensure equity.",
  },
  employee_self_service: {
    description:
      "Employee portal for viewing payslips, applying leave, updating personal info.",
    useCase: "Empower employees to manage their own HR data.",
  },"""

new_section = """  // KriyoHR
  employee_management: {
    description:
      "Manage employee records, profiles, departments, and organizational structure.",
    useCase: "Track employee information and organizational hierarchy.",
    price_basis: "COMPANY",
    monthly_price: 49900,
  },
  payroll_processing: {
    description:
      "Process monthly salary cycles, generate payslips, and handle tax calculations.",
    useCase: "Automate salary disbursement and tax compliance.",
    price_basis: "COMPANY",
    monthly_price: 99900,
  },
  attendance_tracking: {
    description:
      "Track employee attendance, leaves, overtime, and shift schedules.",
    useCase: "Monitor work hours and manage leave requests.",
    price_basis: "COMPANY",
    monthly_price: 24900,
  },
  performance_review: {
    description:
      "Conduct performance reviews, set goals, and track employee achievements.",
    useCase: "Evaluate employee performance and development.",
    price_basis: "COMPANY",
    monthly_price: 14900,
  },
  leave_management: {
    description:
      "Manage employee leave types, approvals, and accrual balances.",
    useCase: "Handle sick leave, vacation, and other absence types.",
    price_basis: "COMPANY",
    monthly_price: 19900,
  },
  hr_reports: {
    description:
      "Generate HR reports: headcount, turnover, department stats, and compliance.",
    useCase: "Provide HR analytics for decision-making.",
    price_basis: "COMPANY",
    monthly_price: 9900,
  },
  onboarding: {
    description:
      "Manage new hire onboarding: documentation, orientation, and setup.",
    useCase: "Streamline the process of bringing new employees onboard.",
    price_basis: "COMPANY",
    monthly_price: 4990,
  },
  offboarding: {
    description:
      "Manage employee offboarding: exit formalities, documentation, and clearance.",
    useCase: "Handle employee offboarding processes professionally.",
    price_basis: "COMPANY",
    monthly_price: 4990,
  },
  compensation_management: {
    description:
      "Manage salary structures, bonuses, incentives, and compensation reviews.",
    useCase: "Control compensation budget and ensure equity.",
    price_basis: "COMPANY",
    monthly_price: 29900,
  },
  employee_self_service: {
    description:
      "Employee portal for viewing payslips, applying leave, updating personal info.",
    useCase: "Empower employees to manage their own HR data.",
    price_basis: "COMPANY",
    monthly_price: 9900,
  },"""

if old_section in content:
    content = content.replace(old_section, new_section)
    with open('E:\\Companies_Work\\GearLogic_Automation\\Projects\\KriyoTech-CollectFlow\\Frontend\\src\\components\\admin\\feature-catalog.tsx', 'w') as f:
        f.write(content)
    print('Successfully updated feature-catalog.tsx')
    print('Content length:', len(content))
else:
    print('Old section not found')
    if '// KriyoHR' in content:
        print('Found // KriyoHR marker')
    else:
        print('// KriyoHR marker not found')