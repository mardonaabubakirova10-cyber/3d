import { worldColliders, type CatalogLookup } from './furnitureRules'
import { byId, roomNetRect } from './geometry'
import { rectPolygon, type Poly } from './shapes'
import type { Apartment, CatalogItem, FurnitureInstance, Point } from './types'

// Перевод точки указателя в положение предмета по способу установки (этап 14). Один для плана и 3D.

export interface Pose {
  xCm: number
  zCm: number
  angleDeg: number
  elevationCm: number
}

export const footprint = (item: CatalogItem, p: { xCm: number; zCm: number; angleDeg: number }): Poly =>
  rectPolygon(p.xCm, p.zCm, item.widthCm, item.depthCm, p.angleDeg)

/** Точка внутри выпуклого многоугольника (касание считается внутри). */
export function insideConvex(poly: Poly, p: Point): boolean {
  let sign = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const cross = (b.xCm - a.xCm) * (p.zCm - a.zCm) - (b.zCm - a.zCm) * (p.xCm - a.xCm)
    if (Math.abs(cross) < 0.5) continue
    if (sign !== 0 && Math.sign(cross) !== sign) return false
    sign = Math.sign(cross)
  }
  return true
}

/** Предметы комнаты со столешницей. */
export function supports(apt: Apartment, roomId: string, lookup: CatalogLookup): { inst: FurnitureInstance; item: CatalogItem }[] {
  return apt.furniture.flatMap((inst) => {
    const item = inst.roomId === roomId ? lookup(inst.catalogItemId) : undefined
    return item?.surfaceTop ? [{ inst, item }] : []
  })
}

/** Столешница, на которой целиком стоит предмет в положении pose. */
export function supportUnder(apt: Apartment, roomId: string, item: CatalogItem, pose: Pose, lookup: CatalogLookup): FurnitureInstance | undefined {
  const mine = worldColliders({ item, ...pose }).flatMap((c) => c.poly)
  return supports(apt, roomId, lookup).find(
    (s) => Math.abs(s.item.heightCm - pose.elevationCm) < 0.5 && mine.every((v) => insideConvex(footprint(s.item, s.inst), v)),
  )?.inst
}

export function resolvePlacement(
  apt: Apartment, item: CatalogItem, roomId: string, at: Point, angleDeg: number, lookup: CatalogLookup,
): Pose {
  const base = { xCm: at.xCm, zCm: at.zCm, angleDeg, elevationCm: 0 }
  if (item.mount === 'ceiling') return { ...base, elevationCm: apt.ceilingHeightCm - item.heightCm }
  if (item.mount === 'surface') {
    const tops = supports(apt, roomId, lookup)
      .filter((s) => insideConvex(footprint(s.item, s.inst), at))
      .map((s) => s.item.heightCm)
    return { ...base, elevationCm: tops.length ? Math.max(...tops) : 0 }
  }
  if (item.mount !== 'wall') return base
  const room = byId(apt.rooms, roomId)
  const net = room && roomNetRect(apt, room)
  if (!net) return base
  // настенный предмет скользит вдоль ближайшей стены, задней стороной к ней
  const half = item.widthCm / 2
  const back = item.depthCm / 2
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))
  const x = clamp(at.xCm, net.minX + half, net.maxX - half)
  const z = clamp(at.zCm, net.minZ + half, net.maxZ - half)
  const options = [
    { d: Math.abs(at.zCm - net.minZ), xCm: x, zCm: net.minZ + back, angleDeg: 0 },
    { d: Math.abs(at.zCm - net.maxZ), xCm: x, zCm: net.maxZ - back, angleDeg: 180 },
    { d: Math.abs(at.xCm - net.minX), xCm: net.minX + back, zCm: z, angleDeg: 90 },
    { d: Math.abs(at.xCm - net.maxX), xCm: net.maxX - back, zCm: z, angleDeg: 270 },
  ]
  const best = options.reduce((m, o) => (o.d < m.d ? o : m))
  return {
    xCm: best.xCm, zCm: best.zCm, angleDeg: best.angleDeg,
    elevationCm: Math.max(0, Math.min(item.mountHeightCm ?? 150, apt.ceilingHeightCm - item.heightCm)),
  }
}
