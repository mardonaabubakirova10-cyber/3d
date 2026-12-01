import { expect, test, type Page } from '@playwright/test'

const setParams = async (page: Page, rooms: string, area: string) => {
  await page.getByRole('radio', { name: rooms }).click()
  await page.getByLabel('Примерная площадь, м²').fill(area)
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
}

test('обычный запуск начинается с параметров, мебели нет (AC-01)', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('screen-params')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
})

test('ошибки ввода площади понятны и не пускают дальше', async ({ page }) => {
  await page.goto('/')
  await setParams(page, '2 комнаты', '')
  await expect(page.getByTestId('area-error')).toContainText('Введите')
  await page.getByLabel('Примерная площадь, м²').fill('abc')
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await expect(page.getByTestId('area-error')).toContainText('число')
  await page.getByLabel('Примерная площадь, м²').fill('900')
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await expect(page.getByTestId('area-error')).toContainText('от 20 до 150')
  await expect(page.getByTestId('screen-layout')).toHaveCount(0)
})

for (const [rooms, area, firstId] of [['1 комната', '36', '1A'], ['2 комнаты', '66,5', '2V'], ['3 комнаты', '90 м²', '3V']] as const) {
  test(`сценарий «${rooms}» → площадь → схема → настройка → интерьер без мебели`, async ({ page }) => {
    await page.goto('/')
    await setParams(page, rooms, area)
    await expect(page.getByTestId('screen-layout')).toBeVisible()
    await expect(page.locator('[data-testid^="layout-"]:not([data-testid^="layout-area"])')).toHaveCount(3)
    // приблизительный характер и фактическая площадь показаны
    await expect(page.getByTestId('screen-layout')).toContainText('приблизительные')
    await expect(page.getByTestId(`layout-area-${firstId}`)).toContainText('Площадь схемы')
    await page.getByTestId(`layout-${firstId}`).getByRole('button', { name: 'Выбрать эту схему' }).click()
    await expect(page.getByTestId('screen-setup')).toBeVisible()
    await expect(page.getByTestId('area-net')).toContainText('м²')
    await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(0)
    await page.getByRole('button', { name: 'Далее: интерьер' }).click()
    await expect(page.locator('canvas')).toBeVisible()
    await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(0)
  })
}

test('возврат между шагами не теряет ввод и выбранную схему (7.5)', async ({ page }) => {
  await page.goto('/')
  await setParams(page, '2 комнаты', '58')
  await page.getByTestId('layout-2B').getByRole('button', { name: 'Выбрать эту схему' }).click()
  await page.getByRole('button', { name: 'Назад к схемам' }).click()
  await expect(page.getByTestId('layout-2B')).toContainText('выбрана')
  await page.getByRole('button', { name: 'Назад к параметрам' }).click()
  await expect(page.getByLabel('Примерная площадь, м²')).toHaveValue('58')
  await expect(page.getByRole('radio', { name: '2 комнаты' })).toHaveAttribute('aria-checked', 'true')
  // повторный выбор той же схемы продолжает работу
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.getByTestId('layout-2B').getByRole('button', { name: 'Продолжить с этой схемой' }).click()
  await expect(page.getByTestId('screen-setup')).toBeVisible()
})

test('замена схемы без правок — сразу; с правками — после подтверждения, история очищается', async ({ page }) => {
  await page.goto('/')
  await setParams(page, '2 комнаты', '58')
  await page.getByTestId('layout-2B').getByRole('button', { name: 'Выбрать эту схему' }).click()
  // без правок другая схема заменяет квартиру сразу
  await page.getByRole('button', { name: 'Назад к схемам' }).click()
  await page.getByTestId('layout-2A').getByRole('button', { name: 'Выбрать эту схему' }).click()
  await expect(page.getByTestId('screen-setup')).toContainText('2А')
  // добавляем мебель в интерьере — это правка
  await page.getByRole('button', { name: 'Далее: интерьер' }).click()
  await page.getByRole('button', { name: /Добавить: Диван/ }).click()
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(1)
  await page.getByRole('button', { name: /Планировка/ }).click()
  await page.getByTestId('layout-2B').getByRole('button', { name: 'Выбрать эту схему' }).click()
  await expect(page.getByTestId('replace-confirm')).toBeVisible()
  // отказ оставляет всё как было
  await page.getByRole('button', { name: 'Оставить текущую' }).click()
  await expect(page.getByTestId('replace-confirm')).toHaveCount(0)
  await page.getByRole('button', { name: /Интерьер/ }).click()
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(1)
  // подтверждение заменяет квартиру и очищает историю
  await page.getByRole('button', { name: /Планировка/ }).click()
  await page.getByTestId('layout-2B').getByRole('button', { name: 'Выбрать эту схему' }).click()
  await page.getByRole('button', { name: 'Заменить' }).click()
  await expect(page.getByTestId('screen-setup')).toContainText('2Б')
  await page.getByRole('button', { name: 'Далее: интерьер' }).click()
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Отмена' })).toBeDisabled()
})
