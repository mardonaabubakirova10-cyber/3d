import { EPS_CM, byId, roomNetRect } from './geometry'
import { roomsOfWall } from './rules'
import type { Apartment, Opening, Rect, Room } from './types'

// Оболочка активной комнаты для 3D (этап 10): внутренние поверхности четырёх сторон с настоящими
// отверстиями под окна и двери. Всё в сантиметрах; перевод в единицы сцены — на границе сцены.

/** Сторона комнаты на плане: north — меньшие z, south — большие z, west — меньшие x, east — большие x. */
export type Side = 'north' | 'south' | 'west' | 'east'

/** Прямоугольник на стене: u — вдоль стены (x для north/south, z для west/east), y — высота над полом. */
export interface WallRect {
  u0: number
  u1: number
  y0: number
  y1: number
}

export interface ShellOpening extends WallRect {
  opening: Opening
  /** Комната за дверью; null — окно или входная дверь. */
  leadsTo: Room | null
}

export interface RoomSide {
  side: Side
  /** Координата внутренней поверхности: z для north/south, x для west/east. */
  faceCm: number
  /** Куда от поверхности уходит толща стены: -1 или +1 по той же оси. */
  outward: -1 | 1
  thicknessCm: number
  /** Сплошные куски стены; отверстия между ними. У каждого куска — стена, чья это поверхность. */
  pieces: (WallRect & { wallId: string })[]
  openings: ShellOpening[]
}

export interface RoomShell {
  net: Rect
  heightCm: number
  sides: RoomSide[]
}

export const SIDES: Side[] = ['north', 'south', 'west', 'east']
export const isAlongX = (side: Side): boolean => side === 'north' || side === 'south'

/** Режет стену [from, to] × [0, height] вокруг непересекающихся отверстий. */
export function wallPieces(from: number, to: number, heightCm: number, holes: WallRect[]): WallRect[] {
  const pieces: WallRect[] = []
  const add = (u0: number, u1: number, y0: number, y1: number) => {
    if (u1 - u0 > EPS_CM && y1 - y0 > EPS_CM) pieces.push({ u0, u1, y0, y1 })
  }
  let u = from
  for (const h of [...holes].sort((a, b) => a.u0 - b.u0)) {
    add(u, h.u0, 0, heightCm)
    add(h.u0, h.u1, 0, h.y0) // под окном
    add(h.u0, h.u1, h.y1, heightCm) // над проёмом
    u = Math.max(u, h.u1)
  }
  add(u, to, 0, heightCm)
  return pieces
}

/** Дверь ведёт в соседнюю комнату; у входной двери соседней комнаты нет. */
export function doorTarget(apt: Apartment, openingId: string, fromRoomId: string): Room | null {
  const o = byId(apt.openings, openingId)
  if (!o || o.type !== 'door') return null
  const rooms = roomsOfWall(apt, o.wallId)
  if (!rooms.some((r) => r.id === fromRoomId)) return null
  return rooms.find((r) => r.id !== fromRoomId) ?? null
}

export function roomShell(apt: Apartment, room: Room): RoomShell | null {
  const net = roomNetRect(apt, room)
  if (!net) return null
  const walls = room.boundary.flatMap((ref) => {
    const wall = byId(apt.walls, ref.wallId)
    const a = wall && byId(apt.vertices, wall.startVertexId)
    const b = wall && byId(apt.vertices, wall.endVertexId)
    if (!wall || !a || !b) return []
    const alongX = Math.abs(a.zCm - b.zCm) < EPS_CM
    const side: Side = alongX
      ? a.zCm < (net.minZ + net.maxZ) / 2 ? 'north' : 'south'
      : a.xCm < (net.minX + net.maxX) / 2 ? 'west' : 'east'
    return [{ wall, a, b, side }]
  })
  const thickness = (side: Side) => Math.max(0, ...walls.filter((w) => w.side === side).map((w) => w.wall.thicknessCm))

  const heightCm = apt.ceilingHeightCm
  const sides = SIDES.map((side): RoomSide => {
    const alongX = isAlongX(side)
    const outward = side === 'north' || side === 'west' ? -1 : 1
    const faceCm = { north: net.minZ, south: net.maxZ, west: net.minX, east: net.maxX }[side]
    const openings: ShellOpening[] = []
    for (const { wall, a, b, side: wallSide } of walls) {
      if (wallSide !== side) continue
      const start = alongX ? a.xCm : a.zCm
      const dir = Math.sign((alongX ? b.xCm : b.zCm) - start) || 1
      for (const o of apt.openings) {
        if (o.wallId !== wall.id) continue
        const e0 = start + dir * o.offsetCm
        const e1 = start + dir * (o.offsetCm + o.widthCm)
        openings.push({
          opening: o, u0: Math.min(e0, e1), u1: Math.max(e0, e1), y0: o.sillCm, y1: Math.min(heightCm, o.sillCm + o.heightCm),
          leadsTo: doorTarget(apt, o.id, room.id),
        })
      }
    }
    // северная и южная стороны перекрывают углы на толщину боковых стен
    const from = alongX ? net.minX - thickness('west') : net.minZ
    const to = alongX ? net.maxX + thickness('east') : net.maxZ
    // сторона из нескольких стен режется по ним: отделка назначается каждой стене отдельно (этап 12)
    const spans = walls
      .filter((w) => w.side === side)
      .map((w) => ({ id: w.wall.id, lo: Math.min(...(alongX ? [w.a.xCm, w.b.xCm] : [w.a.zCm, w.b.zCm])) }))
      .sort((p, q) => p.lo - q.lo)
    const solid = wallPieces(from, to, heightCm, openings)
    const pieces = spans.flatMap(({ id }, i) => {
      const lo = i === 0 ? from : spans[i].lo
      const hi = i === spans.length - 1 ? to : spans[i + 1].lo
      return solid.flatMap((p) => {
        const u0 = Math.max(p.u0, lo)
        const u1 = Math.min(p.u1, hi)
        return u1 - u0 > EPS_CM ? [{ ...p, u0, u1, wallId: id }] : []
      })
    })
    return { side, faceCm, outward, thicknessCm: thickness(side), pieces, openings }
  })
  return { net, heightCm, sides }
}

/** Камера снаружи стороны: её поверхность закрывала бы обзор, поэтому стена скрывается (SPEC §10.2). */
export function isSideHidden(side: RoomSide, cameraXCm: number, cameraZCm: number): boolean {
  const camera = isAlongX(side.side) ? cameraZCm : cameraXCm
  return (camera - side.faceCm) * side.outward > 0
}

export interface CameraPose {
  position: { xCm: number; yCm: number; zCm: number }
  target: { xCm: number; yCm: number; zCm: number }
}

/**
 * Начальная камера со стороны двери (SPEC §10.2): той, через которую вошли, иначе первой двери комнаты.
 * Стоит выше стен и чуть сбоку, чтобы были видны и дверь, и противоположные стены.
 */
export function initialCamera(shell: RoomShell, entryOpeningId: string | null = null): CameraPose {
  const { net } = shell
  const doorSide =
    shell.sides.find((s) => s.openings.some((o) => o.opening.id === entryOpeningId)) ??
    shell.sides.find((s) => s.openings.some((o) => o.opening.type === 'door'))
  const side = doorSide?.side ?? 'south'
  const out = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }[side]
  const turn = (25 * Math.PI) / 180
  const x = out[0] * Math.cos(turn) - out[1] * Math.sin(turn)
  const z = out[0] * Math.sin(turn) + out[1] * Math.cos(turn)
  const size = Math.max(net.maxX - net.minX, net.maxZ - net.minZ, shell.heightCm)
  const target = { xCm: (net.minX + net.maxX) / 2, yCm: 60, zCm: (net.minZ + net.maxZ) / 2 }
  return {
    target,
    position: { xCm: target.xCm + x * size * 1.35, yCm: size * 1.5, zCm: target.zCm + z * size * 1.35 },
  }
}
