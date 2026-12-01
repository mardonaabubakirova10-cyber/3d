import { expect, test } from '@playwright/test'

test('план показывает всю квартиру из общей модели: обе комнаты, общая стена и дверь по одному разу', async ({ page }) => {
  await page.goto('/?tech')
  await expect(page.getByTestId('plan-floor')).toBeVisible()
  await expect(page.getByTestId('plan-floor-room-b')).toBeVisible()
  await expect(page.getByTestId('plan-wall-w-shared')).toHaveCount(1)
  await expect(page.getByTestId('plan-opening-door-ab')).toHaveCount(1)
  await expect(page.getByTestId('plan-label-room-a')).toContainText('Комната A')
})

test('размеры на плане совпадают с моделью в см (AC-02)', async ({ page }) => {
  await page.goto('/?tech')
  const plan = page.getByTestId('plan')
  const floorA = page.getByTestId('plan-floor')
  const floorB = page.getByTestId('plan-floor-room-b')
  const [a, b] = await Promise.all([floorA.boundingBox(), floorB.boundingBox()])
  // чистые размеры: A = 370 × 270, B = 170 × 270 (стены 30/10)
  expect(a!.width / a!.height).toBeCloseTo(370 / 270, 1)
  expect(b!.width / b!.height).toBeCloseTo(170 / 270, 1)
  expect(Math.abs(a!.height - b!.height)).toBeLessThan(4) // разница — только толщина обводки активной комнаты
  await expect(plan).toBeVisible()
})

test('масштаб колесом меняет размер на экране, а положение предмета в см остаётся', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Диван/ }).first().click()
  const item = page.locator('[data-testid^="plan-item-"] rect').first()
  const floor = page.getByTestId('plan-floor')
  const rel = async () => {
    const i = (await item.boundingBox())!
    const f = (await floor.boundingBox())!
    return { w: i.width / f.width, x: (i.x - f.x) / f.width, y: (i.y - f.y) / f.height }
  }
  const before = await rel()
  const widthBefore = (await floor.boundingBox())!.width
  const box = (await page.getByTestId('plan').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -400)
  await page.waitForTimeout(150)
  const zoomed = (await floor.boundingBox())!
  expect(zoomed.width).toBeGreaterThan(widthBefore * 1.2)
  const after = await rel()
  expect(after.w).toBeCloseTo(before.w, 1)
  expect(after.x).toBeCloseTo(before.x, 1)
  expect(after.y).toBeCloseTo(before.y, 1)
})

test('перетаскивание пустого места сдвигает план, двойной щелчок возвращает вид', async ({ page }) => {
  await page.goto('/?tech')
  const floor = page.getByTestId('plan-floor')
  const start = (await floor.boundingBox())!
  const plan = (await page.getByTestId('plan').boundingBox())!
  const sx = plan.x + plan.width - 15
  const sy = plan.y + plan.height - 15
  await page.mouse.move(sx, sy)
  await page.mouse.down()
  await page.mouse.move(sx + 60, sy + 25, { steps: 5 })
  await page.mouse.up()
  const moved = (await floor.boundingBox())!
  expect(moved.x - start.x).toBeCloseTo(60, 0)
  expect(moved.y - start.y).toBeCloseTo(25, 0)
  await page.getByTestId('plan').dblclick({ position: { x: plan.width - 15, y: plan.height - 15 } })
  const back = (await floor.boundingBox())!
  expect(back.x).toBeCloseTo(start.x, 0)
  expect(back.y).toBeCloseTo(start.y, 0)
})

test('перенос предмета после масштаба и сдвига попадает под указатель', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Диван/ }).first().click()
  const plan = (await page.getByTestId('plan').boundingBox())!
  await page.mouse.move(plan.x + plan.width / 2, plan.y + plan.height / 2)
  await page.mouse.wheel(0, 300)
  await page.waitForTimeout(150)
  const item = page.locator('[data-testid^="plan-item-"] rect').first()
  const b = (await item.boundingBox())!
  const cx = b.x + b.width / 2
  const cy = b.y + b.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 8, cy + 4, { steps: 4 })
  await page.mouse.up()
  const a = (await item.boundingBox())!
  // предмет следует за указателем (сетка 5 см даёт небольшую погрешность)
  expect(Math.abs(a.x - b.x - 8)).toBeLessThan(6)
  expect(Math.abs(a.y - b.y - 4)).toBeLessThan(6)
})
