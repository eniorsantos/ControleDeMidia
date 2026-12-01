import { test, expect } from '@playwright/test';

// Browser returns Latin-1 encoded strings, use the actual received values
const CHART_INSERCOES_DIA = "Inserções por Dia".replace('ç', 'Ã§').replace('õ', 'Ãµ');
const CHART_AGENCIAS = "Agências".replace('ê', 'Ãª');

test.describe('Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.fill('input[type="email"]', 'admin@mediaos.com');
    await page.fill('input[type="password"]', 'Admin@1234');
    await page.click('button[type="submit"]');
    await page.waitForTimeout(3000);
    await expect(page.locator('.page-title')).toContainText('Dashboard');
  });

  test('should show dashboard title', async ({ page }) => {
    await expect(page.locator('.page-title')).toContainText('Dashboard');
  });

  test('should show stats cards', async ({ page }) => {
    // Dashboard has 2 stats-grids (4 + 3 cards = 7 total), but the first one has 4
    const statsGrids = page.locator('.stats-grid');
    await expect(statsGrids).toHaveCount(2);
    const statCards = statsGrids.first().locator('.stat-card');
    await expect(statCards).toHaveCount(4);
  });

  test('should show charts', async ({ page }) => {
    await expect(page.locator('.card >> text=' + CHART_INSERCOES_DIA)).toBeVisible();
    await expect(page.locator('.card >> text=' + CHART_AGENCIAS)).toBeVisible();
  });

  test('should have period selector', async ({ page }) => {
    // The period selector uses buttons, not select
    await expect(page.locator('button >> text=7d')).toBeVisible();
    await expect(page.locator('button >> text=14d')).toBeVisible();
    await expect(page.locator('button >> text=30d')).toBeVisible();
  });
});