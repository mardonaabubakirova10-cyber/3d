import { colliderList, worldColliders, type CatalogLookup } from './furnitureRules'
import { byId, roomNetRect } from './geometry'
import { MAX_LIGHTS, roomLights, type LightSource } from './lights'
import { roomShell } from './roomShell'
import { rectPolygon, type Poly } from './shapes'
import type { Apartment, Point } from './types'

// Режим «Прогулка» (этап 24, D-17): человек — круг на плане; стены и мебель — выпуклые многоугольники.

export const EYE_CM = 160
export const BODY_RADIUS_CM = 20
export const WALK_CM_PER_S = 150
export const RUN_CM_PER_S = 280
/** Шаг проверки столкновений: меньше толщины самой тонкой стены, чтобы не проскочить сквозь неё. */
const SUBSTEP_CM = 5
/** Не мешают ходить предметы целиком ниже колена или выше головы (ковёр, люстра). */
const KNEE_CM = 25
const HEAD_CM = 175

/** Все препятствия квартиры. Проходимы только двери между комнатами; входная дверь и окна — нет. */
export function walkObstacles(apt: Apartment, lookup: CatalogLookup): Poly[] {
  const obstacles: Poly[] = []
  for (const room of apt.rooms) {
    const shell = roomShell(apt, room)
    if (!shell) continue
    for (const side of shell.sides) {
      const alongX = side.side === 'north' || side.side === 'south'
      const all = [...side.pieces, ...side.openings]
      if (!all.length) continue
      const gaps = side.openings.filter((o) => o.opening.type === 'door' && o.leadsTo).sort((a, b) => a.u0 - b.u0)
      const depth = side.thicknessCm
      const across = side.faceCm + (side.outward * depth) / 2
      const add = (u0: number, u1: number) => {
        if (u1 - u0 <= 0.01) return
        const along = (u0 + u1) / 2
        obstacles.push(alongX ? rectPolygon(along, across, u1 - u0, depth, 0) : rectPolygon(across, along, depth, u1 - u0, 0))
      }
      let u = Math.min(...all.map((p) => p.u0))
      for (const gap of gaps) {
        add(u, gap.u0)
        u = gap.u1
      }
      add(u, Math.max(...all.map((p) => p.u1)))
    }
  }
  for (const f of apt.furniture) {
    const item = lookup(f.catalogItemId)
    if (!item || item.layer === 'floorCovering') continue
    const parts = worldColliders({ item, xCm: f.xCm, zCm: f.zCm, angleDeg: f.angleDeg, elevationCm: f.elevationCm })
    colliderList(item).forEach((_, i) => {
      if (parts[i].yMax > KNEE_CM && parts[i].yMin < HEAD_CM) obstacles.push(parts[i].poly)
    })
  }
  return obstacles
}

/** Круг задевает выпуклый многоугольник (касание не считается). */
function circleHits(p: Point, radius: number, poly: Poly): boolean {
  let sign = 0
  let inside = true
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const ex = b.xCm - a.xCm
    const ez = b.zCm - a.zCm
    const len2 = ex * ex + ez * ez || 1
    const t = Math.min(1, Math.max(0, ((p.xCm - a.xCm) * ex + (p.zCm - a.zCm) * ez) / len2))
    if (Math.hypot(p.xCm - a.xCm - ex * t, p.zCm - a.zCm - ez * t) < radius - 0.01) return true
    const cross = ex * (p.zCm - a.zCm) - ez * (p.xCm - a.xCm)
    if (cross !== 0) {
      if (sign !== 0 && Math.sign(cross) !== sign) inside = false
      sign = Math.sign(cross)
    }
  }
  return inside
}

export const isBlocked = (p: Point, obstacles: Poly[]): boolean => obstacles.some((o) => circleHits(p, BODY_RADIUS_CM, o))

/** Перемещение со скольжением вдоль препятствия. */
export function moveWalker(from: Point, dxCm: number, dzCm: number, obstacles: Poly[]): Point {
  const steps = Math.max(1, Math.ceil(Math.hypot(dxCm, dzCm) / SUBSTEP_CM))
  let at = from
  for (let i = 0; i < steps; i++) {
    const both = { xCm: at.xCm + dxCm / steps, zCm: at.zCm + dzCm / steps }
    const onlyX = { xCm: both.xCm, zCm: at.zCm }
    const onlyZ = { xCm: at.xCm, zCm: both.zCm }
    at = [both, onlyX, onlyZ].find((p) => !isBlocked(p, obstacles)) ?? at
  }
  return at
}

/**
 * Смещение за кадр. yaw — поворот камеры вокруг вертикали (0 — взгляд на −z);
 * forward и strafe равны −1, 0 или 1.
 */
export function walkDelta(yaw: number, forward: number, strafe: number, distanceCm: number): { dxCm: number; dzCm: number } {
  const length = Math.hypot(forward, strafe)
  if (!length) return { dxCm: 0, dzCm: 0 }
  const k = distanceCm / length
  return {
    dxCm: k * (-Math.sin(yaw) * forward + Math.cos(yaw) * strafe),
    dzCm: k * (-Math.cos(yaw) * forward - Math.sin(yaw) * strafe),
  }
}

export function roomAt(apt: Apartment, p: Point): string | null {
  return apt.rooms.find((r) => {
    const n = roomNetRect(apt, r)
    return n && p.xCm >= n.minX && p.xCm <= n.maxX && p.zCm >= n.minZ && p.zCm <= n.maxZ
  })?.id ?? null
}

/**
 * Начальная точка и взгляд: как вошедший — в шаге от двери комнаты, лицом внутрь; без двери — у центра.
 * Если место занято мебелью, берётся ближайшее свободное.
 */
export function walkStart(apt: Apartment, roomId: string, obstacles: Poly[]): { at: Point; yaw: number } | null {
  const room = byId(apt.rooms, roomId)
  const shell = room && roomShell(apt, room)
  if (!shell) return null
  const { net } = shell
  let want = { xCm: (net.minX + net.maxX) / 2, zCm: (net.minZ + net.maxZ) / 2 }
  let yaw = 0
  for (const side of shell.sides) {
    const door = side.openings.find((o) => o.opening.type === 'door' && o.leadsTo)
    if (!door) continue
    const alongX = side.side === 'north' || side.side === 'south'
    const u = (door.u0 + door.u1) / 2
    const inside = side.faceCm - side.outward * 2 * BODY_RADIUS_CM
    want = alongX ? { xCm: u, zCm: inside } : { xCm: inside, zCm: u }
    // взгляд от двери внутрь комнаты: против направления «наружу»
    yaw = alongX ? Math.atan2(0, side.outward) : Math.atan2(side.outward, 0)
    break
  }
  const candidates: Point[] = [want]
  for (let x = net.minX + BODY_RADIUS_CM; x <= net.maxX - BODY_RADIUS_CM; x += 10) {
    for (let z = net.minZ + BODY_RADIUS_CM; z <= net.maxZ - BODY_RADIUS_CM; z += 10) candidates.push({ xCm: x, zCm: z })
  }
  const distance = (p: Point) => Math.hypot(p.xCm - want.xCm, p.zCm - want.zCm)
  const at = candidates.sort((p, q) => distance(p) - distance(q)).find((p) => !isBlocked(p, obstacles)) ?? want
  return { at, yaw }
}

/**
 * Не больше MAX_LIGHTS источников: сначала своей комнаты, затем ближайшие соседние (24.4).
 */
export function walkLights(apt: Apartment, at: Point, lookup: CatalogLookup): LightSource[] {
  const here = roomAt(apt, at)
  return apt.rooms
    .flatMap((r) => roomLights(apt, r.id, lookup).on.map((light) => ({
      light, own: r.id === here ? 0 : 1, d: Math.hypot(light.xCm - at.xCm, light.zCm - at.zCm),
    })))
    .sort((a, b) => a.own - b.own || a.d - b.d)
    .slice(0, MAX_LIGHTS)
    .map((x) => x.light)
}
