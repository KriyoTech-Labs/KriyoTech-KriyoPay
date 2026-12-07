# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: billing-attention.spec.ts >> moves from the attention queue to a billing explanation, editable follow-up and invoice draft
- Location: src\e2e\billing-attention.spec.ts:3:1

# Error details

```
Error: expect(page).toHaveURL(expected) failed

Expected pattern: /\/$/
Received string:  "http://127.0.0.1:3100/login"
Timeout: 25000ms

Call log:
  - Expect "toHaveURL" with timeout 25000ms
    53 × locator resolved to <html lang="en" class="__variable_4eeef7 __variable_e8acdf __variable_bfdb28 __variable_353f1a">…</html>
       - unexpected value "http://127.0.0.1:3100/login"

```

```yaml
- alert
- main:
  - complementary "KriyoConnect product overview":
    - text: Enterprise ERP
    - heading "Your entire enterprise. Connected." [level=2]
    - paragraph: Manage business operations, finance, and approvals in one workspace.
    - figure "Enterprise control tower Illustrative preview"
    - text: Connected workflows Business analytics
  - link "KriyoConnect sign in":
    - /url: /login
    - strong: KriyoConnect
    - text: KriyoTech Labs
  - button "Language"
  - region "Sign in to KriyoConnect":
    - heading "Sign in to KriyoConnect" [level=1]
    - paragraph: Access your enterprise workspace.
    - text: Work email
    - textbox "Work email": owner@example.invalid
    - text: Password
    - textbox "Password": BrowserTest!2026
    - button "Show password"
    - checkbox "Remember me"
    - text: Remember me
    - link "Forgot password?":
      - /url: /forgot-password
    - alert: The sign-in service could not establish a browser session. Try again shortly.
    - button "Sign in to your workspace"
    - button "Sign in with a passkey"
    - paragraph: New to KriyoConnect? Contact your organization administrator.
  - text: © 2026 KriyoTech Labs
  - link "Contact support":
    - /url: mailto:info@kriyotechlabs.com
```

# Test source

```ts
  59  |       '/users': [],
  60  |       '/invoices': { count: 0, results: [] },
  61  |       '/matching/settings': {},
  62  |       '/settings': { automatic_invoice_workflow_enabled: false, extraction_provider: 'manual' },
  63  |       '/fleet/dashboard': fleet,
  64  |       '/fleet/live-locations': { trips: [] },
  65  |       '/fleet/vehicles': [vehicle],
  66  |       '/fleet/drivers': [driver],
  67  |       '/fleet/trips': [],
  68  |       '/fleet/orders': [],
  69  |       '/fleet/alerts': { results: [] },
  70  |       '/fleet/lorry-receipts': { results: [], total: 0, page: 1, page_size: 25, total_pages: 0 },
  71  |       '/admin/auth/me': staff,
  72  |       '/admin/dashboard/summary': {
  73  |         companies: 1, active: 1, trial: 0, past_due: 0, suspended: 0, financial_access: true,
  74  |         mrr_paise: 0, paid_this_month_paise: 0, failed_payments: 0, two_factor_enforced: true,
  75  |       },
  76  |       '/admin/dashboard/attention': {
  77  |         groups: ['past_due', 'payments', 'trials', 'invitations'].map(category => ({ category, total: 0, page: 1, pages: 1, items: [] })),
  78  |       },
  79  |       '/admin/operations/system-health': {
  80  |         checks: [{ key: 'background_jobs', status: 'unavailable', detail: 'No background worker responded.', checked_at: '2026-12-05T08:00:00Z', last_activity_at: null }],
  81  |       },
  82  |       '/admin/operations/system-health/alerts': { unread: 0, alerts: [] },
  83  |       '/admin/companies': companies,
  84  |       '/admin/plans': [],
  85  |       '/admin/features': { features: [], plan_entitlements: [] },
  86  |       '/admin/subscriptions': [],
  87  |       '/admin/payments': { results: [] },
  88  |       '/admin/refunds': [],
  89  |       '/admin/razorpay/events': [],
  90  |       '/admin/audit-logs': [],
  91  |       '/admin/whitelabel/companies': { results: [{ id: 'company-1', name: workspace.tenant }] },
  92  |       '/admin/whitelabel/company-1': {
  93  |         tenant: 'company-1', company_name: workspace.tenant, primary_color: '#1F3D2B',
  94  |         secondary_color: '#4A6B3D', domain_verifications: [], enabled_modules: [], hidden_modules: [],
  95  |       },
  96  |       '/whitelabel/theme': {},
  97  |     };
  98  |     await page.route('**/api/v1/**', async route => {
  99  |       const request = route.request();
  100 |       const path = new URL(request.url()).pathname.replace(/^\/api\/v1/, '').replace(/\/$/, '');
  101 |       const method = request.method();
  102 |       const headers = {
  103 |         'access-control-allow-origin': '*',
  104 |         'access-control-allow-headers': 'authorization, content-type, x-workspace, x-branch, x-kriyopay-partner',
  105 |         'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
  106 |       };
  107 |       if (method === 'OPTIONS') {
  108 |         await route.fulfill({ status: 204, headers });
  109 |         return;
  110 |       }
  111 |       const override = replies.get(`${method} ${path}`);
  112 |       const respond = (data: unknown, status = 200) => route.fulfill({ json: data, status, headers });
  113 |       if (override) return respond(override.data, override.status);
  114 |       if (path === '/approvals/pending' && method === 'GET' && new URL(request.url()).searchParams.get('preview') === '1') {
  115 |         return respond({ count: 0, results: [] });
  116 |       }
  117 |       if (path === '/notifications' && method === 'GET' && new URL(request.url()).searchParams.get('preview') === '1') {
  118 |         return respond({ results: [], has_more: false });
  119 |       }
  120 |       if (path === '/auth/login' && method === 'POST') {
  121 |         const body = request.postDataJSON();
  122 |         if (body.password !== password) return respond({ detail: 'Invalid credentials.' }, 401);
  123 |         if (body.email === staffEmail) {
  124 |           return respond({ account_type: 'ADMIN', mfa_required: true, mfa_pending_token: 'pending-mfa', role: staff.role });
  125 |         }
  126 |         return respond({ account_type: 'WORKSPACE', access: 'workspace-access', refresh: 'workspace-refresh' });
  127 |       }
  128 |       if (path === '/admin/auth/mfa/verify' && method === 'POST') {
  129 |         return request.postDataJSON().code === '123456'
  130 |           ? respond({ access: 'staff-access', refresh: 'staff-refresh' })
  131 |           : respond({ detail: 'Invalid two-factor authentication code.' }, 401);
  132 |       }
  133 |       if (method === 'GET' && path in reads) return respond(reads[path]);
  134 |       return respond({ detail: 'No fixture for this request.' }, 404);
  135 |     });
  136 |     await use({
  137 |       reply(path, data, { method = 'GET', status } = {}) {
  138 |         replies.set(`${method} ${path}`, { data, status });
  139 |       },
  140 |     });
  141 |   }, { auto: true }],
  142 | });
  143 | 
  144 | export async function submitLogin(page: Page, email: string, credential = password) {
  145 |   await page.getByLabel('Work email').fill(email);
  146 |   await page.getByLabel('Password', { exact: true }).fill(credential);
  147 |   await page.getByRole('button', { name: 'Sign in to your workspace' }).click();
  148 | }
  149 | 
  150 | export async function signIn(page: Page, as: 'owner' | 'staff' = 'owner') {
  151 |   await page.goto('/login');
  152 |   await submitLogin(page, as === 'staff' ? staffEmail : ownerEmail);
  153 |   if (as === 'staff') {
  154 |     await expect(page).toHaveURL(/\/admin-mfa$/);
  155 |     await page.getByLabel('Six-digit code').fill('123456');
  156 |     await page.getByRole('button', { name: 'Verify and continue' }).click();
  157 |     await expect(page.getByRole('heading', { name: 'Your business, at a glance.' })).toBeVisible();
  158 |   } else {
> 159 |     await expect(page).toHaveURL(/\/$/);
      |                        ^ Error: expect(page).toHaveURL(expected) failed
  160 |     await expect(page.getByRole('navigation', { name: 'Page location' }).getByText('Overview', { exact: true })).toBeVisible();
  161 |   }
  162 | }
  163 | 
  164 | export async function expectNoPageOverflow(page: Page) {
  165 |   await expect.poll(() => page.evaluate(() =>
  166 |     document.documentElement.scrollWidth - document.documentElement.clientWidth
  167 |   )).toBeLessThanOrEqual(1);
  168 | }
  169 | 
  170 | export { expect };
  171 | 
```