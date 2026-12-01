import { expect, test, type Page } from '@playwright/test'

// 23.3, AC-19: панель «Пол», цвет на плане, покрытие в 3D, отмена, независимость комнат.
const sceneFloor = (page: Page) => page.evaluate(() => (window as unknown as { __scene: { floor: unknown } }).__scene.floor)

test('покрытие пола: своё в каждой комнате, видно на плане и в 3D, отменяется', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('/?tech')
  await page.getByTestId('floor-open').click()
  await expect(page.getByTestId('floor-current')).toHaveText('Без покрытия')
  const planA = page.getByTestId('plan-floor')
  await page.getByRole('button', { name: 'Ламинат: Орех' }).click()
  await expect(page.getByTestId('floor-current')).toHaveText('Ламинат, орех')
  await expect(planA).toHaveAttribute('data-floor', 'laminate:walnut')
  await expect.poll(() => sceneFloor(page)).toEqual({ kind: 'laminate', colorId: 'walnut' })

  // другая комната не затронута и получает своё покрытие
  await page.getByRole('button', { name: 'Коридор B' }).click()
  await expect(planA).toHaveAttribute('data-floor', '')
  await page.getByRole('button', { name: 'Ковролин: Синий' }).click()
  await expect(planA).toHaveAttribute('data-floor', 'carpet:blue')
  await expect(page.getByTestId('plan-floor-room-a')).toHaveAttribute('data-floor', 'laminate:walnut')

  // отмена и повтор
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(planA).toHaveAttribute('data-floor', '')
  await page.getByRole('button', { name: 'Повтор', exact: true }).click()
  await expect(planA).toHaveAttribute('data-floor', 'carpet:blue')

  // выбор стены закрывает панель пола; «Убрать покрытие» возвращает пустой пол
  await page.getByRole('button', { name: 'Комната A' }).click()
  await page.getByTestId('plan-surface-hit-w-shared').click()
  await expect(page.getByTestId('floor-panel')).toHaveCount(0)
  await page.getByTestId('floor-open').click()
  await expect(page.getByTestId('surface-panel')).toHaveCount(0)
  await page.getByRole('button', { name: 'Убрать покрытие' }).click()
  await expect(planA).toHaveAttribute('data-floor', '')
  expect(errors).toEqual([])
})

// Снимки для визуальной проверки 23.2 и 23.4: SNAP=1 npx playwright test floor23.spec.ts --project=chrome
test('снимки: три покрытия и качественный снимок с ковролином', async ({ page }) => {
  test.skip(!process.env.SNAP, 'снимки делаются отдельно')
  test.setTimeout(400_000)
  await page.goto('/?tech')
  await page.getByTestId('floor-open').click()
  const pane = page.locator('.pane').nth(1)
  for (const [name, file] of [['Ламинат: Светлый дуб', 'laminate'], ['Линолеум: Бежевый', 'linoleum'], ['Ковролин: Синий', 'carpet']]) {
    await page.getByRole('button', { name }).click()
    await page.waitForTimeout(800)
    await pane.screenshot({ path: `../docs/stage23/${file}.png` })
  }
  await page.getByRole('button', { name: 'Ламинат: Орех' }).click()
  await page.screenshot({ path: '../docs/stage23/plan-and-panel.png' })
  await page.getByTestId('shot-open').click()
  await expect(page.getByTestId('shot-status')).toHaveText(/Выборки ([4-9]|\d\d) из/, { timeout: 300_000 })
  await pane.screenshot({ path: '../docs/stage23/quality.png' })
  console.log('снимок с ламинатом:', await page.getByTestId('shot-status').textContent())
})
