import { expect, test } from '@playwright/test'

// 16.3, 17.2, 17.4 (D-09): path tracing идёт с прогрессом, прерывается и устаревает при изменении проекта.
test('качественный снимок: выборки растут, изменение проекта делает снимок устаревшим, редактор работает дальше', async ({ page }) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('/?tech')
  await page.getByRole('button', { name: 'Добавить: Диван', exact: true }).click()
  await page.waitForTimeout(1500) // модель загружена
  await page.getByTestId('shot-open').click()
  const status = page.getByTestId('shot-status')
  await expect(status).toHaveText(/Выборки ([1-9]\d*) из 100/, { timeout: 150_000 })
  await page.screenshot({ path: 'test-results/quality-shot.png' })
  console.log('снимок:', await status.textContent())
  // изменение проекта (выключатель комнаты) — снимок больше не актуален
  await page.getByTestId('room-switch').click()
  await expect(status).toHaveAttribute('data-status', 'stale')
  await page.getByTestId('shot-close').click()
  await expect(page.getByTestId('quality-shot')).toHaveCount(0)
  await page.getByRole('button', { name: 'Повернуть +15°' }).click()
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveAttribute('transform', /rotate\(-15 /)
  expect(errors).toEqual([])
})
