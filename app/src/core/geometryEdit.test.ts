import { describe, expect, it } from 'vitest'
import { proposeChange } from './change'
import { makeTwoRoomApartment } from './fixtures'
import { areaSummary, byId, roomNetRect, rectDepthCm, rectWidthCm } from './geometry'
import { describeIssue, moveWallLine, setCeilingHeight, summarizeChange, wallChain, wallInfo } from './geometryEdit'
import { buildLayout } from './layouts'
import { createProjectStore } from '../state/projectStore'
import { techItem } from './techCatalog'
import type { Apartment, FurnitureInstance } from './types'

const net = (apt: Apartment, roomId: string) => {
  const r = roomNetRect(apt, byId(apt.rooms, roomId)!)!
  return { w: rectWidthCm(r), d: rectDepthCm(r) }
}

const cube = (id: string, roomId: string, xCm: number, zCm: number): FurnitureInstance => ({
  id, catalogItemId: 'tech-cube', assetVersion: 1, roomId, xCm, zCm, elevationCm: 0, angleDeg: 0, variantId: null, lightOn: false,
})

const apply = (apt: Apartment, wallId: string, delta: number) => proposeChange(apt, moveWallLine(wallId, delta), techItem)

describe('сдвиг линии стены (8.2, D-03)', () => {
  it('общая стена: одна сторона растёт, другая убывает, сумма чистых площадей та же; проём сдвигается вместе со стеной', () => {
    const apt = makeTwoRoomApartment()
    const before = { a: net(apt, 'room-a'), b: net(apt, 'room-b'), total: areaSummary(apt).netTotalM2 }
    const p = apply(apt, 'w-shared', 30)
    expect(p.issues).toEqual([])
    expect(p.ok).toBe(true)
    expect(net(p.candidate, 'room-a')).toEqual({ w: before.a.w + 30, d: before.a.d })
    expect(net(p.candidate, 'room-b')).toEqual({ w: before.b.w - 30, d: before.b.d })
    expect(areaSummary(p.candidate).netTotalM2).toBeCloseTo(before.total, 6)
    // исходная квартира не изменилась
    expect(net(apt, 'room-a').w).toBe(before.a.w)
  })

  it('внешняя стена: чистая площадь комнаты и общая площадь растут, мебель не меняется (8.3)', () => {
    const apt = makeTwoRoomApartment()
    apt.furniture.push(cube('f1', 'room-a', 100, 150))
    const p = apply(apt, 'w-b-right', 50)
    expect(p.ok).toBe(true)
    expect(net(p.candidate, 'room-b').w).toBe(net(apt, 'room-b').w + 50)
    expect(net(p.candidate, 'room-a')).toEqual(net(apt, 'room-a'))
    expect(areaSummary(p.candidate).netTotalM2).toBeGreaterThan(areaSummary(apt).netTotalM2)
    expect(areaSummary(p.candidate).grossM2).toBeGreaterThan(areaSummary(apt).grossM2)
    expect(p.candidate.furniture).toEqual(apt.furniture)
    const s = summarizeChange(apt, p.candidate)
    expect(s.rooms.map((r) => r.roomId)).toEqual(['room-b'])
    expect(s.netAfterM2 - s.netBeforeM2).toBeCloseTo((50 * net(apt, 'room-b').d) / 10000, 6)
  })

  it('длинная стена сдвигается целиком: затронуты все комнаты вдоль неё, остальные нет', () => {
    const apt = buildLayout('3A')
    const hallWall = apt.walls.find((w) => {
      const info = wallInfo(apt, w.id)
      const a = byId(apt.vertices, w.startVertexId)!
      return info && !info.horizontal && a.xCm === 600 && a.zCm === 0
    })!
    expect(wallChain(apt, hallWall.id).length).toBe(2)
    const p = apply(apt, hallWall.id, 30)
    expect(p.issues).toEqual([])
    const changed = summarizeChange(apt, p.candidate).rooms.map((r) => r.roomId).sort()
    expect(changed).toEqual(['bath', 'hall', 'kl'])
    expect(net(p.candidate, 'kl').w).toBe(net(apt, 'kl').w - 30)
    expect(net(p.candidate, 'bath').w).toBe(net(apt, 'bath').w - 30)
    expect(net(p.candidate, 'hall').w).toBe(net(apt, 'hall').w + 30)
    expect(net(p.candidate, 'bed1')).toEqual(net(apt, 'bed1'))
  })

  it('проём на поперечной стене остаётся на прежнем месте плана', () => {
    const apt = buildLayout('1A')
    const left = apt.walls.find((w) => {
      const a = byId(apt.vertices, w.startVertexId)!
      const b = byId(apt.vertices, w.endVertexId)!
      return a.xCm === 0 && b.xCm === 0 && Math.min(a.zCm, b.zCm) === 0
    })!
    const centerX = (a: Apartment, id: string) => {
      const o = byId(a.openings, id)!
      const w = byId(a.walls, o.wallId)!
      return byId(a.vertices, w.startVertexId)!.xCm + o.offsetCm + o.widthCm / 2
    }
    const p = apply(apt, left.id, 20)
    expect(p.issues).toEqual([])
    for (const id of ['window-1', 'window-2', 'door-1']) {
      expect(centerX(p.candidate, id)).toBe(centerX(apt, id))
    }
  })

  it('слишком короткая стена для проёма: сдвиг отклоняется с причиной', () => {
    const apt = buildLayout('1A')
    const left = apt.walls.find((w) => {
      const a = byId(apt.vertices, w.startVertexId)!
      const b = byId(apt.vertices, w.endVertexId)!
      return a.xCm === 0 && b.xCm === 0 && Math.min(a.zCm, b.zCm) === 0
    })!
    const p = apply(apt, left.id, 120)
    expect(p.ok).toBe(false)
    expect(p.issues.some((i) => i.code === 'opening-bounds' || i.code === 'opening-corner')).toBe(true)
  })

  it('нельзя провести стену через противоположную', () => {
    const apt = makeTwoRoomApartment()
    const p = apply(apt, 'w-a-left', 900)
    expect(p.ok).toBe(false)
    expect(p.issues[0].message).toMatch(/противоположную/)
  })

  it('диагональная или битая стена не ломает расчёт', () => {
    const apt = makeTwoRoomApartment()
    expect(apply(apt, 'нет-такой', 10).ok).toBe(false)
  })
})

describe('конфликт в скрытой комнате и откат (8.5, AC-03, AC-09)', () => {
  const withCube = () => {
    const apt = buildLayout('3A')
    // спальня 2: чистая верхняя граница z = 425; куб у самой стены
    apt.furniture.push(cube('wardrobe', 'bed2', 200, 480))
    return apt
  }
  const partition = (apt: Apartment) =>
    apt.walls.find((w) => {
      const a = byId(apt.vertices, w.startVertexId)!
      const b = byId(apt.vertices, w.endVertexId)!
      return a.zCm === 420 && b.zCm === 420 && Math.max(a.xCm, b.xCm) === 420
    })!

  it('исходная расстановка допустима', () => {
    expect(proposeChange(withCube(), () => {}, techItem).ok).toBe(true)
  })

  it('сдвиг стены в сторону комнаты с предметом отклоняется, причина называет комнату', () => {
    const apt = withCube()
    const p = apply(apt, partition(apt).id, 30)
    expect(p.ok).toBe(false)
    const text = describeIssue(p.candidate, p.issues[0])
    expect(text).toContain('Спальня 2')
    expect(text).toContain('выходит за стену')
  })

  it('сдвиг в другую сторону допустим', () => {
    const apt = withCube()
    expect(apply(apt, partition(apt).id, -30).ok).toBe(true)
  })

  it('при отказе действующая квартира и история не меняются', () => {
    const store = createProjectStore(withCube(), techItem)
    const before = structuredClone(store.getState().history)
    const res = store.getState().tryApply(moveWallLine(partition(store.getState().history.present).id, 30))
    expect(res.ok).toBe(false)
    expect(res.issues.length).toBeGreaterThan(0)
    expect(store.getState().history).toEqual(before)
    // успешное применение — один шаг истории, отмена возвращает всё
    const ok = store.getState().tryApply(moveWallLine(partition(store.getState().history.present).id, -30))
    expect(ok.ok).toBe(true)
    expect(store.getState().history.past).toHaveLength(1)
    store.getState().undo()
    expect(store.getState().history.present).toEqual(before.present)
  })
})

describe('высота потолка (8.6)', () => {
  it('меняется для всей квартиры и применяется как одно изменение', () => {
    const store = createProjectStore(buildLayout('1A'), techItem)
    expect(store.getState().tryApply(setCeilingHeight(300, techItem)).ok).toBe(true)
    expect(store.getState().history.present.ceilingHeightCm).toBe(300)
    expect(store.getState().history.past).toHaveLength(1)
  })

  it('конфликт с проёмом блокирует: окно 90 + 140 = 230 см', () => {
    const apt = buildLayout('1A')
    const p = proposeChange(apt, setCeilingHeight(225, techItem), techItem)
    expect(p.ok).toBe(false)
    expect(p.issues.some((i) => i.code === 'opening-height')).toBe(true)
    expect(proposeChange(apt, setCeilingHeight(230, techItem), techItem).ok).toBe(true)
  })

  it('пределы 220–400 см и нечисловой ввод отклоняются', () => {
    const apt = buildLayout('1A')
    expect(proposeChange(apt, setCeilingHeight(200, techItem), techItem).ok).toBe(false)
    expect(proposeChange(apt, setCeilingHeight(450, techItem), techItem).ok).toBe(false)
    expect(proposeChange(apt, setCeilingHeight(NaN, techItem), techItem).ok).toBe(false)
  })
})
