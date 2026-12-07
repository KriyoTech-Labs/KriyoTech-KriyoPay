# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: Frontend\src\e2e\onboarding.spec.ts >> moves from signup to company setup and selects a plan
- Location: Frontend\src\e2e\onboarding.spec.ts:3:1

# Error details

```
Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
Call log:
  - navigating to "/signup", waiting until "load"

```

# Test source

```ts
  1  | import { expect, expectNoPageOverflow, test } from './fixtures';
  2  | 
  3  | test('moves from signup to company setup and selects a plan', async ({ page, api }) => {
  4  |   api.reply('/onboarding/workspace', { workspace_key: 'example-logistics' }, { method: 'POST', status: 201 });
  5  |   api.reply('/onboarding/plan', { plans: [{ id: 'starter', name: 'Starter', monthly_price: 399900, trial_days: 14, features: [] }] });
  6  |   api.reply('/onboarding/plan', {}, { method: 'POST' });
  7  |   api.reply('/onboarding/branch', { branches: [] });
  8  | 
> 9  |   await page.goto('/signup');
     |              ^ Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
  10 |   await expect(page).toHaveURL(/\/onboarding$/);
  11 |   await expect(page.getByRole('heading', { name: 'Create your workspace' })).toBeVisible();
  12 |   await expect(page.getByRole('tablist', { name: 'Onboarding steps' }).getByRole('tab')).toHaveCount(4);
  13 |   await page.getByLabel('Company name').fill('Example Logistics');
  14 |   await page.getByLabel('Your name').fill('Example Owner');
  15 |   await page.getByLabel('Email address').fill('owner@example.invalid');
  16 |   await page.getByLabel(/^Password/).fill('BrowserTest!2026');
  17 |   await page.getByRole('button', { name: 'Create workspace' }).click();
  18 |   await expect(page.getByText('Starter', { exact: true })).toBeVisible();
  19 |   await page.getByRole('button', { name: 'Select plan' }).click();
  20 |   await expect(page.getByRole('heading', { name: 'Configure branches' })).toBeVisible();
  21 |   await expectNoPageOverflow(page);
  22 | });
  23 | 
```