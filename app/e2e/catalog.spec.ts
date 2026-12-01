import { expect, test } from '@playwright/test'

// 13.5: каталог по умолчанию показывает предметы для типа комнаты, «Все» — весь.
test('фильтр каталога по типу комнаты', async ({ page }) => {
  await page.goto('/?tech')
  // комната A в технической сцене — гостиная
  await expect(page.getByRole('button', { name: 'Добавить: Большой диван' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Добавить: Плита' })).toHaveCount(0)
  await page.getByRole('button', { name: /^Все \(/ }).click()
  await expect(page.getByRole('button', { name: 'Добавить: Плита' })).toBeVisible()
})

// 13.6, AC-13: ошибка загрузки одной модели не ломает редактор; повтор работает.
test('ошибка загрузки модели: сообщение, остальное работает, повтор', async ({ page }) => {
  await page.route('**/models/sofa_03/**', (r) => r.abort())
  await page.goto('/?tech')
  await page.getByRole('button', { name: 'Добавить: Большой диван' }).click()
  await expect(page.getByTestId('model-error')).toBeVisible()
  await expect(page.getByTestId('message')).toContainText('Не удалось загрузить модель')
  // редактор жив: можно добавить другой предмет, переключить комнату
  await page.getByRole('button', { name: 'Коридор B' }).click()
  await page.getByRole('button', { name: 'Комната A' }).click()
  await page.unroute('**/models/sofa_03/**')
  await page.getByRole('button', { name: 'Повторить загрузку' }).click()
  await expect(page.getByTestId('model-error')).toHaveCount(0)
})
