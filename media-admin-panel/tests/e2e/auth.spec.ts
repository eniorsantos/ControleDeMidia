import { test, expect } from '@playwright/test';

test.describe('Authentication', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('should show login page', async ({ page }) => {
    await expect(page.locator('.login-logo-mark')).toContainText('MEDIAOS');
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test('should login successfully with valid credentials', async ({ page }) => {
    await page.fill('input[type="email"]', 'admin@mediaos.com');
    await page.fill('input[type="password"]', 'Admin@1234');
    await page.click('button[type="submit"]');

    // Wait for login to complete and dashboard to render
    await page.waitForTimeout(3000);

    // Check that dashboard is shown (page title changes, not URL)
    await expect(page.locator('.page-title')).toContainText('Dashboard');
  });

  test('should show error with invalid credentials', async ({ page }) => {
    await page.fill('input[type="email"]', 'admin@mediaos.com');
    await page.fill('input[type="password"]', 'wrongpassword');
    await page.click('button[type="submit"]');

    await expect(page.locator('.login-error')).toBeVisible();
  });

  test('should logout successfully', async ({ page }) => {
    await page.fill('input[type="email"]', 'admin@mediaos.com');
    await page.fill('input[type="password"]', 'Admin@1234');
    await page.click('button[type="submit"]');

    await page.waitForTimeout(3000);

    // Click user menu
    await page.click('.user-menu');
    await page.click('.user-dropdown-item.danger');

    // Should show login page again (page title changes)
    await expect(page.locator('.login-logo-mark')).toContainText('MEDIAOS');
  });
});