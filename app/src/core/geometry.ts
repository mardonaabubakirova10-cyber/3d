import type { Apartment, Point, Rect, Room, Wall } from './types'
import { cm2ToM2 } from './units'

/** Геометрический допуск, см (SPEC §5.6). Отделён от округления подписей. */
export const EPS_CM = 0.01

export const byId = <T extends { id: string }>(list: T[], id: string): T | undefined =>
  list.find((item) => item.id === id)

export function wallLengthCm(apt: Apartment, wall: Wall): number {
  const a = byId(apt.vertices, wall.startVertexId)
  const b = byId(apt.vertices, wall.endVertexId)
  if (!a || !b) return NaN
  return Math.hypot(b.xCm - a.xCm, b.zCm - a.zCm)
}

/** Полигон комнаты по осям стен; null, если ссылки битые или граница не замкнута. */
export function roomAxisPolygon(apt: Apartment, room: Room): Point[] | null {
  const points: Point[] = []
  let prevEnd: string | null = null
  let firstStart: string | null = null
  for (const ref of room.boundary) {
    const wall = byId(apt.walls, ref.wallId)
    if (!wall) return null
    const startId = ref.reversed ? wall.endVertexId : wall.startVertexId
    const endId = ref.reversed ? wall.startVertexId : wall.endVertexId
    if (prevEnd !== null && prevEnd !== startId) return null
    const v = byId(apt.vertices, startId)
    if (!v) return null
    points.push({ xCm: v.xCm, zCm: v.zCm })
    prevEnd = endId
    firstStart ??= startId
  }
  if (points.length < 3 || prevEnd !== firstStart) return null
  return points
}

export function polygonAreaCm2(points: Point[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    const q = points[(i + 1) % points.length]
    sum += p.xCm * q.zCm - q.xCm * p.zCm
  }
  return Math.abs(sum) / 2
}

export function boundingRect(points: Point[]): Rect {
  const xs = points.map((p) => p.xCm)
  const zs = points.map((p) => p.zCm)
  return { minX: Math.min(...xs), minZ: Math.min(...zs), maxX: Math.max(...xs), maxZ: Math.max(...zs) }
}

/** Убирает вершины, лежащие на одной прямой с соседями (разбиение стены в Т-узлах). */
function withoutCollinear(points: Point[]): Point[] {
  return points.filter((p, i) => {
    const a = points[(i + points.length - 1) % points.length]
    const b = points[(i + 1) % points.length]
    const cross = (p.xCm - a.xCm) * (b.zCm - p.zCm) - (p.zCm - a.zCm) * (b.xCm - p.xCm)
    return Math.abs(cross) > EPS_CM
  })
}

/**
 * Прямоугольник по осям стен (D-01): после удаления промежуточных вершин на прямой — 4 вершины,
 * стороны вдоль осей X и Z. Сторона может состоять из нескольких стен (Т-узлы с перегородками).
 */
export function isAxisAlignedRectangle(points: Point[]): boolean {
  const pts = withoutCollinear(points)
  if (pts.length !== 4) return false
  const r = boundingRect(pts)
  const area = polygonAreaCm2(pts)
  if (Math.abs(area - (r.maxX - r.minX) * (r.maxZ - r.minZ)) > EPS_CM) return false
  return pts.every((p, i) => {
    const q = pts[(i + 1) % 4]
    return Math.abs(p.xCm - q.xCm) < EPS_CM || Math.abs(p.zCm - q.zCm) < EPS_CM
  })
}

function insetOrOutset(apt: Apartment, room: Room, sign: 1 | -1): Rect | null {
  const poly = roomAxisPolygon(apt, room)
  if (!poly || !isAxisAlignedRectangle(poly)) return null
  const r = boundingRect(poly)
  const out: Rect = { ...r }
  room.boundary.forEach((ref, i) => {
    const wall = byId(apt.walls, ref.wallId)
    if (!wall) return
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    const half = (wall.thicknessCm / 2) * sign // sign=1 — внутрь, -1 — наружу
    if (Math.abs(p.zCm - q.zCm) < EPS_CM) {
      if (Math.abs(p.zCm - r.minZ) < EPS_CM) out.minZ += half
      else out.maxZ -= half
    } else {
      if (Math.abs(p.xCm - r.minX) < EPS_CM) out.minX += half
      else out.maxX -= half
    }
  })
  return out
}

/** Чистовой прямоугольник комнаты: между внутренними поверхностями стен (SPEC §5.2). */
export const roomNetRect = (apt: Apartment, room: Room): Rect | null => insetOrOutset(apt, room, 1)

/** Внешний прямоугольник комнаты: по наружным поверхностям её стен. */
export const roomOuterRect = (apt: Apartment, room: Room): Rect | null => insetOrOutset(apt, room, -1)

export const rectWidthCm = (r: Rect): number => r.maxX - r.minX
export const rectDepthCm = (r: Rect): number => r.maxZ - r.minZ
export const rectAreaCm2 = (r: Rect): number => rectWidthCm(r) * rectDepthCm(r)

/** Площадь объединения прямоугольников (без двойного счёта перекрытий). */
export function unionAreaCm2(rects: Rect[]): number {
  if (rects.length === 0) return 0
  const xs = [...new Set(rects.flatMap((r) => [r.minX, r.maxX]))].sort((a, b) => a - b)
  const zs = [...new Set(rects.flatMap((r) => [r.minZ, r.maxZ]))].sort((a, b) => a - b)
  let area = 0
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < zs.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2
      const cz = (zs[j] + zs[j + 1]) / 2
      if (rects.some((r) => cx > r.minX && cx < r.maxX && cz > r.minZ && cz < r.maxZ)) {
        area += (xs[i + 1] - xs[i]) * (zs[j + 1] - zs[j])
      }
    }
  }
  return area
}

// --- Площади (SPEC §5.2, правило задачи 3.4) ---

export const AREA_LABEL_NET = 'Сумма чистых площадей помещений'
export const AREA_LABEL_GROSS = 'Площадь по внешнему контуру (со стенами)'

export interface AreaSummary {
  /** Сумма чистых площадей: между внутренними поверхностями стен. Используется при подборе схем. */
  netTotalM2: number
  /** Площадь по наружным поверхностям внешних стен. Всегда больше чистой суммы. */
  grossM2: number
  rooms: { roomId: string; netM2: number }[]
}

export function areaSummary(apt: Apartment): AreaSummary {
  const nets: { roomId: string; cm2: number }[] = []
  const outers: Rect[] = []
  for (const room of apt.rooms) {
    const net = roomNetRect(apt, room)
    const outer = roomOuterRect(apt, room)
    if (!net || !outer) continue
    nets.push({ roomId: room.id, cm2: rectAreaCm2(net) })
    outers.push(outer)
  }
  return {
    netTotalM2: cm2ToM2(nets.reduce((s, n) => s + n.cm2, 0)),
    grossM2: cm2ToM2(unionAreaCm2(outers)),
    rooms: nets.map((n) => ({ roomId: n.roomId, netM2: cm2ToM2(n.cm2) })),
  }
}

/** Отображение площади: 1 знак после запятой; на проверки не влияет (§5.6). */
export const formatM2 = (m2: number): string => `${m2.toFixed(1).replace('.', ',')} м²`
