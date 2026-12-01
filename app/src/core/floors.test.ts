import { describe, expect, it } from 'vitest'
import { proposeChange } from './change'
import { makeTwoRoomApartment } from './fixtures'
import { FLOOR_KINDS, PLANK, floorTitle, setFloorCovering } from './floors'
import { byId } from './geometry'
import { moveWallLine } from './geometryEdit'
import { commit, createHistory, redo, undo } from './history'
import { techItem } from './techCatalog'
import { validateAll } from './validateAll'

const base = () => makeTwoRoomApartment()
const floorOf = (apt: ReturnType<typeof base>, id: string) => byId(apt.rooms, id)!.floor
const oak = { kind: 'laminate', colorId: 'oak' } as const

describe('23 покрытия пола (D-16, AC-19)', () => {
  it('три вида по три цвета; доска ламината 19 × 120 см', () => {
    expect(FLOOR_KINDS.map((k) => k.id)).toEqual(['laminate', 'linoleum', 'carpet'])
    for (const k of FLOOR_KINDS) expect(new Set(k.colors.map((c) => c.id)).size).toBe(3)
    expect(PLANK).toEqual({ lengthCm: 120, widthCm: 19 })
    expect(FLOOR_KINDS[0]).toMatchObject({ repeatWidthCm: 120, repeatDepthCm: 76 })
    expect(floorTitle(oak)).toBe('Ламинат, светлый дуб')
    expect(floorTitle(null)).toBe('Без покрытия')
  })
  it('задаётся на одну комнату; отмена и повтор; переживает сдвиг стены', () => {
    const start = base()
    const next = proposeChange(start, setFloorCovering('room-a', oak), techItem)
    expect(next.ok).toBe(true)
    expect(floorOf(next.candidate, 'room-a')).toEqual(oak)
    expect(floorOf(next.candidate, 'room-b')).toBeNull()
    expect(floorOf(start, 'room-a')).toBeNull()
    const history = commit(createHistory(start), next.candidate)
    expect(floorOf(undo(history).present, 'room-a')).toBeNull()
    expect(floorOf(redo(undo(history)).present, 'room-a')).toEqual(oak)
    const moved = proposeChange(next.candidate, moveWallLine('w-shared', 20), techItem)
    expect(moved.ok).toBe(true)
    expect(floorOf(moved.candidate, 'room-a')).toEqual(oak)
  })
  it('чужая комната и неизвестный цвет отклоняются', () => {
    expect(proposeChange(base(), setFloorCovering('room-z', oak), techItem).ok).toBe(false)
    const bad = proposeChange(base(), setFloorCovering('room-a', { kind: 'carpet', colorId: 'oak' }), techItem)
    expect(bad.ok).toBe(false)
    expect(bad.issues[0].code).toBe('floor-covering')
    expect(validateAll(base(), techItem).valid).toBe(true)
  })
})
