import { expect, test } from '@playwright/test'

test('клик по пустому месту 3D не ломает страницу', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Диван/ }).click()
  await page.getByTestId('scene3d').click({ position: { x: 5, y: 5 } })
  await page.waitForTimeout(500)
  await expect(page.getByText('Планировщик квартиры')).toBeVisible()
})
