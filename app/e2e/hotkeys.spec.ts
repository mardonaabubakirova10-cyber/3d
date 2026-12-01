import { expect, test, type Page } from '@playwright/test'

// Русская раскладка: key — русская буква, code — физическая клавиша.
const press = (page: Page, code: string, key: string, mods: { ctrlKey?: boolean } = {}) =>
  page.evaluate(
    (init) => window.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true })),
    { code, key, ...mods },
  )

test('горячие клавиши работают в русской раскладке', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Блок/ }).click()
  const item = page.locator('[data-testid^="plan-item-"]')
  const angle0 = await item.getAttribute('transform')
  await press(page, 'KeyR', 'к')
  await expect(item).not.toHaveAttribute('transform', angle0!)
  await press(page, 'KeyZ', 'я', { ctrlKey: true })
  await expect(item).toHaveAttribute('transform', angle0!)
  await press(page, 'KeyY', 'н', { ctrlKey: true })
  await expect(item).not.toHaveAttribute('transform', angle0!)
})

test('на шаге настройки изменение геометрии можно отменить и повторить (AC-16)', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('textbox').fill('50')
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.getByRole('button', { name: 'Выбрать эту схему' }).first().click()
  const ceiling = page.getByTestId('ceiling-input')
  await ceiling.fill('300')
  await page.getByTestId('apply-ceiling').click()
  await page.getByRole('button', { name: 'Отмена' }).click()
  await expect(ceiling).toHaveValue('270')
  await page.keyboard.press('Control+y')
  await expect(ceiling).toHaveValue('300')
})

test('отпускание вне плана и 3D ничего не меняет (14.6)', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  const item = page.locator('[data-testid^="plan-item-"]')
  const before = await item.getAttribute('transform')
  const rect = (await item.locator('rect').boundingBox())!
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
  await page.mouse.down()
  await page.mouse.move(rect.x + rect.width / 2 - 30, rect.y + rect.height / 2, { steps: 4 })
  await page.mouse.move(20, 20, { steps: 8 }) // шапка приложения
  await page.mouse.up()
  await expect(item).toHaveAttribute('transform', before!)
  await expect(page.getByTestId('message')).toHaveText('Перенос отменён')
})
