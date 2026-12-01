import type { CatalogLookup } from './furnitureRules'
import { byId, roomNetRect } from './geometry'
import type { Apartment } from './types'

// Источники искусственного света активной комнаты (этап 21, D-11, D-14).

export const MAX_LIGHTS = 6

export interface LightSource {
  id: string
  kind: 'pendant' | 'chandelier' | 'lamp'
  xCm: number
  yCm: number
  zCm: number
}

export interface RoomLights {
  on: LightSource[]
  /** Включено сверх предела и не горит. */
  overflow: number
  hasChandelier: boolean
}

export function roomLights(apt: Apartment, roomId: string, lookup: CatalogLookup): RoomLights {
  const room = byId(apt.rooms, roomId)
  const net = room && roomNetRect(apt, room)
  if (!room || !net) return { on: [], overflow: 0, hasChandelier: false }
  const items = apt.furniture.flatMap((f) => {
    const item = f.roomId === roomId ? lookup(f.catalogItemId) : undefined
    return item?.light ? [{ f, item }] : []
  })
  const chandeliers = items.filter((i) => i.item.light === 'chandelier')
  const all: LightSource[] = []
  if (room.ceilingLightOn) {
    // в комнате с люстрой стандартный подвесной светильник скрыт, выключатель управляет люстрой
    if (chandeliers.length) {
      for (const { f } of chandeliers) all.push({ id: f.id, kind: 'chandelier', xCm: f.xCm, yCm: f.elevationCm, zCm: f.zCm })
    } else {
      all.push({ id: `${room.id}-pendant`, kind: 'pendant', xCm: (net.minX + net.maxX) / 2, yCm: apt.ceilingHeightCm - 35, zCm: (net.minZ + net.maxZ) / 2 })
    }
  }
  for (const { f, item } of items) {
    if (item.light === 'lamp' && f.lightOn) all.push({ id: f.id, kind: 'lamp', xCm: f.xCm, yCm: f.elevationCm + item.heightCm * 0.9, zCm: f.zCm })
  }
  return { on: all.slice(0, MAX_LIGHTS), overflow: Math.max(0, all.length - MAX_LIGHTS), hasChandelier: chandeliers.length > 0 }
}
