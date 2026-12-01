import { expect, test } from '@playwright/test'

// 15.1, 15.2, 15.5, 15.6: полный сценарий для 1, 2 и 3 комнат: параметры → схема → настройка → интерьер
// (мебель, отделка) → возврат в настройку → снова интерьер: ничего не потеряно; отмена откатывает по шагам.
for (const [rooms, area] of [['1 комната', '42'], ['2 комнаты', '70'], ['3 комнаты', '95']] as const) {
  test(`сквозной сценарий «${rooms}»: мебель и отделка переживают возврат в настройку`, async ({ page }) => {
    await page.goto('/')
    await page.getByRole('radio', { name: rooms }).click()
    await page.getByLabel('Примерная площадь, м²').fill(area)
    await page.getByRole('button', { name: 'Подобрать планировки' }).click()
    await page.locator('[data-testid^="layout-"]:not([data-testid^="layout-area"])').first().getByRole('button', { name: /схему/ }).click()
    await expect(page.getByTestId('screen-setup')).toBeVisible()
    await page.getByRole('button', { name: 'Далее: интерьер' }).click()
    await expect(page.locator('canvas')).toBeVisible()

    // мебель: диван в активной комнате (весь каталог, чтобы не зависеть от типа комнаты)
    await page.getByRole('button', { name: /^Все \(/ }).click()
    await page.getByRole('button', { name: 'Добавить: Диван', exact: true }).click()
    await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(1)

    // отделка: краска на первую стену комнаты
    await page.locator('[data-testid^="plan-surface-hit-"]').first().click()
    await page.getByRole('button', { name: 'Краска: Мятная' }).click()
    await expect(page.locator('[data-material="paint-mint"]')).toHaveCount(1)

    // возврат в настройку: размеры доступны там, мебель и отделка сохраняются
    await page.getByTestId('back-to-setup').click()
    await expect(page.getByTestId('screen-setup')).toBeVisible()
    await expect(page.locator('canvas')).toHaveCount(0)
    await page.getByRole('button', { name: 'Далее: интерьер' }).click()
    await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(1)
    await expect(page.locator('[data-material="paint-mint"]')).toHaveCount(1)

    // переходы между комнатами не теряют мебель
    const chips = page.getByRole('group', { name: 'Активная комната' }).getByRole('button')
    const n = await chips.count()
    for (let i = 0; i < n; i++) await chips.nth(i).click()
    await chips.nth(0).click()
    await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(1)

    // отмена: сначала отделка, потом мебель; повтор возвращает
    await page.keyboard.press('Control+z')
    await expect(page.locator('[data-material="paint-mint"]')).toHaveCount(0)
    await page.keyboard.press('Control+z')
    await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(0)
    await page.keyboard.press('Control+y')
    await page.keyboard.press('Control+y')
    await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(1)
    await expect(page.locator('[data-material="paint-mint"]')).toHaveCount(1)
  })
}
