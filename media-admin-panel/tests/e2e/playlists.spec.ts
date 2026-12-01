import { test, expect } from '@playwright/test';

// Proper UTF-8 strings now that source encoding is fixed
const PAGE_TITLE_PLAYLISTS = "Playlists";
const BTN_NOVA_PLAYLIST = "Nova Playlist";

test.describe('Playlists Page', () => {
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

  // Use nth(4) for Playlists based on debug output
  async function gotoPlaylistsPage(page) {
    const navItems = page.locator('.nav-item');
    await navItems.nth(4).click();
    await page.waitForTimeout(1000);
  }

  test('should navigate to Playlists page', async ({ page }) => {
    await gotoPlaylistsPage(page);
    await expect(page.locator('.page-title')).toContainText(PAGE_TITLE_PLAYLISTS);
  });

  test('should show playlists table', async ({ page }) => {
    await gotoPlaylistsPage(page);
    await expect(page.locator('table')).toBeVisible();
  });

  test('should have create button', async ({ page }) => {
    await gotoPlaylistsPage(page);
    await expect(page.locator('button >> text=' + BTN_NOVA_PLAYLIST)).toBeVisible();
  });

  test('should open signed URL modal', async ({ page }) => {
    await gotoPlaylistsPage(page);

    const rows = page.locator('tbody tr');
    const count = await rows.count();

    if (count > 0) {
      // Click the signed URL button (usually a link/icon)
      const signedUrlBtn = rows.first().locator('button >> text=🔗').or(
        rows.first().locator('a >> text=🔗')
      );
      if (await signedUrlBtn.count() > 0) {
        await signedUrlBtn.first().click();
        await expect(page.locator('.modal')).toBeVisible();
        await expect(page.locator('.modal-title')).toContainText('Signed URL');

        // Close modal
        await page.click('.close-btn');
      }
    }
  });
});