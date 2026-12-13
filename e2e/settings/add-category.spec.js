import { test, expect } from '@playwright/test';
import { getCategories, getToken } from '../helpers/api.js';

const API_BASE = process.env.E2E_API_BASE || 'http://localhost:8010';

test('add a category via the Settings UI', async ({ page }) => {
  const categoryName = `E2E Cat ${Date.now()}`;

  await page.goto('/settings');
  // Categories is the default tab; we still click to make the test resilient
  // to the default changing later.
  await page.locator('nav').getByRole('button', { name: /^categories$/i }).click();

  await page.getByPlaceholder('Category name').fill(categoryName);
  await page.getByRole('main').getByRole('button', { name: /^add$/i }).click();

  await expect.poll(async () => (await getCategories()).map((c) => c.name), { timeout: 10_000 })
    .toContain(categoryName);

  // Cleanup.
  const created = (await getCategories()).find((c) => c.name === categoryName);
  if (created) {
    await fetch(`${API_BASE}/api/categories/${created.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${await getToken()}` },
    });
  }
});
