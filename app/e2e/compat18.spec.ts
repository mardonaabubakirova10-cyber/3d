// 18.5: нет WebGL — понятное сообщение, редактор плана работает; разные размеры окна без горизонтальной прокрутки (AC-14).
import { expect, test, type Page } from '@playwright/test'

const openInterior = async (page: Page) => {
  await page.goto('/')
  await page.getByRole('radio', { name: '2 комнаты' }).click()
  await page.getByLabel('Примерная площадь, м²').fill('50')
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.getByTestId('layout-2A').getByRole('button', { name: 'Выбрать эту схему' }).click()
  await page.getByRole('button', { name: 'Далее: интерьер' }).click()
}

test('без WebGL: сообщение вместо 3D, предметы добавляются на план', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
      if (/webgl/i.test(type)) return null
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest) as never
    } as typeof orig
  })
  await openInterior(page)
  await expect(page.getByTestId('no-webgl')).toContainText('WebGL')
  await expect(page.getByTestId('scene3d')).toHaveCount(0)
  await page.getByRole('button', { name: 'Добавить: Компактный диван', exact: true }).click()
  await expect(page.locator('[data-testid^="plan-item"]').first()).toBeVisible()
  expect(errors).toEqual([])
})

for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 720], [1024, 768]] as const) {
  test(`окно ${w}×${h}: интерьер без горизонтальной прокрутки страницы, 3D виден`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    await openInterior(page)
    await expect(page.getByTestId('scene3d')).toBeVisible()
    const box = await page.getByTestId('scene3d').boundingBox()
    expect(box!.width).toBeGreaterThan(300)
    expect(box!.height).toBeGreaterThan(250)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
  })
}
