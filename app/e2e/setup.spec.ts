import { expect, test, type Page } from '@playwright/test'
import { byId } from '../src/core/geometry'
import { buildLayout } from '../src/core/layouts'

/** Находит стену схемы по координатам оси: вертикальная x = const, начало в z0. */
function wallAt(layout: Parameters<typeof buildLayout>[0], axis: 'x' | 'z', coord: number, from: number): string {
  const apt = buildLayout(layout)
  const w = apt.walls.find((wall) => {
    const a = byId(apt.vertices, wall.startVertexId)!
    const b = byId(apt.vertices, wall.endVertexId)!
    return axis === 'x'
      ? a.xCm === coord && b.xCm === coord && Math.min(a.zCm, b.zCm) === from
      : a.zCm === coord && b.zCm === coord && Math.min(a.xCm, b.xCm) === from
  })
  if (!w) throw new Error('нет такой стены')
  return w.id
}

const openSetup = async (page: Page, rooms: string, area: string, layoutId: string) => {
  await page.goto('/')
  await page.getByRole('radio', { name: rooms }).click()
  await page.getByLabel('Примерная площадь, м²').fill(area)
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.getByTestId(`layout-${layoutId}`).getByRole('button', { name: 'Выбрать эту схему' }).click()
  await expect(page.getByTestId('screen-setup')).toBeVisible()
}

const dims = async (page: Page, roomId: string) => (await page.getByTestId(`plan-dims-${roomId}`).textContent())!.replace(/\s+/g, ' ').trim()

test('настройка показывает всю квартиру с размерами комнат в см и выделяет выбранную стену (8.1)', async ({ page }) => {
  await openSetup(page, '2 комнаты', '50', '2A')
  for (const id of ['kl', 'bed', 'bath', 'hall']) await expect(page.getByTestId(`plan-dims-${id}`)).toContainText('см')
  await expect(page.getByTestId('wall-panel')).toContainText('Ничего не выбрано')
  const shared = wallAt('2A', 'x', 520, 0)
  await page.getByTestId(`wall-hit-${shared}`).click({ force: true })
  await expect(page.getByTestId('wall-desc')).toContainText('Между «Кухня-гостиная» и «Спальня»')
  await expect(page.getByTestId('shift-dir-neg')).toContainText('Влево')
})

test('сдвиг общей стены числом: предпросмотр до применения, сумма площадей та же (8.2, 8.4, AC-03)', async ({ page }) => {
  await openSetup(page, '2 комнаты', '50', '2A')
  const before = { kl: await dims(page, 'kl'), bed: await dims(page, 'bed') }
  await page.getByTestId(`wall-hit-${wallAt('2A', 'x', 520, 0)}`).click({ force: true })
  await page.getByTestId('shift-dir-pos').click() // вправо: к спальне
  await page.getByTestId('shift-amount').fill('30')
  await expect(page.getByTestId('shift-preview')).toContainText('Кухня-гостиная')
  await expect(page.getByTestId('shift-preview')).toContainText('Спальня')
  await expect(page.getByTestId('preview-chip')).toBeVisible()
  // пока не применили, в текущем проекте размеры прежние: площадь сверху не меняется
  const netBefore = await page.getByTestId('area-net').textContent()
  await page.getByTestId('shift-amount').press('Enter')
  await expect(page.getByTestId('setup-notice')).toContainText('сдвинута на 30')
  const after = { kl: await dims(page, 'kl'), bed: await dims(page, 'bed') }
  expect(after.kl).not.toBe(before.kl)
  expect(after.bed).not.toBe(before.bed)
  expect(await page.getByTestId('area-net').textContent()).toBe(netBefore)
  await expect(page.getByTestId('preview-chip')).toHaveCount(0)
})

test('сдвиг внешней стены меняет площадь и показывает это (8.3)', async ({ page }) => {
  await openSetup(page, '2 комнаты', '50', '2A')
  const netBefore = await page.getByTestId('area-net').textContent()
  await page.getByTestId(`wall-hit-${wallAt('2A', 'x', 800, 0)}`).click({ force: true })
  await expect(page.getByTestId('wall-panel')).toContainText('Внешняя стена')
  await page.getByTestId('shift-dir-pos').click() // вправо — наружу
  await expect(page.getByTestId('shift-dir-pos')).toContainText('наружу')
  await page.getByTestId('shift-amount').fill('50')
  await expect(page.getByTestId('preview-areas')).toContainText('→')
  await page.getByTestId('apply-shift').click()
  await expect(page.getByTestId('area-net')).not.toHaveText(netBefore!)
})

test('невалидный сдвиг блокируется с причиной, квартира прежняя (8.5)', async ({ page }) => {
  await openSetup(page, '2 комнаты', '50', '2A')
  const before = { kl: await dims(page, 'kl'), bed: await dims(page, 'bed'), net: await page.getByTestId('area-net').textContent() }
  await page.getByTestId(`wall-hit-${wallAt('2A', 'x', 520, 0)}`).click({ force: true })
  await page.getByTestId('shift-dir-neg').click()
  await page.getByTestId('shift-amount').fill('480') // стена уезжает почти к противоположной
  await expect(page.getByTestId('shift-error')).toContainText('Нельзя применить')
  await expect(page.getByTestId('apply-shift')).toBeDisabled()
  await page.getByTestId('shift-amount').press('Enter')
  await expect(page.getByTestId('setup-notice')).toContainText('осталась прежней')
  await page.getByRole('button', { name: 'Сбросить' }).click()
  expect({ kl: await dims(page, 'kl'), bed: await dims(page, 'bed'), net: await page.getByTestId('area-net').textContent() }).toEqual(before)
})

test('ввод сдвига: ошибка формата понятна', async ({ page }) => {
  await openSetup(page, '2 комнаты', '50', '2A')
  await page.getByTestId(`wall-hit-${wallAt('2A', 'x', 520, 0)}`).click({ force: true })
  await page.getByTestId('shift-amount').fill('abc')
  await expect(page.getByRole('alert').first()).toContainText('нужно число')
  await expect(page.getByTestId('apply-shift')).toBeDisabled()
})

test('перетаскивание стены мышью применяется при отпускании', async ({ page }) => {
  await openSetup(page, '2 комнаты', '50', '2A')
  const before = await dims(page, 'bed')
  const hit = page.getByTestId(`wall-hit-${wallAt('2A', 'x', 520, 0)}`)
  const box = (await hit.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 3
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 20, y, { steps: 5 })
  await page.mouse.move(x + 40, y, { steps: 5 })
  await expect(page.getByTestId('preview-chip')).toBeVisible()
  await page.mouse.up()
  await expect(page.getByTestId('setup-notice')).toContainText('сдвинута')
  expect(await dims(page, 'bed')).not.toBe(before)
})

test('высота потолка: конфликт с окном блокирует, допустимое значение применяется (8.6)', async ({ page }) => {
  await openSetup(page, '2 комнаты', '50', '2A')
  await page.getByTestId('ceiling-input').fill('225')
  await page.getByTestId('apply-ceiling').click()
  await expect(page.getByTestId('setup-notice')).toContainText('выше потолка')
  await page.getByTestId('ceiling-input').fill('300')
  await page.getByTestId('ceiling-input').press('Enter')
  await expect(page.getByTestId('setup-notice')).toContainText('300 см')
  await page.getByTestId('ceiling-input').fill('abc')
  await page.getByTestId('apply-ceiling').click()
  await expect(page.getByTestId('setup-notice')).toContainText('нужно число')
})
