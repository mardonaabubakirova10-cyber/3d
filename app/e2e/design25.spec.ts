import { test } from '@playwright/test'

// Снимки экранов для этапа 25: SNAP=1 SHOTS=after npx playwright test design25.spec.ts --project=chrome
test('снимки четырёх экранов', async ({ page }) => {
  test.skip(!process.env.SNAP, 'снимки делаются отдельно')
  const dir = `../docs/stage25/${process.env.SHOTS ?? 'after'}`
  await page.setViewportSize({ width: 1440, height: 860 })
  await page.goto('/')
  await page.screenshot({ path: `${dir}/1-params.png` })
  await page.getByRole('radio', { name: '2 комнаты' }).click()
  await page.getByLabel('Примерная площадь, м²').fill('50')
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.screenshot({ path: `${dir}/2-layouts.png` })
  await page.getByTestId('layout-2A').getByRole('button', { name: 'Выбрать эту схему' }).click()
  await page.screenshot({ path: `${dir}/3-setup.png` })
  await page.getByRole('button', { name: 'Далее: интерьер' }).click()
  for (const name of ['Большой диван', 'Журнальный столик квадратный', 'Растение в горшке']) {
    await page.getByRole('button', { name: 'Добавить: ' + name, exact: true }).click()
  }
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `${dir}/4-interior.png` })
  if ((process.env.SHOTS ?? 'after') === 'after') {
    await page.getByTestId('pick-walls').click()
    await page.screenshot({ path: `${dir}/5-picker.png` })
    await page.getByTestId('pick-floor').click()
    await page.screenshot({ path: `${dir}/6-picker-floor.png` })
  }
})
