import type { ChangeRecipe } from './change'
import { byId, roomNetRect } from './geometry'
import { roomsOfWall } from './rules'
import type { Apartment, MaterialDefinition, Room } from './types'

// Отделка сторон стен (этап 12, SPEC §13): краска и обои с физическим размером раппорта в см.

export type Pattern = 'stripes' | 'dots' | 'check' | 'leaves' | 'diamonds'
export interface FinishMaterial extends MaterialDefinition {
  colorHex: string
  accentHex?: string
  pattern?: Pattern
}

const paint = (id: string, name: string, colorHex: string): FinishMaterial => ({ id, kind: 'paint', name, colorHex, source: 'собственные цвета' })
const paper = (id: string, name: string, pattern: Pattern, colorHex: string, accentHex: string, repeatCm: number): FinishMaterial => ({
  id, kind: 'wallpaper', name, colorHex, accentHex, pattern, repeatWidthCm: repeatCm, repeatHeightCm: repeatCm, source: 'процедурная текстура, собственная',
})

export const MATERIALS: FinishMaterial[] = [
  paint('paint-white', 'Белая', '#f5f3ee'),
  paint('paint-cream', 'Сливочная', '#f3e3c3'),
  paint('paint-mint', 'Мятная', '#bfe8d4'),
  paint('paint-sky', 'Небесная', '#b9dcf5'),
  paint('paint-lavender', 'Лаванда', '#d4c8f2'),
  paint('paint-rose', 'Розовая', '#f6c9d4'),
  paint('paint-terracotta', 'Терракот', '#d98b6a'),
  paint('paint-olive', 'Оливковая', '#a9b98a'),
  paint('paint-mustard', 'Горчичная', '#e3b341'),
  paint('paint-graphite', 'Графит', '#5c6370'),
  paper('paper-stripes', 'Полоска', 'stripes', '#f7f1e3', '#7aa7d9', 20),
  paper('paper-dots', 'Горошек', 'dots', '#fbe9ee', '#e0678a', 15),
  paper('paper-check', 'Клетка', 'check', '#eef6ee', '#6fb58a', 25),
  paper('paper-leaves', 'Листья', 'leaves', '#f3f0e0', '#7fa05a', 40),
  paper('paper-diamonds', 'Ромбы', 'diamonds', '#ece7f8', '#8e7bd1', 30),
]
export const materialById = (id: string | null): FinishMaterial | undefined => MATERIALS.find((m) => m.id === id)

/** Материал стороны стены, обращённой в комнату; null — без отделки. */
export const surfaceMaterialId = (apt: Apartment, wallId: string, roomId: string): string | null =>
  apt.surfaces.find((s) => s.wallId === wallId && s.roomId === roomId)?.materialId ?? null

export function setSurfaceMaterial(wallId: string, roomId: string, materialId: string | null): ChangeRecipe {
  return (draft) => {
    const room = byId(draft.rooms, roomId)
    if (!room?.boundary.some((b) => b.wallId === wallId)) throw new Error('Такой внутренней поверхности нет')
    const surface = draft.surfaces.find((s) => s.wallId === wallId && s.roomId === roomId)
    if (surface) surface.materialId = materialId
    else draft.surfaces.push({ wallId, roomId, materialId })
  }
}

/** Один материал на все внутренние стороны комнаты — одним шагом истории; соседние комнаты не меняются. */
export function setRoomMaterial(roomId: string, materialId: string | null): ChangeRecipe {
  return (draft) => {
    const room = byId(draft.rooms, roomId)
    if (!room) throw new Error('Такой комнаты нет')
    for (const { wallId } of room.boundary) setSurfaceMaterial(wallId, roomId, materialId)(draft)
  }
}

/** Отрезок внутренней поверхности стены на плане комнаты (по чистовому прямоугольнику). */
export interface SurfaceLine {
  wallId: string
  side: 'Северная' | 'Южная' | 'Западная' | 'Восточная'
  x1: number
  z1: number
  x2: number
  z2: number
  /** Единичное направление внутрь комнаты. */
  inX: number
  inZ: number
}

export function surfaceLines(apt: Apartment, room: Room): SurfaceLine[] {
  const net = roomNetRect(apt, room)
  if (!net) return []
  return room.boundary.flatMap((ref): SurfaceLine[] => {
    const wall = byId(apt.walls, ref.wallId)
    const a = wall && byId(apt.vertices, wall.startVertexId)
    const b = wall && byId(apt.vertices, wall.endVertexId)
    if (!wall || !a || !b) return []
    if (Math.abs(a.zCm - b.zCm) < 0.01) {
      const north = a.zCm < (net.minZ + net.maxZ) / 2
      const z = north ? net.minZ : net.maxZ
      return [{
        wallId: wall.id, side: north ? 'Северная' : 'Южная', z1: z, z2: z, inX: 0, inZ: north ? 1 : -1,
        x1: Math.max(net.minX, Math.min(a.xCm, b.xCm)), x2: Math.min(net.maxX, Math.max(a.xCm, b.xCm)),
      }]
    }
    const west = a.xCm < (net.minX + net.maxX) / 2
    const x = west ? net.minX : net.maxX
    return [{
      wallId: wall.id, side: west ? 'Западная' : 'Восточная', x1: x, x2: x, inX: west ? 1 : -1, inZ: 0,
      z1: Math.max(net.minZ, Math.min(a.zCm, b.zCm)), z2: Math.min(net.maxZ, Math.max(a.zCm, b.zCm)),
    }]
  })
}

export function surfaceTitle(apt: Apartment, roomId: string, wallId: string): string {
  const room = byId(apt.rooms, roomId)
  const line = room && surfaceLines(apt, room).find((l) => l.wallId === wallId)
  const name = line ? `${line.side} стена` : 'Стена'
  const other = roomsOfWall(apt, wallId).find((r) => r.id !== roomId)
  return other ? `${name} (общая с «${other.name}»)` : `${name} (внешняя)`
}
