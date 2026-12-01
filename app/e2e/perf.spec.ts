import { test } from '@playwright/test'

// 18.3: замер с видимым окном и видеокартой компьютера. Запуск: PERF=1 npx playwright test perf.spec.ts --headed
test('замер: гостиная с полной расстановкой', async ({ page }) => {
  test.skip(!process.env.PERF, 'замер запускается отдельно')
  test.setTimeout(300_000)
  await page.goto('/')
  await page.getByRole('radio', { name: '2 комнаты' }).click()
  await page.getByLabel('Примерная площадь, м²').fill('50')
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.getByTestId('layout-2A').getByRole('button', { name: 'Выбрать эту схему' }).click()
  const started = Date.now()
  await page.getByRole('button', { name: 'Далее: интерьер' }).click()
  await page.getByTestId('scene3d').waitFor()
  const readyMs = Date.now() - started
  await page.getByTestId('floor-open').click()
  await page.getByRole('button', { name: 'Ламинат: Орех' }).click() // с покрытием пола (23.5)
  await page.getByRole('button', { name: /^Все \(/ }).click()
  const names = ['Большой диван', 'Кресло', 'Кресло-лаунж', 'Журнальный столик', 'Приставной столик', 'Настольная лампа', 'Тумба',
    'Книжный шкаф', 'Телевизор', 'Растение в горшке', 'Ковёр', 'Стол круглый', 'Стул', 'Стул деревянный', 'Пуф', 'Торшер', 'Настенное бра']
  for (const n of names) await page.getByRole('button', { name: 'Добавить: ' + n, exact: true }).click()
  await page.waitForTimeout(3000)
  const count = await page.locator('[data-testid^="plan-item-"]').count()
  const box = (await page.getByTestId('scene3d').boundingBox())!
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __run: boolean }
    w.__frames = []
    w.__run = true
    let last = performance.now()
    const tick = (t: number) => { w.__frames.push(t - last); last = t; if (w.__run) requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
  })
  const cy = box.y + box.height - 30
  await page.mouse.move(box.x + box.width / 2, cy)
  await page.mouse.down()
  for (let i = 0; i < 60; i++) {
    await page.mouse.move(box.x + box.width / 2 + Math.sin(i / 6) * 200, cy, { steps: 2 })
    await page.waitForTimeout(60)
  }
  await page.mouse.up()
  const result = await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __run: boolean }
    w.__run = false
    const f = w.__frames.slice(5).sort((a, b) => a - b)
    const gl = document.createElement('canvas').getContext('webgl2')!
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      fps: Math.round(10000 / (f.reduce((s, v) => s + v, 0) / f.length)) / 10,
      p95Ms: Math.round(f[Math.floor(f.length * 0.95)] * 10) / 10,
      gpu: ext ? (gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as string) : 'n/a',
    }
  })
  console.log('PERF', JSON.stringify({ items: count, readyMs, ...result }))

  // прогулка по той же квартире (24.4): поворот на месте и ходьба
  await page.getByTestId('walk-open').click()
  await page.waitForTimeout(3000)
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __run: boolean }
    w.__frames = []
    w.__run = true
    let last = performance.now()
    const tick = (t: number) => { w.__frames.push(t - last); last = t; if (w.__run) requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
  })
  const view = (await page.getByTestId('walk-view').boundingBox())!
  await page.mouse.move(view.x + view.width / 2, view.y + view.height / 2)
  await page.mouse.down()
  await page.keyboard.down('KeyS')
  for (let i = 0; i < 60; i++) {
    await page.mouse.move(view.x + view.width / 2 + Math.sin(i / 8) * 400, view.y + view.height / 2, { steps: 2 })
    await page.waitForTimeout(60)
  }
  await page.keyboard.up('KeyS')
  await page.mouse.up()
  const walking = await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __run: boolean }
    w.__run = false
    const f = w.__frames.slice(5).sort((a, b) => a - b)
    return { fps: Math.round(10000 / (f.reduce((s, v) => s + v, 0) / f.length)) / 10, p95Ms: Math.round(f[Math.floor(f.length * 0.95)] * 10) / 10 }
  })
  console.log('PERF-WALK', JSON.stringify(walking))
})
