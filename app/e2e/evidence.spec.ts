import { expect, test, type Page } from '@playwright/test'

const openInterior = async (page: Page) => {
  await page.goto('/')
  await page.getByRole('radio', { name: '2 комнаты' }).click()
  await page.getByLabel('Примерная площадь, м²').fill('50')
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.getByTestId('layout-2A').getByRole('button', { name: 'Выбрать эту схему' }).click()
  await page.getByRole('button', { name: 'Далее: интерьер' }).click()
}
const add = (page: Page, name: string) => page.getByRole('button', { name: 'Добавить: ' + name, exact: true }).click()

// 15.3, 15.4, AC-09: изменение квартиры, мешающее предмету в другой комнате, отклоняется с причиной и подсветкой.
test('конфликт с мебелью соседней комнаты: причина, подсветка, квартира прежняя', async ({ page }) => {
  await openInterior(page)
  const chips = page.getByRole('group', { name: 'Активная комната' })
  await chips.getByRole('button', { name: 'Спальня' }).click()
  await page.getByRole('button', { name: /^Все \(/ }).click()
  await add(page, 'Шкаф-купе')
  const item = page.locator('[data-testid^="plan-item-"]')
  await expect(item).toHaveCount(1)
  for (let i = 0; i < 40; i++) await page.keyboard.press('Shift+ArrowLeft') // вплотную к общей стене
  await page.getByTestId('back-to-setup').click()
  const area = await page.getByTestId('area-net').textContent()
  // стена между кухней-гостиной и спальней сдвигается в сторону спальни на 30 см
  const box = (await page.getByTestId('plan-floor').or(page.getByTestId('plan-floor-bed')).first().boundingBox())!
  expect(box.width).toBeGreaterThan(0)
  const walls = page.locator('[data-testid^="wall-hit-"]')
  const count = await walls.count()
  let found = false
  for (let i = 0; i < count && !found; i++) {
    await walls.nth(i).dispatchEvent('pointerdown', { button: 0 })
    await page.mouse.up()
    const desc = (await page.getByTestId('wall-desc').textContent()) ?? ''
    found = desc.includes('Между') && desc.includes('Спальня') && desc.includes('Кухня-гостиная')
  }
  expect(found).toBe(true)
  await page.getByTestId('shift-dir-pos').click()
  await page.getByTestId('shift-amount').fill('30')
  await expect(page.getByTestId('shift-error')).toContainText('Спальня')
  await expect(page.getByTestId('shift-error')).toContainText('Шкаф-купе')
  await expect(item.locator('rect')).toHaveAttribute('stroke', 'var(--danger)')
  await expect(page.getByTestId('apply-shift')).toBeDisabled()
  expect(await page.getByTestId('area-net').textContent()).toBe(area)
})

// Снимки для визуальной проверки этапов 20–21: SNAP=1 npx playwright test evidence.spec.ts --project=chrome
test('снимки: четыре времени суток, ночные светильники, ночной качественный снимок', async ({ page }) => {
  test.skip(!process.env.SNAP, 'снимки делаются отдельно')
  test.setTimeout(400_000)
  await openInterior(page)
  for (const name of ['Большой диван', 'Журнальный столик квадратный', 'Торшер', 'Настенное бра', 'Люстра круглая современная']) await add(page, name)
  await page.waitForTimeout(2500)
  const pane = page.locator('.pane').nth(1)
  for (const id of ['morning', 'day', 'evening', 'night']) {
    await page.getByTestId('time-' + id).click()
    await page.waitForTimeout(600)
    await pane.screenshot({ path: `../docs/stage20/${id}.png` })
  }
  await page.getByTestId('room-switch').click()
  await page.waitForTimeout(600)
  await pane.screenshot({ path: '../docs/stage20/night-lights-off.png' })
  await page.getByTestId('room-switch').click()
  await page.getByTestId('shot-open').click()
  await expect(page.getByTestId('shot-status')).toHaveText(/Выборки ([4-9]|\d\d) из/, { timeout: 300_000 })
  await pane.screenshot({ path: '../docs/stage20/night-quality.png' })
  console.log('ночной снимок:', await page.getByTestId('shot-status').textContent())
})
