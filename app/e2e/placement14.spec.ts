import { expect, test, type Page } from '@playwright/test'

type SceneState = { roomId: string; items: { id: string; xCm: number; zCm: number; angleDeg: number }[] }
const scene = (page: Page) => page.evaluate(() => (window as unknown as { __scene?: unknown }).__scene as SceneState)

const center = async (page: Page, testId: string) => {
  const b = (await page.getByTestId(testId).boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

/** Тянет плитку каталога в точку (x, y) и отпускает там; промежуточная пауза нужна для кандидата. */
async function dragTile(page: Page, name: string, to: { x: number; y: number }, release = true) {
  const tile = (await page.getByRole('button', { name, exact: true }).boundingBox())!
  await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2)
  await page.mouse.down()
  await page.mouse.move(tile.x + tile.width / 2 + 12, tile.y + tile.height / 2 + 12, { steps: 3 })
  await page.mouse.move(to.x, to.y, { steps: 6 })
  if (release) await page.mouse.up()
}

// 14.1, 14.2, 14.5: перенос из каталога в план; допустимое отпускание фиксируется один раз, недопустимое отклоняется.
test('перенос из каталога в план: допустимо — один предмет, недопустимо — ничего', async ({ page }) => {
  await page.goto('/?tech')
  await dragTile(page, 'Добавить: Диван', await center(page, 'plan-floor'))
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(1)
  await expect.poll(async () => (await scene(page)).items.length).toBe(1)
  await page.keyboard.press('Delete')
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(0)

  // за пределами комнаты (на плане над коридором B): красный кандидат, при отпускании предмет не создаётся
  await page.getByTestId('plan-scope').click()
  const corridor = await center(page, 'plan-floor-room-b')
  await dragTile(page, 'Добавить: Диван', corridor, false)
  await expect(page.getByTestId('plan-candidate')).toBeVisible()
  await page.mouse.up()
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(0)
  await expect(page.getByTestId('message')).toContainText('Предмет не добавлен')
})

// 14.6: Escape отменяет перенос из каталога.
test('Escape отменяет перенос из каталога', async ({ page }) => {
  await page.goto('/?tech')
  await dragTile(page, 'Добавить: Диван', await center(page, 'plan-floor'), false)
  await expect(page.getByTestId('plan-candidate')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('plan-candidate')).toHaveCount(0)
  await page.mouse.up()
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(0)
})

// 14.4: поворот ручкой с привязкой 15° и стрелками; единый валидатор.
test('поворот ручкой и сдвиг стрелками', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  await expect.poll(async () => (await scene(page)).items.length).toBe(1)
  const before = (await scene(page)).items[0]
  const handle = await center(page, 'rotate-handle')
  const item = (await page.locator('[data-testid^="plan-item-"] rect').first().boundingBox())!
  const cx = item.x + item.width / 2
  const cy = item.y + item.height / 2
  await page.mouse.move(handle.x, handle.y)
  await page.mouse.down()
  await page.mouse.move(cx + 80, cy + 5, { steps: 6 }) // справа от центра: около 90°
  await page.mouse.up()
  await expect.poll(async () => (await scene(page)).items[0].angleDeg % 15).toBe(0)
  const after = (await scene(page)).items[0]
  expect(after.angleDeg).not.toBe(before.angleDeg)

  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await scene(page)).items[0].xCm).toBe(after.xCm + 1)
  await page.keyboard.press('Shift+ArrowDown')
  await expect.poll(async () => (await scene(page)).items[0].zCm).toBe(after.zCm + 10)
})

// 14.2: перенос из каталога в 3D — координаты определяются лучом по плоскости пола и совпадают с планом.
test('перенос из каталога в 3D: предмет ставится, координаты сцены и плана совпадают', async ({ page }) => {
  await page.goto('/?tech')
  const c = (await page.getByTestId('scene3d').boundingBox())!
  // ищем допустимую точку: центр комнаты в сцене лежит около центра области
  await dragTile(page, 'Добавить: Диван', { x: c.x + c.width * 0.5, y: c.y + c.height * 0.62 })
  await expect.poll(async () => (await scene(page)).items.length).toBe(1)
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(1)
  const s = (await scene(page)).items[0]
  const plan = (await page.locator('[data-testid^="plan-item-"] rect').first().boundingBox())!
  const floor = (await page.getByTestId('plan-floor').boundingBox())!
  // положение на плане в долях комнаты (по чистовому размеру 380 × 270 см) совпадает с координатами сцены
  const fx = (plan.x + plan.width / 2 - floor.x) / floor.width
  expect(fx).toBeCloseTo((s.xCm - 15) / 380, 1)
})
