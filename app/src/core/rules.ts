import { EPS_CM, boundingRect, byId, isAxisAlignedRectangle, roomAxisPolygon, wallLengthCm } from './geometry'
import { polygonSelfIntersects } from './shapes'
import type { Apartment, Opening, Point, Room, Wall } from './types'
import type { ValidationIssue } from './validate'

// Геометрические правила квартиры (этап 5.1–5.3). Не зависят от интерфейса и сцены.

const issue = (code: string, message: string, ...objectIds: string[]): ValidationIssue => ({ code, message, objectIds })

const centroid = (poly: Point[]): Point => ({
  xCm: poly.reduce((s, p) => s + p.xCm, 0) / poly.length,
  zCm: poly.reduce((s, p) => s + p.zCm, 0) / poly.length,
})

export const roomsOfWall = (apt: Apartment, wallId: string): Room[] =>
  apt.rooms.filter((r) => r.boundary.some((b) => b.wallId === wallId))

/** Свободный участок стены вдоль её оси: между внутренними поверхностями примыкающих стен (§9). */
export function wallClearInterval(apt: Apartment, wall: Wall): [number, number] {
  const length = wallLengthCm(apt, wall)
  let startHalf = 0
  let endHalf = 0
  for (const room of apt.rooms) {
    const n = room.boundary.length
    const i = room.boundary.findIndex((b) => b.wallId === wall.id)
    if (i < 0) continue
    const prev = byId(apt.walls, room.boundary[(i + n - 1) % n].wallId)
    const next = byId(apt.walls, room.boundary[(i + 1) % n].wallId)
    const [s, e] = room.boundary[i].reversed ? [next, prev] : [prev, next]
    startHalf = Math.max(startHalf, (s?.thicknessCm ?? 0) / 2)
    endHalf = Math.max(endHalf, (e?.thicknessCm ?? 0) / 2)
  }
  return [startHalf, length - endHalf]
}

export interface PassageGraph {
  /** Рёбра: двери между двумя комнатами. */
  edges: { openingId: string; a: string; b: string }[]
  /** Входные двери: стена принадлежит одной комнате. */
  entrances: { openingId: string; roomId: string }[]
}

export function passageGraph(apt: Apartment): PassageGraph {
  const edges: PassageGraph['edges'] = []
  const entrances: PassageGraph['entrances'] = []
  for (const o of apt.openings) {
    if (o.type !== 'door') continue
    const rooms = roomsOfWall(apt, o.wallId)
    if (rooms.length === 2) edges.push({ openingId: o.id, a: rooms[0].id, b: rooms[1].id })
    else if (rooms.length === 1) entrances.push({ openingId: o.id, roomId: rooms[0].id })
  }
  return { edges, entrances }
}

export function validateGeometryRules(apt: Apartment): ValidationIssue[] {
  const out: ValidationIssue[] = []

  // 5.1 Контуры: самопересечения и наложения помещений
  const rects: { room: Room; r: ReturnType<typeof boundingRect> }[] = []
  for (const room of apt.rooms) {
    const poly = roomAxisPolygon(apt, room)
    if (!poly) continue
    if (polygonSelfIntersects(poly)) out.push(issue('room-self-intersect', `Контур комнаты «${room.name}» пересекает сам себя`, room.id))
    if (isAxisAlignedRectangle(poly)) rects.push({ room, r: boundingRect(poly) })
  }
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i].r
      const b = rects[j].r
      const w = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)
      const d = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ)
      if (w > EPS_CM && d > EPS_CM) {
        out.push(issue('rooms-overlap', `Комнаты «${rects[i].room.name}» и «${rects[j].room.name}» накладываются`, rects[i].room.id, rects[j].room.id))
      }
    }
  }

  // 5.2 Согласованность стен: одна общая стена, без щелей и двойных стен
  for (const wall of apt.walls) {
    const rooms = roomsOfWall(apt, wall.id)
    if (rooms.length === 0) out.push(issue('orphan-wall', 'Стена не принадлежит ни одной комнате', wall.id))
    if (rooms.length > 2) out.push(issue('wall-too-many-rooms', 'Стена принадлежит более чем двум комнатам', wall.id))
    if (rooms.length === 2) {
      const a = byId(apt.vertices, wall.startVertexId)
      const b = byId(apt.vertices, wall.endVertexId)
      const polys = rooms.map((r) => roomAxisPolygon(apt, r))
      if (a && b && polys[0] && polys[1]) {
        const side = (p: Point[]) => {
          const c = centroid(p)
          return Math.sign((b.xCm - a.xCm) * (c.zCm - a.zCm) - (b.zCm - a.zCm) * (c.xCm - a.xCm))
        }
        if (side(polys[0]) === side(polys[1])) out.push(issue('wall-same-side', 'Обе комнаты лежат по одну сторону общей стены', wall.id))
      }
    }
    // вершина внутри стены без разбиения — щель или двойная стена
    const a = byId(apt.vertices, wall.startVertexId)
    const b = byId(apt.vertices, wall.endVertexId)
    if (!a || !b) continue
    const len = wallLengthCm(apt, wall)
    for (const v of apt.vertices) {
      if (v.id === a.id || v.id === b.id) continue
      const t = ((v.xCm - a.xCm) * (b.xCm - a.xCm) + (v.zCm - a.zCm) * (b.zCm - a.zCm)) / (len * len)
      if (t <= 0 || t >= 1) continue
      const dist = Math.abs((b.xCm - a.xCm) * (v.zCm - a.zCm) - (b.zCm - a.zCm) * (v.xCm - a.xCm)) / len
      if (dist < EPS_CM) out.push(issue('wall-unsplit', 'Вершина лежит внутри стены: стену нужно разбить в этой точке', wall.id, v.id))
    }
  }
  for (let i = 0; i < apt.walls.length; i++) {
    for (let j = i + 1; j < apt.walls.length; j++) {
      const w1 = apt.walls[i]
      const w2 = apt.walls[j]
      const a = byId(apt.vertices, w1.startVertexId)
      const b = byId(apt.vertices, w1.endVertexId)
      const c = byId(apt.vertices, w2.startVertexId)
      const d = byId(apt.vertices, w2.endVertexId)
      if (!a || !b || !c || !d) continue
      const len = wallLengthCm(apt, w1)
      if (!(len > 0)) continue
      const ux = (b.xCm - a.xCm) / len
      const uz = (b.zCm - a.zCm) / len
      const off = (p: Point) => Math.abs((p.xCm - a.xCm) * uz - (p.zCm - a.zCm) * ux)
      if (off(c) > EPS_CM || off(d) > EPS_CM) continue // не лежат на одной прямой
      const along = (p: Point) => (p.xCm - a.xCm) * ux + (p.zCm - a.zCm) * uz
      const [lo, hi] = [Math.min(along(c), along(d)), Math.max(along(c), along(d))]
      if (Math.min(len, hi) - Math.max(0, lo) > EPS_CM) out.push(issue('double-wall', 'Две стены лежат на одной линии и перекрываются', w1.id, w2.id))
    }
  }

  // 5.3 Проёмы
  const byWall = new Map<string, Opening[]>()
  for (const o of apt.openings) {
    const wall = byId(apt.walls, o.wallId)
    if (!wall) continue
    const list = byWall.get(o.wallId) ?? []
    list.push(o)
    byWall.set(o.wallId, list)
    const rooms = roomsOfWall(apt, wall.id)
    if (rooms.length === 0) out.push(issue('opening-orphan-wall', 'Проём в стене без комнат', o.id, wall.id))
    if (o.type === 'window' && rooms.length > 1) out.push(issue('window-interior', 'Окно не может быть во внутренней стене', o.id, wall.id))
    const [lo, hi] = wallClearInterval(apt, wall)
    if (Number.isFinite(o.offsetCm + o.widthCm) && (o.offsetCm < lo - EPS_CM || o.offsetCm + o.widthCm > hi + EPS_CM)) {
      out.push(issue('opening-corner', 'Проём заходит в угол или в соседнюю стену', o.id, wall.id))
    }
  }
  for (const list of byWall.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]
        const b = list[j]
        const overlapX = Math.min(a.offsetCm + a.widthCm, b.offsetCm + b.widthCm) - Math.max(a.offsetCm, b.offsetCm)
        const overlapY = Math.min(a.sillCm + a.heightCm, b.sillCm + b.heightCm) - Math.max(a.sillCm, b.sillCm)
        if (overlapX > EPS_CM && overlapY > EPS_CM) out.push(issue('opening-overlap', 'Проёмы пересекаются', a.id, b.id))
      }
    }
  }

  // Граф проходов: все комнаты должны быть достижимы через двери (§7)
  if (apt.rooms.length > 1) {
    const { edges } = passageGraph(apt)
    const seen = new Set([apt.rooms[0].id])
    const queue = [apt.rooms[0].id]
    while (queue.length) {
      const cur = queue.shift()!
      for (const e of edges) {
        const next = e.a === cur ? e.b : e.b === cur ? e.a : null
        if (next && !seen.has(next)) {
          seen.add(next)
          queue.push(next)
        }
      }
    }
    for (const room of apt.rooms) {
      if (!seen.has(room.id)) out.push(issue('rooms-disconnected', `В комнату «${room.name}» нельзя пройти через двери`, room.id))
    }
  }
  return out
}

/** Квартира как жилое помещение: нужна хотя бы одна входная дверь (проверяется для стартовых схем). */
export function validateEntrance(apt: Apartment): ValidationIssue[] {
  return passageGraph(apt).entrances.length === 0 ? [issue('no-entrance', 'В квартире нет входной двери')] : []
}
