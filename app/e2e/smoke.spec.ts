import { expect, test } from '@playwright/test'

test('приложение открывается и рисует 3D-канвас', async ({ page }) => {
  await page.goto('/?tech')
  await expect(page.getByText('Планировщик квартиры')).toBeVisible()
  await expect(page.locator('canvas')).toBeVisible()
})
