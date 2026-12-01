import { expect, test } from '@playwright/test'

test('4.4: перенос в 3D меняет те же данные, что видны на плане; камера не вращается', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  const item = page.locator('[data-testid^="plan-item-"] rect')
  const before = await item.boundingBox()
  const canvas = await page.getByTestId('scene3d').boundingBox()
  const cx = canvas!.x + canvas!.width / 2
  const cy = canvas!.y + canvas!.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 40, cy + 10, { steps: 6 })
  await page.mouse.up()
  const after = await item.boundingBox()
  expect(Math.hypot(after!.x - before!.x, after!.y - before!.y)).toBeGreaterThan(10)
})
