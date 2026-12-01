import { describe, expect, it } from 'vitest'
import { makeTwoRoomApartment } from './fixtures'
import { MAX_LIGHTS } from './lights'
import { techItem } from './techCatalog'
import type { Apartment, FurnitureInstance, Point } from './types'
import { BODY_RADIUS_CM, isBlocked, moveWalker, roomAt, walkDelta, walkLights, walkObstacles, walkStart } from './walk'

// Фикстура: комната A x 15–395, коридор B x 405–585, дверь в общей стене z 100–180.
const base = () => makeTwoRoomApartment()
const inst = (id: string, catalogItemId: string, xCm: number, zCm: number, extra: Partial<FurnitureInstance> = {}): FurnitureInstance => ({
  id, catalogItemId, assetVersion: 1, roomId: 'room-a', xCm, zCm, angleDeg: 0, elevationCm: 0, variantId: null, lightOn: false, ...extra,
})
const go = (apt: Apartment, from: Point, dx: number, dz: number) => moveWalker(from, dx, dz, walkObstacles(apt, techItem))

describe('24.3 столкновения в прогулке', () => {
  it('стена останавливает, сквозь неё не проскочить даже большим шагом', () => {
    const end = go(base(), { xCm: 200, zCm: 150 }, -1000, 0)
    expect(end.xCm).toBeGreaterThanOrEqual(15 + BODY_RADIUS_CM - 0.01)
    expect(end.xCm).toBeLessThan(15 + BODY_RADIUS_CM + 6)
  })
  it('через межкомнатную дверь проходят в соседнюю комнату и обратно', () => {
    const apt = base()
    const there = go(apt, { xCm: 200, zCm: 140 }, 300, 0)
    expect(roomAt(apt, there)).toBe('room-b')
    expect(roomAt(apt, go(apt, there, -300, 0))).toBe('room-a')
  })
  it('мимо проёма — перегородка', () => {
    const apt = base()
    expect(roomAt(apt, go(apt, { xCm: 200, zCm: 250 }, 300, 0))).toBe('room-a')
  })
  it('вдоль стены скользят', () => {
    const end = go(base(), { xCm: 40, zCm: 150 }, -100, 60)
    expect(end.zCm).toBeCloseTo(210, 0)
  })
  it('мебель не проходится, ковёр и люстра не мешают', () => {
    const apt = base()
    apt.furniture.push(inst('s', 'sofa_03', 200, 150, { angleDeg: 90 }))
    expect(go(apt, { xCm: 60, zCm: 150 }, 250, 0).xCm).toBeLessThan(200)
    const free = base()
    free.furniture.push(inst('r', 'rug', 200, 150), inst('c', 'chandelier_round', 200, 150, { elevationCm: 235 }))
    expect(go(free, { xCm: 60, zCm: 150 }, 250, 0).xCm).toBeCloseTo(310, 0)
  })
  it('вперёд — по направлению взгляда, по диагонали не быстрее', () => {
    expect(walkDelta(0, 1, 0, 10).dzCm).toBeCloseTo(-10)
    expect(walkDelta(-Math.PI / 2, 1, 0, 10).dxCm).toBeCloseTo(10)
    expect(walkDelta(0, 0, 1, 10).dxCm).toBeCloseTo(10)
    const d = walkDelta(0.7, 1, 1, 10)
    expect(Math.hypot(d.dxCm, d.dzCm)).toBeCloseTo(10)
  })
  it('старт — свободное место у двери, лицом в комнату', () => {
    const apt = base()
    apt.furniture.push(inst('s', 'sofa_03', 200, 150))
    const obstacles = walkObstacles(apt, techItem)
    const start = walkStart(apt, 'room-a', obstacles)!
    expect(isBlocked(start.at, obstacles)).toBe(false)
    expect(roomAt(apt, start.at)).toBe('room-a')
    expect(walkDelta(start.yaw, 1, 0, 10).dxCm).toBeCloseTo(-10) // дверь на восточной стене, взгляд на запад
    expect(walkStart(base(), 'room-a', walkObstacles(base(), techItem))!.at).toEqual({ xCm: 355, zCm: 140 })
  })
  it('источники света: не больше предела, свои раньше соседних (24.4)', () => {
    const apt = base()
    for (let i = 0; i < 8; i++) apt.furniture.push(inst(`l${i}`, 'floor_lamp', 100 + i * 20, 60, { lightOn: true }))
    expect(walkLights(apt, { xCm: 200, zCm: 150 }, techItem)).toHaveLength(MAX_LIGHTS)
    expect(walkLights(apt, { xCm: 500, zCm: 150 }, techItem)[0].id).toBe('room-b-pendant')
  })
})
