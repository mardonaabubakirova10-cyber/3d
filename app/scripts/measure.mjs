// Замеры 4.5: node scripts/measure.mjs  (нужен запущенный npm run dev на :5173)
import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'

const results = []
for (const channel of ['chrome', 'msedge']) {
  const browser = await chromium.launch({ channel, headless: false, args: ['--enable-gpu-rasterization'] })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  const t0 = Date.now()
  await page.goto('http://localhost:5173/')
  await page.getByTestId('scene3d').waitFor()
  const readyMs = Date.now() - t0
  const t1 = Date.now()
  for (const name of ['+ Диван', '+ Журнальный столик', '+ Кресло']) await page.getByRole('button', { name: 'Добавить: ' + name.slice(2) }).click()
  await page.waitForFunction(() => Object.keys(window.__modelCm ?? {}).length === 3)
  const modelsMs = Date.now() - t1
  const info = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return { renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'n/a', ua: navigator.userAgent }
  })
  await page.waitForTimeout(800)
  await page.screenshot({ path: `../docs/stage4/frame-${channel}.png` })
  // кадры: 6 секунд, камера вращается мышью (нагрузка как при осмотре)
  const box = await page.getByTestId('scene3d').boundingBox()
  await page.evaluate(() => {
    window.__frames = []
    let last = performance.now()
    const tick = (t) => { window.__frames.push(t - last); last = t; if (window.__run) requestAnimationFrame(tick) }
    window.__run = true
    requestAnimationFrame(tick)
  })
  const cx = box.x + box.width / 2, cy = box.y + box.height * 0.85
  await page.mouse.move(cx, cy); await page.mouse.down()
  for (let i = 0; i < 60; i++) { await page.mouse.move(cx + Math.sin(i / 6) * 200, cy, { steps: 2 }); await page.waitForTimeout(80) }
  await page.mouse.up()
  const frames = await page.evaluate(() => { window.__run = false; return window.__frames.slice(5) })
  frames.sort((a, b) => a - b)
  const avg = frames.reduce((s, v) => s + v, 0) / frames.length
  const p95 = frames[Math.floor(frames.length * 0.95)]
  const mem = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null)
  await page.screenshot({ path: `../docs/stage4/scene-${channel}.png` })
  results.push({ browser: channel, ...info, readyMs, modelsMs, frames: frames.length, fpsAvg: +(1000 / avg).toFixed(1), frameP95Ms: +p95.toFixed(1), jsHeapMB: mem })
  await browser.close()
}
writeFileSync('../docs/stage4/measurements.json', JSON.stringify(results, null, 2))
console.log(JSON.stringify(results, null, 2))
