import { test, expect } from '@playwright/test';

test.describe('Campaigns Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    page.on('console', msg => console.log('BROWSER CONSOLE:', msg.text()));
    page.on('pageerror', err => console.log('BROWSER ERROR:', err.message));
    await page.fill('input[type="email"]', 'admin@mediaos.com');
    await page.fill('input[type="password"]', 'Admin@1234');
    await page.click('button[type="submit"]');
    await page.waitForTimeout(5000);
    await expect(page.locator('.page-title')).toContainText('Dashboard', { timeout: 15000 });
    await expect(page.locator('.nav-item').first()).toBeVisible({ timeout: 15000 });
  });

  // Use text-based selector for Campanhas
  async function gotoCampaignsPage(page) {
    await page.click('.nav-item:has-text("Campanhas")');
    await page.waitForTimeout(1000);
  }

  test('should navigate to Campaigns page', async ({ page }) => {
    await gotoCampaignsPage(page);
    console.log('URL after click:', page.url());
    await expect(page.locator('.page-title')).toContainText('Campanhas');
  });

  test('should show campaigns table', async ({ page }) => {
    await gotoCampaignsPage(page);
    console.log('URL:', page.url());
    console.log('Title:', await page.locator('.page-title').textContent());

    await expect(page.locator('table')).toBeVisible();
  });

  test('should have status badges', async ({ page }) => {
    await gotoCampaignsPage(page);

    const rows = page.locator('tbody tr');
    const count = await rows.count();
    console.log('Row count:', count);

    if (count > 0) {
      const statusBadge = rows.first().locator('.badge');
      await expect(statusBadge).toBeVisible();
    }
  });

  test('should have create button', async ({ page }) => {
    await gotoCampaignsPage(page);
    await page.waitForTimeout(1000);
    await expect(page.locator('button >> text=Nova Campanha')).toBeVisible();
  });
});