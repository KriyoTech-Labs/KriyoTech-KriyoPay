# Reconciliation sample datasets

These fixtures describe a small, clean three-way example and two controlled
exceptions. They are documentation samples only; they are not loaded
automatically and contain no tenant credentials.

Import order: vendors → purchase orders → GRNs → quality inspections → invoices → payments.

- `vendors.csv` — approved vendor master
- `purchase-orders.csv` — one approved PO with two lines
- `grns.csv` — receipt evidence
- `quality-inspections.csv` — fourth-way acceptance evidence
- `invoices.csv` — one clean invoice, one rate variance, one likely duplicate
- `expected-results.json` — outcomes the engine should produce after import
