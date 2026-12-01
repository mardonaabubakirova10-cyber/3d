import type { ChangeRecipe } from './change'
import { byId, wallLengthCm } from './geometry'
import { roomsOfWall, wallClearInterval } from './rules'
import type { Apartment, Opening, Room } from './types'

// Редактирование проёмов (этап 9, SPEC §9, D-04): положение вдоль стены, ширина и высота,
// сторона петель и направление открывания створки. Перенос на другую стену и смена типа не поддерживаются.

/** Допустимые значения для панели (те же пределы, что в validate.ts). */
export const OPENING_LIMITS = {
  door: { width: [60, 200], height: [190, 260] },
  window: { width: [40, 300], height: [40, 260] },
} as const

export interface OpeningInfo {
  opening: Opening
  /** Комнаты по обе стороны стены; у общей двери их две и это один проём. */
  rooms: Room[]
  /** Комнаты слева и справа от стены по её направлению (начало → конец). */
  leftRooms: Room[]
  rightRooms: Room[]
  horizontal: boolean
  shared: boolean
  /** Допустимый участок вдоль оси стены: между внутренними поверхностями примыкающих стен. */
  clearStartCm: number
  clearEndCm: number
  /** Чистое расстояние от ближнего к началу угла до проёма и от проёма до дальнего угла. */
  fromStartCm: number
  toEndCm: number
}

export function openingInfo(apt: Apartment, openingId: string): OpeningInfo | null {
  const opening = byId(apt.openings, openingId)
  const wall = opening && byId(apt.walls, opening.wallId)
  const a = wall && byId(apt.vertices, wall.startVertexId)
  const b = wall && byId(apt.vertices, wall.endVertexId)
  if (!opening || !wall || !a || !b) return null
  const horizontal = Math.abs(a.zCm - b.zCm) < 0.01
  const u = { x: (b.xCm - a.xCm) / wallLengthCm(apt, wall), z: (b.zCm - a.zCm) / wallLengthCm(apt, wall) }
  const left = { x: u.z, z: -u.x } // как в doorSwingZone
  const rooms = roomsOfWall(apt, wall.id)
  const leftRooms: Room[] = []
  const rightRooms: Room[] = []
  for (const room of rooms) {
    const ids = room.boundary
    const verts = ids.map((r) => byId(apt.walls, r.wallId)).filter(Boolean).flatMap((w) => [byId(apt.vertices, w!.startVertexId)!, byId(apt.vertices, w!.endVertexId)!])
    const cx = verts.reduce((s, v) => s + v.xCm, 0) / verts.length
    const cz = verts.reduce((s, v) => s + v.zCm, 0) / verts.length
    const side = (cx - a.xCm) * left.x + (cz - a.zCm) * left.z
    ;(side > 0 ? leftRooms : rightRooms).push(room)
  }
  const [lo, hi] = wallClearInterval(apt, wall)
  return {
    opening, rooms, leftRooms, rightRooms, horizontal, shared: rooms.length === 2,
    clearStartCm: lo, clearEndCm: hi,
    fromStartCm: opening.offsetCm - lo,
    toEndCm: hi - (opening.offsetCm + opening.widthCm),
  }
}

export interface OpeningPatch {
  /** Чистое расстояние от угла у начала стены до ближнего края проёма. */
  fromStartCm?: number
  widthCm?: number
  heightCm?: number
}

/**
 * Рецепт изменения проёма. Ближний к началу стены край остаётся там, где задан расстоянием от угла:
 * при изменении ширины растёт дальний край. Общая дверь — один проём в одной стене: оба помещения видят его.
 */
export function updateOpening(openingId: string, patch: OpeningPatch): ChangeRecipe {
  return (draft) => {
    const o = byId(draft.openings, openingId)
    if (!o) throw new Error('Проём не найден')
    const wall = byId(draft.walls, o.wallId)
    if (!wall) throw new Error('Стена проёма не найдена')
    for (const v of Object.values(patch)) if (v !== undefined && !Number.isFinite(v)) throw new Error('Размеры проёма должны быть числами')
    if (patch.fromStartCm !== undefined) {
      const [lo] = wallClearInterval(draft, wall)
      o.offsetCm = lo + patch.fromStartCm
    }
    if (patch.widthCm !== undefined) o.widthCm = patch.widthCm
    if (patch.heightCm !== undefined) o.heightCm = patch.heightCm
  }
}

/** Рецепт переключения створки: сторона петель и направление открывания (только для двери). */
export function setDoorSwing(openingId: string, swing: { hinge?: 'start' | 'end'; swing?: 'left' | 'right' }): ChangeRecipe {
  return (draft) => {
    const o = byId(draft.openings, openingId)
    if (!o) throw new Error('Проём не найден')
    if (o.type !== 'door') throw new Error('Направление открывания есть только у двери')
    if (swing.hinge) o.hinge = swing.hinge
    if (swing.swing) o.swing = swing.swing
  }
}
