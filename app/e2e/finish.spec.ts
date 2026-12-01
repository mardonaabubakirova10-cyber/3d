import { expect, test } from '@playwright/test'

// 12.1–12.6: выбор стены, краска и обои, независимость сторон, отмена, сохранение при переходах.
test('отделка стороны общей стены: назначение, независимость, отмена, переходы', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByTestId('plan-surface-hit-w-shared').click()
  await expect(page.getByTestId('surface-panel')).toContainText('общая с «Коридор B»')
  await page.getByRole('button', { name: 'Краска: Мятная' }).click()
  await expect(page.getByTestId('plan-finish-w-shared')).toHaveAttribute('data-material', 'paint-mint')
  await expect(page.getByTestId('surface-current')).toHaveText('Мятная')

  // другая сторона той же перегородки не затронута
  await page.getByRole('button', { name: 'Коридор B' }).click()
  await expect(page.getByTestId('plan-finish-w-shared')).toHaveAttribute('data-material', '')
  await page.getByRole('button', { name: 'Комната A' }).click()
  await expect(page.getByTestId('plan-finish-w-shared')).toHaveAttribute('data-material', 'paint-mint')

  // обои, затем отмена возвращает краску
  await page.getByTestId('plan-surface-hit-w-shared').click()
  await page.getByRole('button', { name: 'Обои: Полоска' }).click()
  await expect(page.getByTestId('plan-finish-w-shared')).toHaveAttribute('data-material', 'paper-stripes')
  await page.getByRole('button', { name: 'Отмена' }).click()
  await expect(page.getByTestId('plan-finish-w-shared')).toHaveAttribute('data-material', 'paint-mint')
})
