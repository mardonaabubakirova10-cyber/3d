import { expect, test } from '@playwright/test'

test('4.4: перенос мышью в плане — допустимый фиксируется, запрещённый отклоняется', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  const item = page.locator('[data-testid^="plan-item-"] rect')
  await expect(item).toHaveCount(1)
  const box = await item.boundingBox()
  const floor = await page.getByTestId('plan-floor').boundingBox()
  const cx = box!.x + box!.width / 2
  const cy = box!.y + box!.height / 2
  // допустимый перенос на 50 px влево
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx - 50, cy, { steps: 5 })
  await page.mouse.up()
  const moved = await item.boundingBox()
  expect(moved!.x).toBeLessThan(box!.x - 30)
  // запрещённый: далеко за левую стену
  const cx2 = moved!.x + moved!.width / 2
  await page.mouse.move(cx2, cy)
  await page.mouse.down()
  await page.mouse.move(floor!.x - 80, cy, { steps: 8 })
  await expect(page.getByTestId('message')).toHaveText('Предмет выходит за стену')
  await page.mouse.up()
  const after = await item.boundingBox()
  expect(Math.abs(after!.x - moved!.x)).toBeLessThan(2) // вернулся на прежнее место
  expect(after!.x).toBeGreaterThan(floor!.x)
  // поворот и отмена
  await page.keyboard.press('r')
  await page.getByRole('button', { name: 'Отмена' }).click()
})
