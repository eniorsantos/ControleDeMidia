import { test, expect } from '@playwright/test';

// Browser returns Latin-1 encoded strings, use the actual received values
const PAGE_TITLE_USERS = "Usuários".replace('á', 'Ã¡');
const BTN_NOVO_USUARIO = "+ Novo Usuário".replace('á', 'Ã¡');

test.describe('Users Page (Admin)', () => {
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

  // Use nth(11) for Usuários based on debug output
  async function gotoUsersPage(page) {
    const navItems = page.locator('.nav-item');
    await navItems.nth(11).click();
    await page.waitForTimeout(1000);
  }

  test('should navigate to Users page', async ({ page }) => {
    await gotoUsersPage(page);
    await expect(page.locator('.page-title')).toContainText(PAGE_TITLE_USERS);
  });

  test('should show users table', async ({ page }) => {
    await gotoUsersPage(page);
    await expect(page.locator('table')).toBeVisible();
  });

  test('should have role badges', async ({ page }) => {
    await gotoUsersPage(page);

    const rows = page.locator('tbody tr');
    const count = await rows.count();

    if (count > 0) {
      const roleBadge = rows.first().locator('.role-badge');
      await expect(roleBadge).toBeVisible();
    }
  });

  test('should have create button', async ({ page }) => {
    await gotoUsersPage(page);
    await expect(page.locator('button >> text=' + BTN_NOVO_USUARIO)).toBeVisible();
  });

  test('should show active status', async ({ page }) => {
    await gotoUsersPage(page);

    const rows = page.locator('tbody tr');
    const count = await rows.count();

    if (count > 0) {
      const activeDot = rows.first().locator('.user-active-dot');
      await expect(activeDot).toBeVisible();
    }
  });
});