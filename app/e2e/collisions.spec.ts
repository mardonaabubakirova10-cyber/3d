import { expect, test } from '@playwright/test'

test('5.4: перенос предмета на другой предмет запрещается с причиной; предмет остаётся на месте', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  await page.getByRole('button', { name: /Добавить: Блок/ }).click()
  const items = page.locator('[data-testid^="plan-item-"] rect')
  await expect(items).toHaveCount(2)
  const cube = await items.nth(0).boundingBox()
  const block = await items.nth(1).boundingBox()
  const bx = block!.x + block!.width / 2
  const by = block!.y + block!.height / 2
  await page.mouse.move(bx, by)
  await page.mouse.down()
  await page.mouse.move(cube!.x + cube!.width / 2, cube!.y + cube!.height / 2, { steps: 8 })
  await expect(page.getByTestId('message')).toContainText('пересекается')
  await page.mouse.up()
  const after = await items.nth(1).boundingBox()
  expect(Math.abs(after!.x - block!.x)).toBeLessThan(2)
  expect(Math.abs(after!.y - block!.y)).toBeLessThan(2)
})

test('5.5: нельзя поставить предмет в дверную зону', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  const item = page.locator('[data-testid^="plan-item-"] rect')
  const floor = await page.getByTestId('plan-floor').boundingBox()
  const box = await item.boundingBox()
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
  await page.mouse.down()
  // к правой стене, где дверь (z≈100–180 из 15–285): центр стены по высоте
  await page.mouse.move(floor!.x + floor!.width - box!.width / 2 - 1, floor!.y + floor!.height * 0.5, { steps: 10 })
  await expect(page.getByTestId('message')).toContainText('дверь')
  await page.mouse.up()
})
