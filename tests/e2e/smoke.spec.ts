import { expect, test } from '@playwright/test';

const DEFAULT_VP = { centerX: 1500, centerY: 2300, scale: 0.08 };

function expectedSnappedDbu(
  sx: number,
  sy: number,
  width: number,
  height: number,
  lambdaNm: number,
  snapStepLambda = 0.5,
) {
  const wx = Math.round(DEFAULT_VP.centerX + (sx - width / 2) / DEFAULT_VP.scale);
  const wy = Math.round(DEFAULT_VP.centerY - (sy - height / 2) / DEFAULT_VP.scale);
  const stepDbu = Math.max(5, Math.round(snapStepLambda * lambdaNm));
  return {
    x: Math.round(wx / stepDbu) * stepDbu,
    y: Math.round(wy / stepDbu) * stepDbu,
  };
}

test('desktop-EDA shell runs RTL-to-GDS and supports layout DRC/extract', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto('/');

  await expect(page.getByText('VLSI Studio')).toBeVisible({ timeout: 10_000 });

  // Switch to RTL -> GDS tab, start blank, load snippet & execute flow
  await page.locator('[data-tour="nav-rtl2gds"]').click();
  await expect(page.getByRole('button', { name: /Run RTL to GDS Flow/i })).toBeDisabled();
  await page.getByLabel('Load Verilog example').selectOption('alu');
  await page.getByRole('button', { name: /Run RTL to GDS Flow/i }).click();
  await expect(page.getByText(/Layout Preview/i)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Schematic Preview/i)).toBeVisible({ timeout: 10_000 });

  // Switch back to Layout tab, draw rect, check DRC & Extract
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

for (const dpr of [1, 2] as const) {
  test(`layout pointer drag draws exact rect coordinates at dpr=${dpr}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: dpr,
    });
    const page = await context.newPage();
    await page.goto('/');

    // Toggle Input debug HUD via View inspector tab
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByLabel('Input debug HUD').check();
    await page.getByRole('button', { name: 'Props', exact: true }).click();

    await page.locator('[data-tour="tool-rect"]').click();
    const canvas = page.locator('[data-tour="layout-canvas"] canvas').first();
    await expect(canvas).toBeVisible();
    await page.waitForTimeout(150);
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) {
      await context.close();
      return;
    }

    const sx1 = 120;
    const sy1 = 120;
    const sx2 = 280;
    const sy2 = 220;

    await page.mouse.move(box.x + sx1, box.y + sy1);
    await expect(page.getByTestId('input-debug-overlay')).toContainText(`dpr: ${dpr}`);
    await page.mouse.down();
    await page.mouse.move(box.x + sx2, box.y + sy2, { steps: 6 });
    await page.mouse.up();

    await page.locator('[data-tour="tool-select"]').click();
    await page.mouse.click(box.x + (sx1 + sx2) / 2, box.y + (sy1 + sy2) / 2);

    // Default PDK is sky130A (1 lambda = 75 nm), snapStep = 0.5 lambda
    const p1 = expectedSnappedDbu(sx1, sy1, Math.round(box.width), Math.round(box.height), 75, 0.5);
    const p2 = expectedSnappedDbu(sx2, sy2, Math.round(box.width), Math.round(box.height), 75, 0.5);
    const expX = Math.min(p1.x, p2.x);
    const expY = Math.min(p1.y, p2.y);
    const expW = Math.max(p1.x, p2.x) - expX;
    const expH = Math.max(p1.y, p2.y) - expY;

    await expect(page.getByLabel('X (nm)')).toHaveValue(String(expX));
    await expect(page.getByLabel('Y (nm)')).toHaveValue(String(expY));
    await expect(page.getByLabel('W (nm)')).toHaveValue(String(expW));
    await expect(page.getByLabel('H (nm)')).toHaveValue(String(expH));

    await context.close();
  });
}
