import { expect, test } from '@playwright/test'

type SceneState = { roomId: string; walls: number; items: { id: string; xCm: number; zCm: number; angleDeg: number; selected: boolean }[] }
const scene = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { __scene?: unknown }).__scene as SceneState)

// 11.1: план интерьера по умолчанию крупно показывает комнату; кнопка — вся квартира; нажатие на другую комнату переключает.
test('план: крупно комната, переключатель и переход нажатием на другую комнату', async ({ page }) => {
  await page.goto('/?tech')
  const roomW = (await page.getByTestId('plan-floor').boundingBox())!.width
  await page.getByTestId('plan-scope').click()
  const allW = (await page.getByTestId('plan-floor').boundingBox())!.width
  expect(roomW).toBeGreaterThan(allW * 1.3)
  const other = (await page.getByTestId('plan-floor-room-b').boundingBox())!
  await page.mouse.click(other.x + other.width / 2, other.y + other.height / 2)
  await expect(page.getByRole('button', { name: 'Коридор B' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => (await scene(page))?.roomId).toBe('room-b')
})

// 11.2: поворот, выбор и положение — одни данные в плане и в 3D.
test('поворот и выбор видны в 3D сразу; перенос в плане меняет координаты сцены', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  await expect.poll(async () => (await scene(page))?.items.length).toBe(1)
  const before = (await scene(page)).items[0]
  expect(before.selected).toBe(true)
  await page.getByRole('button', { name: 'Повернуть +15°' }).click()
  await expect.poll(async () => (await scene(page)).items[0].angleDeg).toBe(before.angleDeg + 15)
  const rect = page.locator('[data-testid^="plan-item-"] rect').first()
  const b = (await rect.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2 + 25, b.y + b.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await scene(page)).items[0].xCm).toBeGreaterThan(before.xCm + 5)
})

// 11.3: после переходов в сцене только предметы активной комнаты, без дублей.
test('переходы не оставляют лишних экземпляров и контуров', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  await expect.poll(async () => (await scene(page))?.items.length).toBe(1)
  await page.getByRole('button', { name: 'Коридор B' }).click()
  await expect.poll(async () => (await scene(page)).roomId).toBe('room-b')
  expect((await scene(page)).items).toHaveLength(0)
  expect((await scene(page)).walls).toBe(4)
  await page.getByRole('button', { name: 'Комната A' }).click()
  await expect.poll(async () => (await scene(page)).items.length).toBe(1)
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(1)
})
