import { expect, test, type Page } from '@playwright/test'

const openSetup = async (page: Page) => {
  await page.goto('/')
  await page.getByRole('radio', { name: '2 комнаты' }).click()
  await page.getByLabel('Примерная площадь, м²').fill('50')
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.getByTestId('layout-2A').getByRole('button', { name: 'Выбрать эту схему' }).click()
  await expect(page.getByTestId('screen-setup')).toBeVisible()
}

const selectOpening = (page: Page, id: string) => page.getByTestId(`opening-hit-${id}`).click({ force: true })
const lineX = async (page: Page, id: string) => (await page.getByTestId(`plan-opening-${id}`).boundingBox())!.x

// схема 2А: door-1 входная, door-2 прихожая–кухня-гостиная (общая), door-3 прихожая–спальня, door-4 прихожая–санузел;
// window-1 и window-2 в кухне-гостиной, window-3 в спальне

test('выбор проёма подсвечивает его и показывает зону створки двери (9.1)', async ({ page }) => {
  await openSetup(page)
  await selectOpening(page, 'door-2')
  await expect(page.getByTestId('opening-panel')).toContainText('Дверь (общая)')
  await expect(page.getByTestId('opening-desc')).toContainText('один проём')
  await expect(page.getByTestId('opening-selected-door-2')).toHaveCount(1)
  await expect(page.getByTestId('door-zone-door-2')).toHaveCount(1)
  await expect(page.getByTestId('opening-to-end')).toContainText('см')
})

test('перенос общей двери числом меняет один проём, на плане он сдвигается (9.1, 9.2, AC-04)', async ({ page }) => {
  await openSetup(page)
  await selectOpening(page, 'door-2')
  const x0 = await lineX(page, 'door-2')
  const from = Number(await page.getByTestId('opening-from').inputValue())
  await page.getByTestId('opening-from').fill(String(from + 40))
  await expect(page.getByTestId('preview-chip')).toBeVisible()
  await page.getByTestId('opening-from').press('Enter')
  await expect(page.getByTestId('setup-notice')).toContainText('общая дверь изменилась в обеих комнатах')
  expect(await lineX(page, 'door-2')).toBeGreaterThan(x0 + 5)
  await expect(page.locator('[data-testid^="plan-opening-door-"]')).toHaveCount(4)
})

test('проём не заходит в угол и не пересекает другой проём (9.3, AC-10)', async ({ page }) => {
  await openSetup(page)
  await selectOpening(page, 'door-2')
  await page.getByTestId('opening-from').fill('-5')
  await expect(page.getByTestId('opening-error')).toContainText('Дверь')
  await expect(page.getByTestId('apply-opening')).toBeDisabled()
  await page.getByRole('button', { name: 'Сбросить' }).click()

  await selectOpening(page, 'window-2')
  await page.getByTestId('opening-from').fill('150') // заходит на первое окно
  await expect(page.getByTestId('opening-error')).toContainText('пересекаются')
  await expect(page.getByTestId('apply-opening')).toBeDisabled()
})

test('ширина и высота ограничены пределами, ошибка называет предел (9.3)', async ({ page }) => {
  await openSetup(page)
  await selectOpening(page, 'door-2')
  await page.getByTestId('opening-width').fill('300')
  await expect(page.getByTestId('opening-field-error')).toContainText('от 60 до 200')
  await page.getByTestId('opening-width').fill('90')
  await page.getByTestId('opening-height').fill('abc')
  await expect(page.getByTestId('opening-field-error')).toContainText('нужно число')
  await page.getByTestId('opening-height').fill('220')
  await page.getByTestId('opening-height').press('Enter')
  await expect(page.getByTestId('setup-notice')).toContainText('Проём обновлён')
  await expect(page.getByTestId('opening-width')).toHaveValue('90')
})

test('окно выше потолка блокируется (9.3)', async ({ page }) => {
  await openSetup(page)
  await selectOpening(page, 'window-1')
  await page.getByTestId('opening-height').fill('200') // подоконник 90 + 200 > 270
  await expect(page.getByTestId('opening-error')).toContainText('выше потолка')
})

test('панель окна не предлагает направление открывания и перенос на другую стену (9.4)', async ({ page }) => {
  await openSetup(page)
  await selectOpening(page, 'window-1')
  await expect(page.getByTestId('swing-controls')).toHaveCount(0)
  await expect(page.getByTestId('opening-desc')).toContainText('Перенос на другую стену не поддерживается')
})

test('переключение открывания обновляет зону створки на плане (9.5)', async ({ page }) => {
  await openSetup(page)
  await selectOpening(page, 'door-2')
  const zone = page.getByTestId('door-zone-door-2')
  const before = await zone.getAttribute('points')
  const wasLeft = (await page.getByTestId('swing-left').getAttribute('aria-checked')) === 'true'
  await page.getByTestId(wasLeft ? 'swing-right' : 'swing-left').click()
  await expect(page.getByTestId('setup-notice')).toContainText('Створка переключена')
  expect(await zone.getAttribute('points')).not.toBe(before)
  const hingeBefore = await zone.getAttribute('points')
  await page.getByTestId('hinge-end').click()
  expect(await zone.getAttribute('points')).not.toBe(hingeBefore)
})

test('перетаскивание проёма вдоль стены применяется при отпускании', async ({ page }) => {
  await openSetup(page)
  const hit = page.getByTestId('opening-hit-window-1')
  const box = (await hit.boundingBox())!
  const x0 = await lineX(page, 'window-1')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 15, y, { steps: 4 })
  await page.mouse.move(x + 30, y, { steps: 4 })
  await expect(page.getByTestId('preview-chip')).toBeVisible()
  await page.mouse.up()
  await expect(page.getByTestId('setup-notice')).toContainText('Проём обновлён')
  expect(await lineX(page, 'window-1')).toBeGreaterThan(x0 + 5)
})
