import { EPS_CM, byId, roomNetRect } from './geometry'
import { supportUnder } from './placeAt'
import { overlapDepth, polygonsCollide, quarterDisc, rectPolygon, type Poly } from './shapes'
import type { Apartment, CatalogItem, Collider, FurnitureInstance, Opening, Point } from './types'
import type { ValidationIssue } from './validate'

// Проверка размещения мебели (этап 5.4–5.5): составные коллайдеры, высоты, опора, дверные зоны.

export type CatalogLookup = (id: string) => CatalogItem | undefined

export interface Placement {
  /** Если задан — этот экземпляр исключается из сравнения (проверка самого себя). */
  id?: string
  item: CatalogItem
  roomId: string
  xCm: number
  zCm: number
  angleDeg: number
  elevationCm: number
}

export type PlacementCode =
  | 'ok'
  | 'data'
  | 'no-room'
  | 'out-of-room'
  | 'collision'
  | 'door-zone'
  | 'wall-opening'
  | 'support'

export interface PlacementCheck {
  valid: boolean
  code: PlacementCode
  /** Текстовая причина (цвет не единственный сигнал). */
  reason: string | null
  objectIds: string[]
}

const ok: PlacementCheck = { valid: true, code: 'ok', reason: null, objectIds: [] }
const fail = (code: PlacementCode, reason: string, objectIds: string[] = []): PlacementCheck => ({ valid: false, code, reason, objectIds })

/** Допуск касания стены задней стороной у настенных предметов, см. */
const WALL_CONTACT_CM = 0.5
const ANGLE_TOL_DEG = 1
/** Глубина запретной зоны перед проёмом двери с каждой стороны, см (SPEC §11.3). */
export const DOOR_ZONE_DEPTH_CM = 30

export const colliderList = (item: CatalogItem): Collider[] =>
  item.colliders ?? [{ cxCm: 0, czCm: 0, widthCm: item.widthCm, depthCm: item.depthCm, yMinCm: 0, yMaxCm: item.heightCm }]

export interface WorldCollider {
  poly: Poly
  yMin: number
  yMax: number
}

/** Коллайдеры предмета в глобальных координатах: поворот вокруг вертикальной оси, перенос, высота опоры. */
export function worldColliders(p: Pick<Placement, 'item' | 'xCm' | 'zCm' | 'angleDeg' | 'elevationCm'>): WorldCollider[] {
  const a = (p.angleDeg * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  return colliderList(p.item).map((c) => ({
    poly: rectPolygon(p.xCm + c.cxCm * cos + c.czCm * sin, p.zCm - c.cxCm * sin + c.czCm * cos, c.widthCm, c.depthCm, p.angleDeg),
    yMin: p.elevationCm + c.yMinCm,
    yMax: p.elevationCm + c.yMaxCm,
  }))
}

const yOverlap = (a: WorldCollider, yMin: number, yMax: number) => Math.min(a.yMax, yMax) - Math.max(a.yMin, yMin) > EPS_CM

/** Многоугольник проёма в плане: ширина проёма × (толщина стены + 2·margin). */
export function openingFootprint(apt: Apartment, o: Opening, marginCm: number): Poly | null {
  const wall = byId(apt.walls, o.wallId)
  const a = wall && byId(apt.vertices, wall.startVertexId)
  const b = wall && byId(apt.vertices, wall.endVertexId)
  if (!wall || !a || !b) return null
  const len = Math.hypot(b.xCm - a.xCm, b.zCm - a.zCm)
  const u = { xCm: (b.xCm - a.xCm) / len, zCm: (b.zCm - a.zCm) / len }
  const n = { xCm: u.zCm, zCm: -u.xCm }
  const s0 = o.offsetCm
  const s1 = o.offsetCm + o.widthCm
  const h = wall.thicknessCm / 2 + marginCm
  const pt = (s: number, t: number): Point => ({ xCm: a.xCm + u.xCm * s + n.xCm * t, zCm: a.zCm + u.zCm * s + n.zCm * t })
  return [pt(s0, -h), pt(s1, -h), pt(s1, h), pt(s0, h)]
}

/** Сектор открывания створки (четверть круга радиусом в ширину двери) на стороне открывания. */
export function doorSwingZone(apt: Apartment, o: Opening): Poly | null {
  const wall = byId(apt.walls, o.wallId)
  const a = wall && byId(apt.vertices, wall.startVertexId)
  const b = wall && byId(apt.vertices, wall.endVertexId)
  if (!wall || !a || !b || o.type !== 'door') return null
  const len = Math.hypot(b.xCm - a.xCm, b.zCm - a.zCm)
  const u = { xCm: (b.xCm - a.xCm) / len, zCm: (b.zCm - a.zCm) / len }
  const left = { xCm: u.zCm, zCm: -u.xCm } // левая сторона по ходу стены; в плане x вправо, z вниз
  const toward = o.swing === 'right' ? { xCm: -left.xCm, zCm: -left.zCm } : left
  const hingeAtStart = o.hinge !== 'end'
  const s = hingeAtStart ? o.offsetCm : o.offsetCm + o.widthCm
  const hinge: Point = { xCm: a.xCm + u.xCm * s, zCm: a.zCm + u.zCm * s }
  const along = hingeAtStart ? u : { xCm: -u.xCm, zCm: -u.zCm }
  // сектор начинается от плоскости стены на стороне открывания
  return quarterDisc(hinge, along, toward, o.widthCm)
}

function checkSupport(
  apt: Apartment, p: Placement, net: { minX: number; maxX: number; minZ: number; maxZ: number }, lookup: CatalogLookup,
): PlacementCheck | null {
  const { item } = p
  if (item.mount === 'floor') {
    return Math.abs(p.elevationCm) > EPS_CM ? fail('support', 'Предмет должен стоять на полу') : null
  }
  if (item.mount === 'ceiling') {
    return Math.abs(p.elevationCm + item.heightCm - apt.ceilingHeightCm) > WALL_CONTACT_CM
      ? fail('support', 'Потолочный предмет должен крепиться к потолку')
      : null
  }
  if (item.mount === 'wall') {
    if (p.elevationCm < -EPS_CM || p.elevationCm + item.heightCm > apt.ceilingHeightCm + EPS_CM) {
      return fail('support', 'Настенный предмет выходит за высоту стены')
    }
    // задняя сторона (локальная −Z) лежит на стене, лицо смотрит в комнату
    const a = (p.angleDeg * Math.PI) / 180
    const back = { xCm: p.xCm - (item.depthCm / 2) * Math.sin(a), zCm: p.zCm - (item.depthCm / 2) * Math.cos(a) }
    const edges = [
      { d: Math.abs(back.zCm - net.minZ), angle: 0 },
      { d: Math.abs(back.zCm - net.maxZ), angle: 180 },
      { d: Math.abs(back.xCm - net.minX), angle: 90 },
      { d: Math.abs(back.xCm - net.maxX), angle: 270 },
    ]
    const nearest = edges.reduce((m, e) => (e.d < m.d ? e : m))
    const angleDiff = Math.abs((((p.angleDeg - nearest.angle) % 360) + 540) % 360 - 180)
    if (nearest.d > WALL_CONTACT_CM || angleDiff > ANGLE_TOL_DEG) return fail('support', 'Настенный предмет должен прилегать к стене задней стороной')
    return null
  }
  return supportUnder(apt, p.roomId, item, p, lookup) ? null : fail('support', 'Поставьте предмет целиком на стол или тумбу')
}

/** Полная проверка размещения одного предмета: комната, опора, проёмы и двери, другие предметы. */
export function checkPlacement(apt: Apartment, p: Placement, lookup: CatalogLookup): PlacementCheck {
  if (![p.xCm, p.zCm, p.angleDeg, p.elevationCm].every(Number.isFinite)) return fail('data', 'Некорректные данные положения')
  const room = byId(apt.rooms, p.roomId)
  const net = room && roomNetRect(apt, room)
  if (!room || !net) return fail('no-room', 'Комната не найдена')

  const mine = worldColliders(p)

  // 1. полностью внутри комнаты (касание допустимо)
  const inside = mine.every((c) =>
    c.poly.every((v) => v.xCm >= net.minX - EPS_CM && v.xCm <= net.maxX + EPS_CM && v.zCm >= net.minZ - EPS_CM && v.zCm <= net.maxZ + EPS_CM),
  )
  if (!inside) return fail('out-of-room', 'Предмет выходит за стену')

  // 2. опора
  const support = checkSupport(apt, p, net, lookup)
  if (support) return support

  const isCovering = p.item.layer === 'floorCovering'
  const roomWalls = new Set(room.boundary.map((b) => b.wallId))

  for (const o of apt.openings) {
    if (!roomWalls.has(o.wallId)) continue
    if (p.item.mount === 'wall') {
      // настенный предмет не закрывает окно или дверь (по ширине и высоте проёма)
      const foot = openingFootprint(apt, o, 1)
      if (foot && mine.some((c) => polygonsCollide(c.poly, foot) && yOverlap(c, o.sillCm, o.sillCm + o.heightCm))) {
        return fail('wall-opening', o.type === 'door' ? 'Предмет закрывает дверь' : 'Предмет закрывает окно', [o.id])
      }
    } else if (o.type === 'door' && !isCovering) {
      // напольный предмет: проём двери, 30 см перед ней и сектор открывания створки
      const zone = openingFootprint(apt, o, DOOR_ZONE_DEPTH_CM)
      const swing = doorSwingZone(apt, o)
      const hits = (poly: Poly | null) =>
        poly !== null && mine.some((c) => polygonsCollide(c.poly, poly) && yOverlap(c, 0, o.heightCm))
      if (hits(zone) || hits(swing)) return fail('door-zone', 'Предмет перекрывает дверь или зону её открывания', [o.id])
    }
  }

  // 3. другие предметы той же комнаты: пересечение по плану И по высоте; ковёр лежит под мебелью
  for (const other of apt.furniture) {
    if (other.id === p.id || other.roomId !== p.roomId) continue
    const oi = lookup(other.catalogItemId)
    if (!oi) continue
    if ((oi.layer === 'floorCovering') !== isCovering) continue
    const theirs = worldColliders({ item: oi, xCm: other.xCm, zCm: other.zCm, angleDeg: other.angleDeg, elevationCm: other.elevationCm })
    for (const a of mine) {
      for (const b of theirs) {
        if (yOverlap(a, b.yMin, b.yMax) && overlapDepth(a.poly, b.poly) > EPS_CM) {
          return fail('collision', `Предмет пересекается с «${oi.name}»`, [other.id])
        }
      }
    }
  }
  return ok
}

export const placementOf = (f: FurnitureInstance, item: CatalogItem): Placement => ({
  id: f.id, item, roomId: f.roomId, xCm: f.xCm, zCm: f.zCm, angleDeg: f.angleDeg, elevationCm: f.elevationCm,
})

/** Проверка всей мебели квартиры; каждая проблема — с идентификаторами объектов. */
export function validateFurniture(apt: Apartment, lookup?: CatalogLookup): ValidationIssue[] {
  if (!lookup) return []
  const out: ValidationIssue[] = []
  for (const f of apt.furniture) {
    const item = lookup(f.catalogItemId)
    if (!item) {
      out.push({ code: 'unknown-item', message: `Нет предмета каталога «${f.catalogItemId}»`, objectIds: [f.id] })
      continue
    }
    const r = checkPlacement(apt, placementOf(f, item), lookup)
    if (!r.valid) out.push({ code: r.code, message: `${item.name}: ${r.reason}`, objectIds: [f.id, ...r.objectIds] })
  }
  return out
}
