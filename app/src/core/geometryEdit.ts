import type { ChangeRecipe } from './change'
import type { CatalogLookup } from './furnitureRules'
import { EPS_CM, areaSummary, byId, rectDepthCm, rectWidthCm, roomAxisPolygon, roomNetRect } from './geometry'
import { roomsOfWall } from './rules'
import type { Apartment, Room, Wall } from './types'
import type { ValidationIssue } from './validate'

// Редактирование геометрии квартиры (этап 8, SPEC §9): сдвиг линии стены, высота потолка, предпросмотр.
// Все функции-рецепты работают на копии квартиры (change.ts) и ничего не применяют сами.


/** Ось, вдоль которой лежит стена: 'z' — горизонтальная (z постоянна), 'x' — вертикальная. */
function wallOrientation(apt: Apartment, wall: Wall): { horizontal: boolean } {
  const a = byId(apt.vertices, wall.startVertexId)
  const b = byId(apt.vertices, wall.endVertexId)
  if (!a || !b) throw new Error('Стена ссылается на несуществующую вершину')
  if (Math.abs(a.zCm - b.zCm) < EPS_CM) return { horizontal: true }
  if (Math.abs(a.xCm - b.xCm) < EPS_CM) return { horizontal: false }
  throw new Error('Стена не идёт вдоль осей: в первой версии стены только горизонтальные и вертикальные')
}

/**
 * Линия стены (D-03): выбранная стена и все стены на той же прямой, связанные с ней через общие вершины.
 * Такая линия сдвигается целиком, чтобы все прилегающие комнаты оставались прямоугольными.
 */
export function wallChain(apt: Apartment, wallId: string): Wall[] {
  const start = byId(apt.walls, wallId)
  if (!start) throw new Error('Стена не найдена')
  const { horizontal } = wallOrientation(apt, start)
  const coord = (wall: Wall) => {
    const v = byId(apt.vertices, wall.startVertexId)!
    return horizontal ? v.zCm : v.xCm
  }
  const line = coord(start)
  const sameLine = (w: Wall) => {
    try {
      return wallOrientation(apt, w).horizontal === horizontal && Math.abs(coord(w) - line) < EPS_CM
    } catch {
      return false
    }
  }
  const chain = new Map<string, Wall>([[start.id, start]])
  let grew = true
  while (grew) {
    grew = false
    const verts = new Set([...chain.values()].flatMap((w) => [w.startVertexId, w.endVertexId]))
    for (const w of apt.walls) {
      if (chain.has(w.id) || !sameLine(w)) continue
      if (verts.has(w.startVertexId) || verts.has(w.endVertexId)) {
        chain.set(w.id, w)
        grew = true
      }
    }
  }
  return [...chain.values()]
}

const signedArea = (apt: Apartment, room: Room): number => {
  const poly = roomAxisPolygon(apt, room)
  if (!poly) return 0
  let sum = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    sum += p.xCm * q.zCm - q.xCm * p.zCm
  }
  return sum / 2
}

/**
 * Рецепт сдвига линии стены на deltaCm по нормали к ней (для горизонтальной — по z вниз, для вертикальной —
 * по x вправо). Противоположные стены комнат остаются на месте; поперечные стены удлиняются или укорачиваются.
 * Проёмы на поперечных стенах остаются на прежнем месте плана.
 */
export function moveWallLine(wallId: string, deltaCm: number): ChangeRecipe {
  return (draft) => {
    if (!Number.isFinite(deltaCm)) throw new Error('Сдвиг должен быть числом')
    const signsBefore = new Map(draft.rooms.map((r) => [r.id, Math.sign(signedArea(draft, r))]))
    const chain = wallChain(draft, wallId)
    const { horizontal } = wallOrientation(draft, byId(draft.walls, wallId)!)
    const moved = new Set(chain.flatMap((w) => [w.startVertexId, w.endVertexId]))
    const inChain = new Set(chain.map((w) => w.id))

    // проёмы на поперечных стенах: если начало стены уезжает, смещение от начала пересчитывается
    for (const o of draft.openings) {
      if (inChain.has(o.wallId)) continue
      const wall = byId(draft.walls, o.wallId)
      if (!wall || !moved.has(wall.startVertexId)) continue
      const a = byId(draft.vertices, wall.startVertexId)!
      const b = byId(draft.vertices, wall.endVertexId)!
      const along = horizontal ? Math.sign(b.zCm - a.zCm) : Math.sign(b.xCm - a.xCm)
      if (along !== 0) o.offsetCm -= along * deltaCm
    }
    for (const v of draft.vertices) {
      if (!moved.has(v.id)) continue
      if (horizontal) v.zCm += deltaCm
      else v.xCm += deltaCm
    }
    for (const r of draft.rooms) {
      const before = signsBefore.get(r.id) ?? 0
      if (before !== 0 && Math.sign(signedArea(draft, r)) !== before) {
        throw new Error(`Стена не может пройти через противоположную стену комнаты «${r.name}»`)
      }
    }
  }
}

/** Рецепт изменения высоты потолка всей квартиры; потолочные предметы переставляются к новому потолку. */
export function setCeilingHeight(heightCm: number, lookup?: CatalogLookup): ChangeRecipe {
  return (draft) => {
    if (!Number.isFinite(heightCm)) throw new Error('Высота потолка должна быть числом')
    draft.ceilingHeightCm = heightCm
    for (const f of draft.furniture) {
      const item = lookup?.(f.catalogItemId)
      if (item?.mount === 'ceiling') f.elevationCm = heightCm - item.heightCm
    }
  }
}

/** Описание выбранной стены для панели: длина, толщина, комнаты по обе стороны линии, число стен в линии. */
export interface WallInfo {
  wallId: string
  horizontal: boolean
  lengthCm: number
  thicknessCm: number
  exterior: boolean
  /** Комнаты на отрицательной (выше / левее) и положительной (ниже / правее) стороне. */
  negativeRooms: Room[]
  positiveRooms: Room[]
  chainSize: number
}

export function wallInfo(apt: Apartment, wallId: string): WallInfo | null {
  const wall = byId(apt.walls, wallId)
  if (!wall) return null
  const a = byId(apt.vertices, wall.startVertexId)
  const b = byId(apt.vertices, wall.endVertexId)
  if (!a || !b) return null
  let horizontal: boolean
  try {
    horizontal = wallOrientation(apt, wall).horizontal
  } catch {
    return null
  }
  const line = horizontal ? a.zCm : a.xCm
  const negative: Room[] = []
  const positive: Room[] = []
  for (const room of roomsOfWall(apt, wallId)) {
    const poly = roomAxisPolygon(apt, room)
    if (!poly) continue
    const mid = poly.reduce((s, p) => s + (horizontal ? p.zCm : p.xCm), 0) / poly.length
    ;(mid < line ? negative : positive).push(room)
  }
  const chain = wallChain(apt, wallId)
  return {
    wallId,
    horizontal,
    lengthCm: Math.hypot(b.xCm - a.xCm, b.zCm - a.zCm),
    thicknessCm: wall.thicknessCm,
    exterior: negative.length + positive.length === 1,
    negativeRooms: negative,
    positiveRooms: positive,
    chainSize: chain.length,
  }
}

export interface RoomSizeChange {
  roomId: string
  name: string
  beforeWidthCm: number
  beforeDepthCm: number
  afterWidthCm: number | null
  afterDepthCm: number | null
}

export interface ChangeSummary {
  /** Только комнаты, чьи чистые размеры изменились. */
  rooms: RoomSizeChange[]
  netBeforeM2: number
  netAfterM2: number
  grossBeforeM2: number
  grossAfterM2: number
}

/** Сравнение квартиры до и после изменения для предпросмотра (8.3, 8.4). */
export function summarizeChange(before: Apartment, after: Apartment): ChangeSummary {
  const rooms: RoomSizeChange[] = []
  for (const room of before.rooms) {
    const b = roomNetRect(before, room)
    const afterRoom = byId(after.rooms, room.id)
    const a = afterRoom ? roomNetRect(after, afterRoom) : null
    if (!b) continue
    const bw = rectWidthCm(b)
    const bd = rectDepthCm(b)
    const aw = a ? rectWidthCm(a) : null
    const ad = a ? rectDepthCm(a) : null
    if (aw === null || ad === null || Math.abs(aw - bw) > EPS_CM || Math.abs(ad - bd) > EPS_CM) {
      rooms.push({ roomId: room.id, name: room.name, beforeWidthCm: bw, beforeDepthCm: bd, afterWidthCm: aw, afterDepthCm: ad })
    }
  }
  const sb = areaSummary(before)
  const sa = areaSummary(after)
  return { rooms, netBeforeM2: sb.netTotalM2, netAfterM2: sa.netTotalM2, grossBeforeM2: sb.grossM2, grossAfterM2: sa.grossM2 }
}

/** Причина отказа с адресом: для предмета называется комната (SPEC §9: не «Неверный размер»). */
export function describeIssue(apt: Apartment, issue: ValidationIssue): string {
  const furniture = issue.objectIds.map((id) => byId(apt.furniture, id)).find(Boolean)
  const room = furniture && byId(apt.rooms, furniture.roomId)
  if (room) return `В комнате «${room.name}»: ${issue.message}`
  const opening = issue.objectIds.map((id) => byId(apt.openings, id)).find(Boolean)
  if (opening) {
    const where = roomsOfWall(apt, opening.wallId).map((r) => `«${r.name}»`).join(' и ')
    return `${opening.type === 'door' ? 'Дверь' : 'Окно'}${where ? ` (${where})` : ''}: ${issue.message}`
  }
  return issue.message
}

