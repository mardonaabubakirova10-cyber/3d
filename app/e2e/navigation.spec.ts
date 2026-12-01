import { expect, test, type Page } from '@playwright/test'

interface Room3dInfo { roomId: string; hidden: string; doors: { id: string; x: number; y: number }[]; geometries: number }

const info = (page: Page) => page.evaluate(() => (window as unknown as { __room3d?: Room3dInfo }).__room3d)

async function clickDoor(page: Page, id: string) {
  await expect.poll(async () => (await info(page))?.doors.some((d) => d.id === id)).toBe(true)
  await page.waitForTimeout(150) // камера и стены новой комнаты
  const door = (await info(page))!.doors.find((d) => d.id === id)!
  await page.mouse.click(door.x, door.y)
}

const chip = (page: Page, name: string) => page.getByRole('group', { name: 'Активная комната' }).getByRole('button', { name })

test('10.4: нажатие на дверь в 3D ведёт в соседнюю комнату и обратно, мебель на месте', async ({ page }) => {
  await page.goto('/?tech')
  await page.getByRole('button', { name: /Добавить: Куб/ }).click()
  const items = page.locator('[data-testid^="plan-item-"]')
  const placed = await items.getAttribute('transform')
  for (let i = 0; i < 2; i++) {
    await clickDoor(page, 'door-ab')
    await expect(chip(page, 'Коридор B')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.inspector-name')).toBeHidden() // 10.5: выбор сброшен
    await clickDoor(page, 'door-ab')
    await expect(chip(page, 'Комната A')).toHaveAttribute('aria-pressed', 'true')
  }
  await expect(items).toHaveCount(1)
  await expect(items).toHaveAttribute('transform', placed!)
})

test('10.3: камера начинает со стороны двери, ближняя стена скрыта; вращение меняет скрытые стены', async ({ page }) => {
  await page.goto('/?tech')
  await expect.poll(async () => (await info(page))?.hidden).toContain('east')
  const before = (await info(page))!.hidden
  const box = (await page.getByTestId('scene3d').boundingBox())!
  await page.mouse.move(box.x + 30, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 30, box.y + box.height / 2, { steps: 20 })
  await page.mouse.up()
  await expect.poll(async () => (await info(page))?.hidden).not.toBe(before)
  // приближение колесом: порог двери смещается на экране
  const doorX = async () => (await info(page))!.doors[0].x
  await page.waitForTimeout(300)
  const far = await doorX()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -400)
  await expect.poll(async () => Math.abs((await doorX()) - far)).toBeGreaterThan(5)
})

test('10.4: обход всех комнат по внутренним дверям; входная дверь не уводит из квартиры', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('textbox').fill('90')
  await page.getByRole('radio', { name: /3/ }).or(page.getByRole('button', { name: /3 комнаты/ })).click()
  await page.getByRole('button', { name: 'Подобрать планировки' }).click()
  await page.getByRole('button', { name: 'Выбрать эту схему' }).first().click()
  await page.getByRole('button', { name: 'Далее: интерьер' }).click()

  const active = page.getByRole('group', { name: 'Активная комната' }).locator('[aria-pressed="true"]')
  const total = await page.getByRole('group', { name: 'Активная комната' }).getByRole('button').count()
  const visited = new Set<string>()
  let entranceSeen = false
  const walk = async () => {
    await expect.poll(async () => (await info(page))?.doors.length).toBeGreaterThan(0)
    await page.waitForTimeout(150)
    const here = (await info(page))!
    const name = (await active.textContent())!
    visited.add(here.roomId)
    for (const { id } of here.doors) {
      await clickDoor(page, id)
      await page.waitForTimeout(200)
      const now = (await info(page))!
      if (now.roomId === here.roomId) {
        await expect(page.getByTestId('message')).toContainText('входная дверь')
        entranceSeen = true
        continue
      }
      if (!visited.has(now.roomId)) await walk()
      else await clickDoor(page, id)
      await chip(page, name).click()
      await expect.poll(async () => (await info(page))?.roomId).toBe(here.roomId)
    }
  }
  await walk()
  expect(visited.size).toBe(total)
  expect(entranceSeen).toBe(true)
})

test('10.6: повторные переходы не накапливают геометрии', async ({ page }) => {
  await page.goto('/?tech')
  const roundTrip = async () => {
    await chip(page, 'Коридор B').click()
    await expect.poll(async () => (await info(page))?.roomId).toBe('room-b')
    await chip(page, 'Комната A').click()
    await expect.poll(async () => (await info(page))?.roomId).toBe('room-a')
    await page.waitForTimeout(200)
    return (await info(page))!.geometries
  }
  const first = await roundTrip()
  expect(first).toBeGreaterThan(0)
  for (let i = 0; i < 4; i++) await roundTrip()
  expect(await roundTrip()).toBeLessThanOrEqual(first)
})
