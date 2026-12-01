import { expect, test } from '@playwright/test'

// Быстрый выбор сверху: помещение, стены, пол, мебель.
test('верхняя панель: пол, все стены комнаты одним шагом, помещение и мебель', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('/?tech')
  const panel = page.getByTestId('pick-panel')

  await page.getByTestId('pick-floor').click()
  await panel.getByRole('button', { name: 'Ламинат: Орех' }).click()
  await expect(page.getByTestId('plan-floor')).toHaveAttribute('data-floor', 'laminate:walnut')
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)

  await page.getByTestId('pick-walls').click()
  await panel.getByRole('button', { name: 'Краска: Мятная' }).click()
  for (const id of ['w-a-top', 'w-shared', 'w-a-bottom', 'w-a-left']) {
    await expect(page.getByTestId('plan-finish-' + id)).toHaveAttribute('data-material', 'paint-mint')
  }
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(page.getByTestId('plan-finish-w-left').or(page.getByTestId('plan-finish-w-a-left'))).toHaveAttribute('data-material', '')

  await page.getByTestId('pick-room').click()
  await expect(panel).toBeVisible()
  await panel.getByRole('button', { name: 'Коридор B' }).click()
  await expect(panel).toHaveCount(0)
  await expect(page.getByTestId('pick-room')).toContainText('Коридор B')

  await page.getByTestId('pick-room').click()
  await panel.getByRole('button', { name: 'Комната A' }).click()
  await page.getByTestId('pick-furniture').click()
  await panel.getByRole('button', { name: 'Диваны' }).click()
  await panel.getByRole('button', { name: 'Добавить: Компактный диван' }).click()
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(1)
  expect(errors).toEqual([])
})
