import { describe, expect, it } from 'vitest'
import { proposeChange } from './change'
import { makeTwoRoomApartment } from './fixtures'
import { byId } from './geometry'
import { describeIssue } from './geometryEdit'
import { buildLayout } from './layouts'
import { openingInfo, setDoorSwing, updateOpening } from './openingEdit'
import { passageGraph } from './rules'
import { techItem } from './techCatalog'
import type { Apartment, FurnitureInstance } from './types'

const run = (apt: Apartment, recipe: ReturnType<typeof updateOpening>) => proposeChange(apt, recipe, techItem)
const codes = (p: { issues: { code: string }[] }) => p.issues.map((i) => i.code)

describe('общая дверь: один проём для двух комнат (9.2, AC-04)', () => {
  it('openingInfo видит обе комнаты и чистые расстояния до углов', () => {
    const apt = makeTwoRoomApartment()
    const info = openingInfo(apt, 'door-ab')!
    expect(info.shared).toBe(true)
    expect(info.rooms.map((r) => r.id).sort()).toEqual(['room-a', 'room-b'])
    // стена 300 см, по краям примыкают внешние стены 30 см: чистый участок 15…285
    expect(info.clearStartCm).toBe(15)
    expect(info.fromStartCm).toBe(100 - 15)
    expect(info.toEndCm).toBe(285 - 180)
    expect(info.leftRooms.length + info.rightRooms.length).toBe(2)
  })

  it('перенос меняет один проём; в обеих комнатах это та же дверь, граф проходов цел', () => {
    const apt = makeTwoRoomApartment()
    const p = run(apt, updateOpening('door-ab', { fromStartCm: 40 }))
    expect(p.issues).toEqual([])
    expect(p.candidate.openings).toHaveLength(apt.openings.length)
    expect(byId(p.candidate.openings, 'door-ab')!.offsetCm).toBe(55)
    const edge = passageGraph(p.candidate).edges
    expect(edge).toHaveLength(1)
    expect([edge[0].a, edge[0].b].sort()).toEqual(['room-a', 'room-b'])
    expect(apt.openings[0].offsetCm).toBe(100) // исходная квартира не тронута
  })
})

describe('границы и пересечения проёмов (9.3, AC-10)', () => {
  it('проём не выходит за стену и не заходит в угол', () => {
    const apt = makeTwoRoomApartment()
    expect(codes(run(apt, updateOpening('door-ab', { fromStartCm: -5 })))).toContain('opening-corner')
    expect(run(apt, updateOpening('door-ab', { fromStartCm: 0 })).ok).toBe(true)
    // дальний край в углу
    expect(run(apt, updateOpening('door-ab', { fromStartCm: 191 })).ok).toBe(false)
    expect(run(apt, updateOpening('door-ab', { fromStartCm: 190 })).ok).toBe(true)
  })

  it('окно не пересекает другое окно в той же стене', () => {
    const apt = buildLayout('1A')
    const w1 = byId(apt.openings, 'window-1')!
    const w2 = byId(apt.openings, 'window-2')!
    expect(w1.wallId).toBe(w2.wallId)
    const info = openingInfo(apt, 'window-2')!
    const p = run(apt, updateOpening('window-2', { fromStartCm: info.fromStartCm - (w2.offsetCm - (w1.offsetCm + 100)) }))
    expect(codes(p)).toContain('opening-overlap')
    expect(describeIssue(p.candidate, p.issues[0])).toMatch(/Окно \(«Кухня-гостиная»\)/)
  })

  it('ширина и высота в пределах D-04; окно выше потолка запрещено', () => {
    const apt = buildLayout('1A')
    expect(run(apt, updateOpening('window-1', { widthCm: 100 })).ok).toBe(true)
    expect(codes(run(apt, updateOpening('window-1', { widthCm: 400 })))).toContain('opening-size')
    expect(codes(run(apt, updateOpening('window-1', { heightCm: 200 })))).toContain('opening-height') // 90 + 200 > 270
    expect(run(apt, updateOpening('window-1', { heightCm: 120 })).ok).toBe(true)
    expect(run(apt, updateOpening('door-1', { heightCm: 220 })).ok).toBe(true)
    expect(codes(run(apt, updateOpening('door-1', { heightCm: 280 })))).toContain('opening-size')
  })

  it('увеличение ширины упирается в соседний проём или угол', () => {
    const apt = buildLayout('1A')
    expect(run(apt, updateOpening('window-1', { widthCm: 300 })).ok).toBe(true) // 85…385, второе окно с 405
    const p = run(apt, updateOpening('window-1', { fromStartCm: 100, widthCm: 300 })) // до 415 — заходит на второе окно
    expect(codes(p)).toContain('opening-overlap')
  })

  it('нечисловой ввод отклоняется без падения', () => {
    const apt = buildLayout('1A')
    const p = run(apt, updateOpening('window-1', { widthCm: NaN }))
    expect(p.ok).toBe(false)
    expect(run(apt, updateOpening('нет', { widthCm: 90 })).ok).toBe(false)
  })
})

describe('створка двери (9.5)', () => {
  const cube = (xCm: number, zCm: number): FurnitureInstance => ({
    id: 'cube', catalogItemId: 'tech-cube', assetVersion: 1, roomId: 'bath', xCm, zCm, elevationCm: 0, angleDeg: 0, variantId: null, lightOn: false,
  })

  it('переключает петли и сторону открывания; у окна нельзя', () => {
    const apt = buildLayout('1A')
    const before = byId(apt.openings, 'door-1')!
    const p = run(apt, setDoorSwing('door-1', { swing: before.swing === 'left' ? 'right' : 'left', hinge: 'end' }))
    expect(p.ok).toBe(true)
    const after = byId(p.candidate.openings, 'door-1')!
    expect(after.swing).not.toBe(before.swing)
    expect(after.hinge).toBe('end')
    expect(run(apt, setDoorSwing('window-1', { swing: 'left' })).ok).toBe(false)
  })

  it('предмет в новой зоне открывания блокирует переключение и называет комнату', () => {
    const apt = buildLayout('1A')
    apt.furniture.push(cube(490, 520)) // санузел, у двери из прихожей: сейчас она открывается в прихожую
    expect(proposeChange(apt, () => {}, techItem).ok).toBe(true)
    const door = byId(apt.openings, 'door-3')!
    const flipped = door.swing === 'left' ? 'right' : 'left'
    const p = run(apt, setDoorSwing('door-3', { swing: flipped }))
    expect(p.ok).toBe(false)
    expect(codes(p)).toContain('door-zone')
    expect(describeIssue(p.candidate, p.issues[0])).toContain('Санузел')
  })
})
