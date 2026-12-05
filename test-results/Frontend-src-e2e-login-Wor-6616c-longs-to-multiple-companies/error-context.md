# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: Frontend\src\e2e\login.spec.ts >> Workspace Selection >> prompts for a workspace when the account belongs to multiple companies
- Location: Frontend\src\e2e\login.spec.ts:53:3

# Error details

```
Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
Call log:
  - navigating to "/login", waiting until "load"

```

# Test source

```ts
  1  | import { test, expect, ownerEmail, submitLogin } from './fixtures';
  2  | 
  3  | test.describe('Authentication Flow', () => {
  4  |   test.beforeEach(async ({ page }) => {
  5  |     await page.goto('/login');
  6  |   });
  7  | 
  8  |   test('displays the full login form without horizontal clipping', async ({ page }) => {
  9  |     await expect(page.getByRole('heading', { name: 'Sign in to KriyoConnect' })).toBeVisible();
  10 |     await expect(page.getByText('Manage trips, invoices, and payments in one place.')).toBeVisible();
  11 |     const formControls = [
  12 |       page.getByLabel('Work email'),
  13 |       page.getByLabel('Password', { exact: true }),
  14 |       page.getByRole('button', { name: 'Sign in to your workspace' }),
  15 |     ];
  16 |     const login = page.locator('.login-page');
  17 |     const viewportWidth = await page.evaluate(() => document.documentElement.clientWidth);
  18 |     const loginBounds = await login.boundingBox();
  19 |     expect(loginBounds).not.toBeNull();
  20 |     // Desktop WebKit reserves space for the vertical scrollbar inside the viewport.
  21 |     expect(loginBounds!.width).toBeGreaterThanOrEqual(viewportWidth - 16);
  22 |     expect(loginBounds!.width).toBeLessThanOrEqual(viewportWidth + 1);
  23 | 
  24 |     for (const control of formControls) {
  25 |       await expect(control).toBeVisible();
  26 |       const bounds = (await control.boundingBox())!;
  27 |       expect(bounds.x).toBeGreaterThanOrEqual(loginBounds!.x);
  28 |       expect(bounds.x + bounds.width).toBeLessThanOrEqual(loginBounds!.x + loginBounds!.width);
  29 |     }
  30 | 
  31 |     const story = page.getByRole('region', { name: /Every trip/i });
  32 |     if (viewportWidth > 780) await expect(story).toBeVisible();
  33 |     else await expect(story).toBeHidden();
  34 |   });
  35 | 
  36 |   test('should show error for invalid credentials', async ({ page }) => {
  37 |     await page.getByLabel('Work email').fill('invalid@example.invalid');
  38 |     await page.getByLabel('Password', { exact: true }).fill('wrongpassword');
  39 |     const login = page.waitForResponse(response =>
  40 |       new URL(response.url()).pathname === '/api/v1/auth/login' && response.request().method() === 'POST'
  41 |     );
  42 |     await page.getByRole('button', { name: 'Sign in to your workspace' }).click();
  43 |     expect((await login).status()).toBe(401);
  44 |     await expect(page.getByText('Email or password is incorrect for this workspace.')).toBeVisible();
  45 |   });
  46 | 
  47 |   test('should show forgot password link', async ({ page }) => {
  48 |     await expect(page.locator('text=Forgot password')).toBeVisible();
  49 |   });
  50 | });
  51 | 
  52 | test.describe('Workspace Selection', () => {
  53 |   test('prompts for a workspace when the account belongs to multiple companies', async ({ page, api }) => {
  54 |     api.reply('/auth/workspaces', [
  55 |       { tenant: 'Example Logistics', workspace_key: 'example-logistics', role: 'OWNER' },
  56 |       { tenant: 'Other Logistics', workspace_key: 'other-logistics', role: 'FINANCE' },
  57 |     ]);
> 58 |     await page.goto('/login');
     |                ^ Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
  59 |     await submitLogin(page, ownerEmail);
  60 |     await expect(page.getByText('Select the company you want to work with.')).toBeVisible();
  61 |     await page.getByRole('button', { name: /Other Logistics/ }).click();
  62 |     await expect(page.getByRole('heading', { name: 'Workspace overview' })).toBeVisible();
  63 |     await expect.poll(() => page.evaluate(() => localStorage.getItem('kriyopay_workspace'))).toBe('other-logistics');
  64 |   });
  65 | });
  66 | 
```