import { test, expect } from '@playwright/test';
import { getToken } from '../helpers/api.js';

const API_BASE = process.env.E2E_API_BASE || 'http://localhost:8010';

async function listBackups() {
  const token = await getToken();
  const res = await fetch(`${API_BASE}/api/backups`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(res.ok).toBe(true);
  return res.json();
}

test('create a backup via the Settings UI and see it in the list', async ({ page }) => {
  const before = await listBackups();

  await page.goto('/settings');
  await page.getByRole('button', { name: /data export/i }).click();

  // created_at has whole seconds.
  const clickedAt = Math.floor(Date.now() / 1000) * 1000;
  await page.getByRole('button', { name: /create backup/i }).click();

  const created = page.getByText(/^Created tracker_\d{4}-\d{2}-\d{2}\.sqlite3\.gz \(/);
  await expect(created).toBeVisible({ timeout: 15_000 });
  const filename = (await created.textContent()).split(' ')[1];

  // One snapshot is kept per day, so a second one on the same day replaces
  // the first: the file is new, but the count may stay the same.
  const after = await listBackups();
  const snapshot = after.find((b) => b.filename === filename);
  expect(snapshot.size_bytes).toBeGreaterThan(0);
  expect(new Date(snapshot.created_at).getTime()).toBeGreaterThanOrEqual(clickedAt);
  const names = new Set([...before.map((b) => b.filename), filename]);
  expect(after.map((b) => b.filename).sort()).toEqual([...names].sort());

  await expect(page.getByText(`Existing backups (${after.length})`)).toBeVisible();
  await expect(page.getByText(filename, { exact: true })).toBeVisible();
});
