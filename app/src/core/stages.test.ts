import { describe, expect, it } from 'vitest'
import { proposeChange } from './change'
import { daylight, formatHour } from './daylight'
import { MATERIALS, setSurfaceMaterial, surfaceLines, surfaceMaterialId, surfaceTitle } from './finishes'
import { makeTwoRoomApartment } from './fixtures'
import { checkPlacement } from './furnitureRules'
import { byId } from './geometry'
import { moveWallLine } from './geometryEdit'
import { MAX_LIGHTS, roomLights } from './lights'
import { rankLayouts } from './layoutSelect'
import { resolvePlacement } from './placeAt'
import { roomShell } from './roomShell'
import { techItem, USER_ITEMS } from './techCatalog'
import type { Apartment, FurnitureInstance, RoomType } from './types'

const base = () => makeTwoRoomApartment() // комната A: чистовая область x 15–395, z 15–285
const item = (id: string) => techItem(id)!
const inst = (id: string, catalogItemId: string, xCm: number, zCm: number, extra: Partial<FurnitureInstance> = {}): FurnitureInstance => ({
  id, catalogItemId, assetVersion: 1, roomId: 'room-a', xCm, zCm, angleDeg: 0, elevationCm: 0, variantId: null, lightOn: false, ...extra,
})
const check = (apt: Apartment, id: string, xCm: number, zCm: number) => {
  const pose = resolvePlacement(apt, item(id), 'room-a', { xCm, zCm }, 0, techItem)
  return { pose, ...checkPlacement(apt, { item: item(id), roomId: 'room-a', ...pose }, techItem) }
}

describe('12 отделка', () => {
  it('меняется только выбранная сторона общей стены (AC-11)', () => {
    const next = proposeChange(base(), setSurfaceMaterial('w-shared', 'room-a', 'paint-mint'), techItem)
    expect(next.ok).toBe(true)
    expect(surfaceMaterialId(next.candidate, 'w-shared', 'room-a')).toBe('paint-mint')
    expect(surfaceMaterialId(next.candidate, 'w-shared', 'room-b')).toBeNull()
    expect(surfaceTitle(next.candidate, 'room-a', 'w-shared')).toBe('Восточная стена (общая с «Коридор B»)')
  })
  it('чужая поверхность отклоняется; отделка переживает сдвиг стены (12.5)', () => {
    expect(proposeChange(base(), setSurfaceMaterial('w-b-top', 'room-a', 'paint-mint'), techItem).ok).toBe(false)
    const painted = proposeChange(base(), setSurfaceMaterial('w-a-top', 'room-a', 'paper-dots'), techItem).candidate
    const moved = proposeChange(painted, moveWallLine('w-shared', 20), techItem)
    expect(moved.ok).toBe(true)
    expect(surfaceMaterialId(moved.candidate, 'w-a-top', 'room-a')).toBe('paper-dots')
  })
  it('раппорт обоев задан в см (12.4); у каждой стены комнаты есть куски оболочки со своим wallId', () => {
    for (const m of MATERIALS.filter((m) => m.kind === 'wallpaper')) expect(m.repeatWidthCm).toBeGreaterThan(0)
    const apt = base()
    const room = byId(apt.rooms, 'room-a')!
    const walls = new Set(roomShell(apt, room)!.sides.flatMap((s) => s.pieces.map((p) => p.wallId)))
    for (const line of surfaceLines(apt, room)) expect(walls).toContain(line.wallId)
  })
})

describe('13 каталог', () => {
  it('для каждого типа помещения не меньше 5 предметов без светильников (D-07)', () => {
    const types: RoomType[] = ['living', 'kitchenLiving', 'kitchen', 'bedroom', 'bathroom', 'toilet', 'bathToilet', 'hall', 'corridor']
    for (const t of types) expect(USER_ITEMS.filter((i) => !i.light && i.roomTypes.includes(t)).length, t).toBeGreaterThanOrEqual(5)
  })
  it('идентификаторы и названия не повторяются; источник и лицензия указаны', () => {
    expect(new Set(USER_ITEMS.map((i) => i.id)).size).toBe(USER_ITEMS.length)
    expect(new Set(USER_ITEMS.map((i) => i.name)).size).toBe(USER_ITEMS.length)
    for (const i of USER_ITEMS) expect(i.license && i.source).toBeTruthy()
  })
})

describe('14 способы установки', () => {
  it('настенный предмет прилипает к ближайшей стене лицом в комнату', () => {
    const r = check(base(), 'wall_sconce', 200, 30)
    expect(r.valid).toBe(true)
    expect(r.pose).toMatchObject({ zCm: 15 + 9, angleDeg: 0, elevationCm: 160 })
  })
  it('потолочный — под потолком', () => {
    const r = check(base(), 'chandelier_round', 200, 150)
    expect(r.valid).toBe(true)
    expect(r.pose.elevationCm).toBe(270 - 35)
  })
  it('настольная лампа: без столика нельзя, на столике — на высоте столешницы', () => {
    expect(check(base(), 'table_lamp', 200, 150).valid).toBe(false)
    const apt = base()
    apt.furniture.push(inst('t', 'side_table_01', 200, 150))
    const r = check(apt, 'table_lamp', 200, 150)
    expect(r.valid).toBe(true)
    expect(r.pose.elevationCm).toBe(55)
  })
  it('стул задвигается под стол, но не в ножку; ковёр лежит под столом (D-05)', () => {
    const apt = base()
    apt.furniture.push(inst('t', 'dining_table', 150, 150))
    expect(check(apt, 'dining_chair_02', 150, 60).valid).toBe(true)
    expect(check(apt, 'dining_chair_02', 42, 85).code).toBe('collision')
    expect(check(apt, 'rug', 150, 150).valid).toBe(true)
  })
})

describe('22.2 подбор схем после увеличения', () => {
  it('для 36, 52 и 72 м² первой предлагается ближайшая по смыслу схема', () => {
    expect(rankLayouts(1, 36)[0].layout.id).toBe('1A')
    expect(rankLayouts(2, 52)[0].layout.id).toBe('2A')
    expect(rankLayouts(3, 72)[0].layout.id).toBe('3B') // меньше самой малой трёхкомнатной: ближайшая по площади
  })
})

describe('20 время суток', () => {
  it('полдень светлее рассвета, ночью луна и звёзды', () => {
    expect(daylight(13).intensity).toBeGreaterThan(daylight(6.5).intensity)
    expect(daylight(13)).toMatchObject({ body: 'sun', night: 0 })
    expect(daylight(23.5)).toMatchObject({ body: 'moon', night: 1 })
    expect(daylight(13).ambient).toBeGreaterThan(daylight(0).ambient * 4)
  })
  it('свет меняется плавно, без скачков за 15 минут', () => {
    for (let h = 0; h < 24; h += 0.25) {
      expect(Math.abs(daylight(h + 0.25).intensity - daylight(h).intensity), `час ${h}`).toBeLessThan(0.8)
      expect(Math.abs(daylight(h + 0.25).ambient - daylight(h).ambient), `час ${h}`).toBeLessThan(0.35)
    }
  })
  it('подписи часа', () => {
    expect([formatHour(0), formatHour(24), formatHour(6.25), formatHour(17.5)]).toEqual(['00:00', '00:00', '06:15', '17:30'])
  })
})

describe('21 свет', () => {
  it('подвесной свет, люстра вместо него, предел 6 источников', () => {
    const apt = base()
    expect(roomLights(apt, 'room-a', techItem).on.map((l) => l.kind)).toEqual(['pendant'])
    apt.furniture.push(inst('c', 'chandelier_round', 200, 150, { elevationCm: 235 }))
    expect(roomLights(apt, 'room-a', techItem).on.map((l) => l.kind)).toEqual(['chandelier'])
    for (let i = 0; i < 7; i++) apt.furniture.push(inst(`l${i}`, 'floor_lamp', 100, 100, { lightOn: true }))
    const lights = roomLights(apt, 'room-a', techItem)
    expect(lights.on).toHaveLength(MAX_LIGHTS)
    expect(lights.overflow).toBe(2)
    byId(apt.rooms, 'room-a')!.ceilingLightOn = false
    expect(roomLights(apt, 'room-a', techItem).on.every((l) => l.kind === 'lamp')).toBe(true)
  })
})
