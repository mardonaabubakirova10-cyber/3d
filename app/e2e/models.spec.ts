import { expect, test } from '@playwright/test'

test('4.3: реальные модели: габариты в сцене и на плане в см', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Диван/ }).click()
  await page.getByRole('button', { name: 'Добавить: Журнальный столик', exact: true }).click()
  const dims = await page.waitForFunction(() => {
    const m = (window as unknown as { __modelCm?: Record<string, number[]> }).__modelCm
    return m && m['sofa_02'] && m['modern_coffee_table_01'] ? m : null
  })
  const m = (await dims.jsonValue()) as Record<string, number[]>
  // после нормализации ширина/высота/глубина в см совпадают с каталогом (±1 см)
  expect(m['sofa_02'][0]).toBeCloseTo(181, 0)
  expect(m['sofa_02'][1]).toBeCloseTo(71, 0)
  expect(m['sofa_02'][2]).toBeCloseTo(82, 0)
  expect(m['modern_coffee_table_01'][0]).toBeCloseTo(60, 0)
  expect(m['modern_coffee_table_01'][2]).toBeCloseTo(120, 0)
  // план: прямоугольник дивана = 181 см → отношение к чистой ширине комнаты (380 см) в пикселях
  await expect.poll(async () => {
    const floor = await page.getByTestId('plan-floor').boundingBox()
    const sofa = await page.locator('[data-testid^="plan-item-"] rect').first().boundingBox()
    return sofa!.width / floor!.width
  }).toBeCloseTo(181 / 380, 1)
})
