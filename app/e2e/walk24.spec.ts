import { expect, test, type Page } from '@playwright/test'

// 24.1, 24.3, 24.5: вход и выход, высота глаз, ходьба через дверь, стены, проект не меняется.
interface Walk { xCm: number; zCm: number; yaw: number; roomId: string | null; lights: number; eyeCm: number }
const walk = (page: Page) => page.evaluate(() => (window as unknown as { __walk?: Walk }).__walk)
const hold = async (page: Page, key: string, ms: number) => {
  await page.keyboard.down(key)
  await page.waitForTimeout(ms)
  await page.keyboard.up(key)
}

test('прогулка: через дверь в соседнюю комнату, стены держат, выход возвращает в ту же комнату', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('/?tech')
  await page.getByTestId('walk-open').click()
  await expect(page.getByTestId('walk-room')).toHaveText('Комната A')
  await expect.poll(() => walk(page).then((w) => w?.eyeCm)).toBeCloseTo(160, 3)
  const start = (await walk(page))!

  // старт спиной к двери: «назад» выводит в коридор
  await page.keyboard.down('KeyS')
  await expect(page.getByTestId('walk-room')).toHaveText('Коридор B', { timeout: 10_000 })
  // дальше внешняя стена: x не больше 585 − радиус
  await page.waitForTimeout(2500)
  await page.keyboard.up('KeyS')
  const far = (await walk(page))!
  expect(far.xCm).toBeGreaterThan(Math.max(start.xCm + 150, 500))
  expect(far.xCm).toBeLessThanOrEqual(565.1)

  // стрелки и обзор мышью
  await hold(page, 'ArrowUp', 400)
  expect((await walk(page))!.xCm).toBeLessThan(far.xCm - 20)
  const box = (await page.getByTestId('walk-view').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect.poll(() => walk(page).then((w) => w!.yaw)).toBeLessThan(start.yaw - 0.5)

  // Esc: назад в редактор той же комнаты, проект не менялся
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('walk')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Активная комната' }).getByRole('button', { name: 'Комната A' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Отмена', exact: true })).toBeDisabled()
  expect(errors).toEqual([])
})

// Снимки 24.2: SNAP=1 npx playwright test walk24.spec.ts --project=chrome
test('снимки прогулки из нескольких комнат', async ({ page }) => {
  test.skip(!process.env.SNAP, 'снимки делаются отдельно')
  await page.setViewportSize({ width: 1440, height: 860 })
  await page.goto('/')
  await page.getByRole('radio', { name: '2 комнаты' }).click()
  await page.getByLabel('Примерная площадь, м²').fill('50')
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.getByTestId('layout-2A').getByRole('button', { name: 'Выбрать эту схему' }).click()
  await page.getByRole('button', { name: 'Далее: интерьер' }).click()
  await page.getByTestId('pick-floor').click()
  await page.getByRole('button', { name: 'Ламинат: Светлый дуб' }).click()
  await page.getByTestId('pick-walls').click()
  await page.getByRole('button', { name: 'Краска: Мятная' }).click()
  await page.keyboard.press('Escape')
  for (const name of ['Большой диван', 'Растение в горшке', 'Журнальный столик квадратный']) {
    await page.getByRole('button', { name: 'Добавить: ' + name, exact: true }).click()
  }
  await page.getByTestId('walk-open').click()
  await page.waitForTimeout(2500)
  await page.screenshot({ path: '../docs/stage24/1-start.png' })
  const box = (await page.getByTestId('walk-view').boundingBox())!
  const turn = async (px: number) => {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + px, box.y + box.height / 2, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(800)
  }
  await turn(160)
  await page.screenshot({ path: '../docs/stage24/2-turned.png' })
  await turn(-320)
  await page.screenshot({ path: '../docs/stage24/3-turned.png' })
  await turn(160)
  await hold(page, 'KeyS', 700)
  await page.waitForTimeout(800)
  await page.screenshot({ path: '../docs/stage24/4-next-room.png' })
  console.log('где сейчас:', await page.getByTestId('walk-room').textContent())
})
