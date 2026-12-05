# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin.spec.ts >> requires a valid verification code before issuing a staff session
- Location: src\e2e\admin.spec.ts:3:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Invalid two-factor authentication code.')
Expected: visible
Timeout: 25000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Invalid two-factor authentication code.') with timeout 25000ms
  - waiting for getByText('Invalid two-factor authentication code.')

```

```yaml
- alert
- main:
  - link "KriyoConnect sign in":
    - /url: /login
    - strong: KriyoConnect
    - text: KriyoTech Labs
  - button "Language"
  - region "Verify your sign-in":
    - heading "Verify your sign-in" [level=1]
    - paragraph: Enter the current six-digit code from your authenticator app.
    - text: Six-digit code
    - textbox "Six-digit code"
    - alert: The six-digit code was not accepted. Enter a current code.
    - button "Verify and continue" [disabled]
    - button "Return to sign in"
  - text: © 2026 KriyoTech Labs
  - link "Contact support":
    - /url: mailto:info@kriyotechlabs.com
```

# Test source

```ts
  1  | import { expect, expectNoPageOverflow, signIn, staffEmail, submitLogin, test } from './fixtures';
  2  | 
  3  | test('requires a valid verification code before issuing a staff session', async ({ page }) => {
  4  |   await page.goto('/admin-login');
  5  |   await expect(page).toHaveURL(/\/login$/);
  6  |   await submitLogin(page, staffEmail);
  7  |   await expect(page).toHaveURL(/\/admin-mfa$/);
  8  |   await page.getByLabel('Six-digit code').fill('654321');
  9  |   await page.getByRole('button', { name: 'Verify and continue' }).click();
> 10 |   await expect(page.getByText('Invalid two-factor authentication code.')).toBeVisible();
     |                                                                           ^ Error: expect(locator).toBeVisible() failed
  11 |   await page.getByLabel('Six-digit code').fill('123456');
  12 |   await page.getByRole('button', { name: 'Verify and continue' }).click();
  13 |   await expect(page.getByRole('heading', { name: 'Your business, at a glance.' })).toBeVisible();
  14 | });
  15 | 
  16 | test('keeps the admin dashboard and company navigation usable', async ({ page, isMobile }) => {
  17 |   await signIn(page, 'staff');
  18 |   await expect(page.getByText('Total companies', { exact: true })).toBeVisible();
  19 |   await expectNoPageOverflow(page);
  20 |   if (isMobile) await page.getByRole('button', { name: 'Open navigation' }).click();
  21 |   await page.getByRole('navigation', { name: 'Admin navigation' }).getByRole('link', { name: 'Companies' }).click();
  22 |   await expect(page.getByRole('heading', { name: 'Companies', exact: true })).toBeVisible();
  23 |   await expect(page.getByRole('link', { name: 'Example Logistics', exact: true })).toBeVisible();
  24 |   await expectNoPageOverflow(page);
  25 | });
  26 | 
  27 | test('opens staff billing, audit, and branding pages', async ({ page }) => {
  28 |   test.slow();
  29 |   await signIn(page, 'staff');
  30 |   for (const [path, title] of [
  31 |     ['/admin-console/plans', 'Plans & features'],
  32 |     ['/admin-console/subscriptions', 'Subscriptions'],
  33 |     ['/admin-console/payments', 'Payments'],
  34 |     ['/admin-console/audit-logs', 'Admin audit log'],
  35 |     ['/admin-console/white-label', 'White Label Configuration'],
  36 |   ]) {
  37 |     await page.goto(path);
  38 |     await expect(page.getByRole('heading', { name: title, exact: true }).first()).toBeVisible();
  39 |     if (path.endsWith('/payments')) await expect(page.getByRole('grid')).toHaveCount(3);
  40 |     await expectNoPageOverflow(page);
  41 |   }
  42 |   await page.getByLabel('Company', { exact: true }).selectOption('company-1');
  43 |   await expect(page.getByRole('tab', { name: 'Branding' })).toBeVisible();
  44 |   await expect(page.getByText('Company Name', { exact: true })).toBeVisible();
  45 |   await expectNoPageOverflow(page);
  46 | });
  47 | 
  48 | test('finds the chatbot and manages its plan entitlement', async ({ page, api }) => {
  49 |   const plan = { id: 'starter', slug: 'starter', name: 'Starter', description: '', is_active: true, is_public: true,
  50 |     monthly_price: 249900, quarterly_price: 749700, annual_price: 2499000, invoice_limit: 200, user_limit: 10, trial_days: 14 };
  51 |   const feature = { key: 'ai_copilot', name: 'AI Operations Copilot & Chatbot', description: 'Workspace chat powered by NVIDIA.', solution_name: 'Transport', monthly_price: 79900 };
  52 |   const catalog = (enabled: boolean) => ({ features: [feature], plan_entitlements: [{ plan_id: plan.id, feature_key: feature.key, enabled, limit_value: null }] });
  53 |   api.reply('/admin/plans', [plan]);
  54 |   api.reply('/admin/features', catalog(true));
  55 |   await signIn(page, 'staff');
  56 |   await page.goto('/admin-console/plans');
  57 |   await expect(page.getByText('AI Assistant Chatbot', { exact: true })).toBeVisible();
  58 |   await page.getByRole('tab', { name: /^Starter / }).click();
  59 |   const details = page.getByRole('dialog', { name: 'Starter plan' });
  60 |   await details.getByRole('textbox', { name: 'Search features' }).fill('chatbot');
  61 |   const toggle = details.getByRole('switch', { name: `${feature.name} access` });
  62 |   await expect(toggle).toBeChecked();
  63 |   await expect(page.getByText(/role and branch permissions apply/i)).toBeVisible();
  64 |   const path = '/admin/plans/starter/features';
  65 |   api.reply(path, { enabled: false }, { method: 'PATCH' });
  66 |   api.reply('/admin/features', catalog(false));
  67 |   const [request] = await Promise.all([
  68 |     page.waitForRequest(request => request.method() === 'PATCH' && request.url().endsWith(path)),
  69 |     toggle.click(),
  70 |   ]);
  71 |   expect(request.postDataJSON()).toEqual({ feature_key: feature.key, enabled: false });
  72 |   await expect(toggle).not.toBeChecked();
  73 |   await details.getByRole('button', { name: 'Close', exact: true }).click();
  74 |   await expect(page.getByText('AI Assistant Chatbot', { exact: true })).toHaveCount(0);
  75 |   await expectNoPageOverflow(page);
  76 | });
  77 | 
```