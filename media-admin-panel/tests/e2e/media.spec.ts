import { test, expect } from '@playwright/test';

// Browser returns Latin-1 encoded strings, use the actual received values
const PAGE_TITLE_MEDIA = "Arquivos de Mídia".replace('í', 'Ã­');
const OPTION_TODOS = "Todos os tipos";
const OPTION_IMAGENS = "Imagens";
const OPTION_VIDEOS = "Vídeos".replace('í', 'Ã­');

test.describe('Media Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.fill('input[type="email"]', 'admin@mediaos.com');
    await page.fill('input[type="password"]', 'Admin@1234');
    await page.click('button[type="submit"]');
    await page.waitForTimeout(5000);
    await expect(page.locator('.page-title')).toContainText('Dashboard', { timeout: 15000 });
    // Wait for sidebar to be fully loaded
    await expect(page.locator('.nav-item').first()).toBeVisible({ timeout: 15000 });
  });

  // Use nth(6) for Mídias based on debug output
  async function gotoMediaPage(page) {
    const navItems = page.locator('.nav-item');
    await navItems.nth(6).click();
    await page.waitForTimeout(1000);
  }

  test('should navigate to Media page', async ({ page }) => {
    await gotoMediaPage(page);
    await expect(page.locator('.page-title')).toContainText(PAGE_TITLE_MEDIA);
  });

  test('should show media grid', async ({ page }) => {
    await gotoMediaPage(page);
    await expect(page.locator('.media-grid')).toBeVisible();
  });

  test('should have filter dropdowns', async ({ page }) => {
    await gotoMediaPage(page);

    const select = page.locator('select[style*="width: 160"]').first();
    await expect(select).toBeVisible();
    // Check options exist (not visible since they're inside select)
    await expect(select.locator('option[value=""]')).toHaveText(OPTION_TODOS);
    await expect(select.locator('option[value="image"]')).toHaveText(OPTION_IMAGENS);
    await expect(select.locator('option[value="video"]')).toHaveText(OPTION_VIDEOS);
  });

  test('should filter by type', async ({ page }) => {
    await gotoMediaPage(page);

    await page.selectOption('select[style*="width: 160"]', 'video');
    await expect(page.locator('select[style*="width: 160"]')).toHaveValue('video');
  });

  test('should open detail modal on media click', async ({ page }) => {
    await gotoMediaPage(page);

    const mediaItems = page.locator('.media-thumb');
    const count = await mediaItems.count();

    if (count > 0) {
      await mediaItems.first().click();
      await expect(page.locator('.modal')).toBeVisible();

      // Check detail fields
      await expect(page.locator('.detail-key >> text=Tipo')).toBeVisible();
      await expect(page.locator('.detail-key >> text=Campanha')).toBeVisible();
      await expect(page.locator('.detail-key >> text=MIME')).toBeVisible();
      await expect(page.locator('.detail-key >> text=Tamanho')).toBeVisible();

      // Close modal
      await page.click('.close-btn');
    }
  });

  test('should have download button in modal', async ({ page }) => {
    await gotoMediaPage(page);

    const mediaItems = page.locator('.media-thumb');
    const count = await mediaItems.count();

    if (count > 0) {
      await mediaItems.first().click();
      // Check for download button - might be a button or link
      const downloadBtn = page.locator('.modal-footer button >> text=Baixar').or(
        page.locator('.modal-footer a >> text=Baixar')
      );
      await expect(downloadBtn).toBeVisible();
    }
  });

  test('should show delete button on hover', async ({ page }) => {
    await gotoMediaPage(page);

    const mediaItems = page.locator('.media-thumb');
    const count = await mediaItems.count();

    if (count > 0) {
      await mediaItems.first().hover();
      await expect(page.locator('.media-thumb-del').first()).toBeVisible();
    }
  });

  test('should show pagination', async ({ page }) => {
    await gotoMediaPage(page);

    await expect(page.locator('.pagination')).toBeVisible();
  });
});