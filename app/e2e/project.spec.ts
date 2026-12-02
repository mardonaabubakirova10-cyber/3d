// Сохранение проекта: автосохранение в браузере, продолжение после перезагрузки, файл проекта.
import { expect, test, type Page } from '@playwright/test'

async function openInterior(page: Page) {
  await page.goto('/')
  await page.getByRole('radio', { name: '2 комнаты' }).click()
  await page.getByLabel('Примерная площадь, м²').fill('50')
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.getByTestId('layout-2A').getByRole('button', { name: 'Выбрать эту схему' }).click()
  await page.getByRole('button', { name: 'Далее: интерьер' }).click()
  await page.getByTestId('scene3d').waitFor()
}

const items = (page: Page) => page.locator('[data-testid^="plan-item-"]')

test('автосохранение: после перезагрузки можно продолжить с той же мебелью', async ({ page }) => {
  await openInterior(page)
  await page.getByRole('button', { name: 'Добавить: Диван', exact: true }).click()
  await expect(items(page)).toHaveCount(1)
  await page.waitForFunction(() => (localStorage.getItem('interior-planner:autosave') ?? '').includes('furniture'))
  await page.waitForTimeout(800) // пауза автосохранения после последнего изменения
  await page.reload()
  await expect(page.getByTestId('restore-banner')).toBeVisible()
  await page.getByTestId('restore-continue').click()
  await page.getByTestId('scene3d').waitFor()
  await expect(items(page)).toHaveCount(1)
})

test('«Начать заново» удаляет сохранение', async ({ page }) => {
  await openInterior(page)
  await page.waitForTimeout(800)
  await page.reload()
  await page.getByTestId('restore-discard').click()
  await expect(page.getByTestId('restore-banner')).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('restore-banner')).toHaveCount(0)
})

test('файл проекта: сохранить, открыть в чистой вкладке; испорченный файл не ломает приложение', async ({ page, browser }) => {
  await openInterior(page)
  await page.getByRole('button', { name: 'Добавить: Диван', exact: true }).click()
  await expect(items(page)).toHaveCount(1)
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('project-save').click()])
  const path = await download.path()

  const fresh = await (await browser.newContext()).newPage()
  await fresh.goto('/')
  await fresh.getByTestId('project-file').setInputFiles(path)
  await fresh.getByTestId('scene3d').waitFor()
  await expect(items(fresh)).toHaveCount(1)

  const other = await (await browser.newContext()).newPage()
  await other.goto('/')
  await other.getByTestId('project-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{oops') })
  await expect(other.getByTestId('project-error')).toContainText('повреждён')
  await expect(other.getByTestId('screen-params')).toBeVisible()
})
