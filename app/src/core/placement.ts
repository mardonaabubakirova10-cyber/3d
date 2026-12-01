import { EPS_CM, byId, roomNetRect } from './geometry'
import type { Apartment, Point } from './types'

export interface Candidate {
  xCm: number
  zCm: number
  angleDeg: number
  widthCm: number
  depthCm: number
}

export interface PlacementResult {
  valid: boolean
  /** Текстовая причина: цвет не единственный сигнал (SPEC §14). */
  reason: string | null
}

/**
 * Углы повёрнутого прямоугольника. Поворот вокруг вертикальной оси как в Three.js
 * (rotation.y = angle): x' = x·cos + z·sin, z' = −x·sin + z·cos.
 */
export function candidateCorners(c: Candidate): Point[] {
  const a = (c.angleDeg * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const hw = c.widthCm / 2
  const hd = c.depthCm / 2
  return [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([x, z]) => ({ xCm: c.xCm + x * cos + z * sin, zCm: c.zCm - x * sin + z * cos }))
}

/** Единая проверка для 2D и 3D: все углы внутри чистового прямоугольника комнаты (касание допустимо). */
export function validatePlacement(apt: Apartment, roomId: string, c: Candidate): PlacementResult {
  if (![c.xCm, c.zCm, c.angleDeg, c.widthCm, c.depthCm].every(Number.isFinite)) {
    return { valid: false, reason: 'Некорректные данные положения' }
  }
  const room = byId(apt.rooms, roomId)
  const net = room && roomNetRect(apt, room)
  if (!net) return { valid: false, reason: 'Комната не найдена' }
  const inside = candidateCorners(c).every(
    (p) =>
      p.xCm >= net.minX - EPS_CM && p.xCm <= net.maxX + EPS_CM && p.zCm >= net.minZ - EPS_CM && p.zCm <= net.maxZ + EPS_CM,
  )
  return inside ? { valid: true, reason: null } : { valid: false, reason: 'Предмет выходит за стену' }
}

/** Привязка к сетке (D-10): 5 см; Alt отключает. */
export const snapCm = (v: number, step = 5): number => Math.round(v / step) * step

export const normalizeAngle = (deg: number): number => ((deg % 360) + 360) % 360
