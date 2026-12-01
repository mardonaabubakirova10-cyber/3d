// 20.2, AC-17: время суток — ползунок и быстрые кнопки; состояние не входит в проект и историю отмены.
import { expect, test } from '@playwright/test'

test('ползунок и кнопки меняют время и свет; отмена не трогает время', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('/?tech')
  await page.getByTestId('scene3d').waitFor()
  const label = page.getByTestId('time-label')
  await expect(label).toHaveText('12:00')
  // быстрые кнопки
  const expected: Record<string, string> = { morning: '07:30', day: '13:00', evening: '17:30', night: '23:30' }
  for (const [id, text] of Object.entries(expected)) {
    await page.getByTestId('time-' + id).click()
    await expect(label).toHaveText(text)
    await expect(page.getByTestId('time-' + id)).toHaveAttribute('aria-pressed', 'true')
  }
  // ползунок: 0 и 24, шаг 15 минут
  await page.getByTestId('time-slider').fill('0')
  await expect(label).toHaveText('00:00')
  await page.getByTestId('time-slider').fill('24')
  await expect(label).toHaveText('00:00')
  await page.getByTestId('time-slider').fill('6.25')
  await expect(label).toHaveText('06:15')
  // время не попадает в историю: добавили предмет → сменили время → отмена убирает предмет, время прежнее
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(1)
  await page.getByTestId('time-night').click()
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(0)
  await expect(label).toHaveText('23:30')
  await page.getByRole('button', { name: 'Повтор', exact: true }).click()
  await expect(page.locator('[data-testid^="plan-item-"]')).toHaveCount(1)
  await expect(label).toHaveText('23:30')
  expect(errors).toEqual([])
})

test('смена времени не пересоздаёт предметы и не ломает 3D', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  const count = () => page.evaluate(() => (window as unknown as { __scene: { items: unknown[] } }).__scene.items.length)
  expect(await count()).toBe(1)
  for (let h = 0; h <= 24; h += 3) await page.getByTestId('time-slider').fill(String(h))
  expect(await count()).toBe(1)
  await expect(page.getByTestId('scene3d')).toBeVisible()
})
