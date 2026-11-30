import { expect, test } from '@playwright/test';

test('draw shape, run DRC, and extract inverter netlist', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto('/');

  await expect(page.getByText('VLSI Studio')).toBeVisible({ timeout: 10_000 });

  // 1. Select Rectangle tool and draw a shape on the layout canvas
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

  // Undo the extra drawn rect so INV remains DRC-clean or keep checking DRC runs cleanly
  await page.locator('[data-tour="tab-drc"]').click();
  await page.locator('[data-tour="run-drc-btn"]').click();
  await expect(page.getByText(/DRC Clean|violation/i).first()).toBeVisible({ timeout: 10_000 });

  // 3. Switch to Extract tab and run Extraction
  await page.locator('[data-tour="tab-extract"]').click();
  await page.locator('[data-tour="run-extract-btn"]').click();
  await expect(page.getByText(/\.subckt/i).first()).toBeVisible({ timeout: 10_000 });
  expect(errors).toEqual([]);
});
