import { test, expect } from '@playwright/test';

// Browser returns Latin-1 encoded strings, use the actual received values
const PAGE_TITLE_WEBHOOKS = "Webhooks";
const HEADER_EVENTOS = "Eventos";

test.describe('Webhooks Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.fill('input[type="email"]', 'admin@mediaos.com');
    await page.fill('input[type="password"]', 'Admin@1234');
    await page.click('button[type="submit"]');
    await page.waitForTimeout(3000);
    await expect(page.locator('.page-title')).toContainText('Dashboard');
    // Wait for sidebar to be fully loaded
    await expect(page.locator('.nav-item').first()).toBeVisible();
  });

  // Use nth(9) for Webhooks based on debug output
  async function gotoWebhooksPage(page) {
    const navItems = page.locator('.nav-item');
    await navItems.nth(9).click();
    await page.waitForTimeout(1000);
  }

  test('should navigate to Webhooks page', async ({ page }) => {
    await gotoWebhooksPage(page);
    await expect(page.locator('.page-title')).toContainText(PAGE_TITLE_WEBHOOKS);
  });

  test('should show webhooks table', async ({ page }) => {
    await gotoWebhooksPage(page);
    await expect(page.locator('table')).toBeVisible();
  });

  test('should have create button', async ({ page }) => {
    await gotoWebhooksPage(page);
    await expect(page.locator('button >> text=Novo Webhook')).toBeVisible();
  });

  test('should show events column', async ({ page }) => {
    await gotoWebhooksPage(page);

    const headers = page.locator('th');
    const eventsHeader = headers.filter({ hasText: HEADER_EVENTOS });
    await expect(eventsHeader).toBeVisible();
  });
});