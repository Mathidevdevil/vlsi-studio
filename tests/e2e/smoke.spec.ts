import { expect, test } from '@playwright/test';

test('home starts clean, runs RTL-to-GDS, and supports layout DRC/extract', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto('/');

  await expect(page.getByText('VLSI Studio')).toBeVisible({ timeout: 10_000 });
  // Home page starts on RTL input with no pre-loaded default run
  await expect(page.getByRole('button', { name: /Run RTL to GDS Flow/i })).toBeDisabled();
  await expect(page.getByText(/Generated Cell:/i)).toHaveCount(0);

  // Enter RTL code via example selector and run -> shows Layout & Schematic previews
  await page.getByLabel('Load Verilog example').selectOption('alu');
  await page.getByRole('button', { name: /Run RTL to GDS Flow/i }).click();
  await expect(page.getByText(/Layout Preview/i)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Schematic Preview/i)).toBeVisible({ timeout: 10_000 });

  // Switch to Layout tab, draw a shape, run DRC and Extraction
  await page.locator('[data-tour="nav-layout"]').click();
  await page.locator('[data-tour="tool-rect"]').click();
  const canvas = page.locator('[data-tour="layout-canvas"] canvas').first();
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    await page.mouse.move(box.x + 80, box.y + 80);
    await page.mouse.down();
    await page.mouse.move(box.x + 180, box.y + 150, { steps: 5 });
    await page.mouse.up();
  }

  await page.locator('[data-tour="tab-drc"]').click();
  await page.locator('[data-tour="run-drc-btn"]').click();
  await expect(page.getByText(/DRC Clean|violation/i).first()).toBeVisible({ timeout: 10_000 });

  await page.locator('[data-tour="tab-extract"]').click();
  await page.locator('[data-tour="run-extract-btn"]').click();
  await expect(page.getByText(/\.subckt/i).first()).toBeVisible({ timeout: 10_000 });
  expect(errors).toEqual([]);
});
