// 18.1: крайние случаи ввода и ассетов (AC-13). Ошибка не ломает остальную работу, квартира остаётся прежней.
import { expect, test, type Page } from '@playwright/test'
import { byId } from '../src/core/geometry'
import { buildLayout } from '../src/core/layouts'

function sharedWall(): string {
  const apt = buildLayout('2A')
  const w = apt.walls.find((wall) => {
    const a = byId(apt.vertices, wall.startVertexId)!
    const b = byId(apt.vertices, wall.endVertexId)!
    return a.xCm === 520 && b.xCm === 520 && Math.min(a.zCm, b.zCm) === 0
  })
  if (!w) throw new Error('нет такой стены')
  return w.id
}

const openSetup = async (page: Page) => {
  await page.goto('/')
  await page.getByRole('radio', { name: '2 комнаты' }).click()
  await page.getByLabel('Примерная площадь, м²').fill('50')
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.getByTestId('layout-2A').getByRole('button', { name: 'Выбрать эту схему' }).click()
  await expect(page.getByTestId('screen-setup')).toBeVisible()
}

const BAD = ['-', '--5', '1e3', '1,5,5', '１２３', '0x10', '+5', '.5', '5.', 'abc', '<b>1</b>', '9'.repeat(400)]

test('некорректный сдвиг стены: понятная ошибка, применить нельзя, страница жива', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await openSetup(page)
  const net = await page.getByTestId('area-net').textContent()
  await page.getByTestId(`wall-hit-${sharedWall()}`).click({ force: true })
  await page.getByTestId('shift-dir-pos').click()
  for (const text of BAD) {
    await page.getByTestId('shift-amount').fill(text)
    await expect(page.getByRole('alert').first(), `ввод «${text.slice(0, 12)}»`).toBeVisible()
    await expect(page.getByTestId('apply-shift')).toBeDisabled()
    await page.getByTestId('shift-amount').press('Enter')
  }
  expect(await page.getByTestId('area-net').textContent()).toBe(net)
  expect(errors).toEqual([])
})

test('пустое поле сдвига не применяется; дробное значение с запятой округляется и применяется', async ({ page }) => {
  await openSetup(page)
  await page.getByTestId(`wall-hit-${sharedWall()}`).click({ force: true })
  await page.getByTestId('shift-dir-pos').click()
  await page.getByTestId('shift-amount').fill('')
  await expect(page.getByTestId('apply-shift')).toBeDisabled()
  await page.getByTestId('shift-amount').fill('12,5')
  await expect(page.getByTestId('apply-shift')).toBeEnabled()
  await page.getByTestId('shift-amount').press('Enter')
  await expect(page.getByTestId('setup-notice')).toContainText('сдвинута на 13')
})

test('начальный экран: площадь с мусором и вне диапазона отклоняется, схемы не подбираются', async ({ page }) => {
  await page.goto('/')
  const area = page.getByLabel('Примерная площадь, м²')
  const go = page.getByRole('button', { name: 'Подобрать планировки' })
  for (const text of ['', 'abc', '1e2', '-3', '0', '999999', '45.0.1', '<script>']) {
    await area.fill(text)
    await go.click()
    await expect(page.getByTestId('area-error'), `площадь «${text}»`).toBeVisible()
    await expect(page.getByTestId('screen-layout')).toHaveCount(0)
  }
  await area.fill('45,5')
  await go.click()
  await expect(page.getByTestId('area-error')).toHaveCount(0)
})

test('перенос предмета в 3D не вращает камеру; Escape отменяет перенос; осмотр после этого работает', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  const cam = () => page.evaluate(() => (window as unknown as { __cam: number[] }).__cam)
  await page.waitForTimeout(500)
  const c0 = await cam()
  const box = (await page.getByTestId('scene3d').boundingBox())!
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2
  const item = page.locator('[data-testid^="plan-item-"] rect')
  const p0 = await item.boundingBox()
  // 1) перенос предмета: камера на месте
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 60, cy + 20, { steps: 8 })
  await page.waitForTimeout(200)
  expect(await cam()).toEqual(c0)
  // 2) Escape во время переноса: предмет возвращается, камера на месте
  await page.keyboard.press('Escape'); await page.mouse.up()
  const p1 = await item.boundingBox()
  expect(Math.hypot(p1!.x - p0!.x, p1!.y - p0!.y)).toBeLessThan(1)
  expect(await cam()).toEqual(c0)
  // 3) после отмены осмотр мышью по пустому месту снова вращает камеру
  const ex = box.x + 40, ey = box.y + box.height - 40
  await page.mouse.move(ex, ey); await page.mouse.down(); await page.mouse.move(ex + 150, ey - 10, { steps: 10 }); await page.mouse.up()
  await page.waitForTimeout(200)
  const c1 = await cam()
  expect(Math.hypot(c1[0] - c0[0], c1[2] - c0[2])).toBeGreaterThan(0.2)
})

test('горячие клавиши не срабатывают при вводе в поле (AC-16)', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  const items = () => page.locator('[data-testid^="plan-item-"]').count()
  expect(await items()).toBe(1)
  // в интерьере своих полей ввода нет; добавляем поле на страницу и фокусируем его (обработчик слушает window)
  await page.evaluate(() => {
    const i = document.createElement('input')
    i.id = 'probe-input'
    document.body.appendChild(i)
    i.focus()
  })
  await page.keyboard.press('Delete')
  await page.keyboard.press('r')
  await page.keyboard.press('Control+z')
  expect(await items()).toBe(1)
  // вне поля те же клавиши работают: Delete удаляет выбранный предмет
  await page.evaluate(() => (document.getElementById('probe-input') as HTMLInputElement).blur())
  await page.locator('[data-testid^="plan-item-"]').first().click()
  await page.keyboard.press('Delete')
  expect(await items()).toBe(0)
})
