// 21.1–21.4, 21.6, AC-18: светильники ставятся по правилам, включаются и сохраняют состояние при переходах.
import { expect, test, type Page } from '@playwright/test'

const add = (page: Page, name: string) => page.getByRole('button', { name: 'Добавить: ' + name, exact: true }).click()
const items = (page: Page) => page.locator('[data-testid^="plan-item-"]')
const scene = (page: Page) => page.evaluate(() => (window as unknown as { __scene: { items: { id: string }[] } }).__scene.items.length)

async function openInterior(page: Page) {
  await page.goto('/')
  await page.getByRole('radio', { name: '2 комнаты' }).click()
  await page.getByLabel('Примерная площадь, м²').fill('50')
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.getByTestId('layout-2A').getByRole('button', { name: 'Выбрать эту схему' }).click()
  await page.getByRole('button', { name: 'Далее: интерьер' }).click()
  await page.getByTestId('scene3d').waitFor()
  await page.waitForFunction(() => '__scene' in window) // сцену публикует эффект после первого кадра
}

test('выключатель комнаты: переключается, входит в историю, сохраняется при переходе между комнатами (21.1)', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await openInterior(page)
  const sw = page.getByTestId('room-switch')
  const initial = await sw.getAttribute('aria-pressed')
  await sw.click()
  await expect(sw).toHaveAttribute('aria-pressed', initial === 'true' ? 'false' : 'true')
  const changed = await sw.getAttribute('aria-pressed')
  // другая комната: свой выключатель; возврат сохраняет состояние первой
  const chips = page.getByRole('group', { name: 'Активная комната' }).getByRole('button')
  const first = await chips.nth(0).textContent()
  await chips.nth(1).click()
  await expect(sw).toBeVisible()
  await chips.nth(0).click()
  await expect(sw).toHaveAttribute('aria-pressed', changed!)
  expect(first).toBeTruthy()
  // отмена возвращает прежнее состояние выключателя
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(sw).toHaveAttribute('aria-pressed', initial!)
  expect(errors).toEqual([])
})

test('торшер: ставится на пол, включается кнопкой, выключается, состояние в истории', async ({ page }) => {
  await openInterior(page)
  await add(page, 'Торшер')
  await expect(items(page)).toHaveCount(1)
  const toggle = page.getByTestId('lamp-toggle')
  await expect(toggle).toHaveText('Включить светильник')
  await toggle.click()
  await expect(toggle).toHaveText('Выключить светильник')
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(page.getByTestId('lamp-toggle')).toHaveText('Включить светильник')
})

test('настольная лампа: без стола не ставится, на столик ставится на высоту столешницы', async ({ page }) => {
  await openInterior(page)
  await add(page, 'Настольная лампа')
  await expect(items(page)).toHaveCount(0)
  await expect(page.getByTestId('message')).toContainText('стол или тумбу')
  await add(page, 'Приставной столик')
  await add(page, 'Настольная лампа')
  await expect(items(page)).toHaveCount(2)
  const s = await page.evaluate(() => (window as unknown as { __scene: { items: { catalogItemId: string; elevationCm: number }[] } }).__scene.items)
  const table = s.find((i) => i.catalogItemId === 'side_table_01')!
  const lamp = s.find((i) => i.catalogItemId === 'table_lamp')!
  expect(table.elevationCm).toBe(0)
  expect(lamp.elevationCm).toBe(55) // высота приставного столика, см
})

test('бра ставится на стену лицом в комнату; люстра — на потолок и забирает выключатель', async ({ page }) => {
  await openInterior(page)
  await add(page, 'Настенное бра')
  await expect(items(page)).toHaveCount(1)
  await add(page, 'Люстра круглая современная')
  await expect(items(page)).toHaveCount(2)
  await expect(page.getByTestId('room-switch')).toHaveAttribute('title', /люстр/)
  // выбранная люстра: подсказка вместо кнопки включения
  await expect(page.getByText('Люстру включает выключатель комнаты')).toBeVisible()
  expect(await scene(page)).toBe(2)
})

test('больше шести включённых источников: сообщение о пределе, лишние не горят', async ({ page }) => {
  await openInterior(page)
  await expect(page.getByTestId('light-overflow')).toHaveCount(0)
  // потолочный свет комнаты включён по умолчанию — это первый источник; добавляем и включаем торшеры
  if ((await page.getByTestId('room-switch').getAttribute('aria-pressed')) !== 'true') await page.getByTestId('room-switch').click()
  let placed = 0
  for (let i = 0; i < 8 && placed < 6; i++) {
    await add(page, 'Торшер')
    const t = page.getByTestId('lamp-toggle')
    if (await t.count()) { await t.click(); placed = await items(page).count() }
  }
  expect(placed).toBe(6) // 6 торшеров + потолочный свет = 7 источников
  await expect(page.getByTestId('light-overflow')).toContainText('не больше 6')
  await expect(page.getByTestId('light-overflow')).toContainText('ещё 1 ')
})
