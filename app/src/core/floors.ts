import type { ChangeRecipe } from './change'
import { byId } from './geometry'
import type { Apartment, FloorCovering, FloorCoveringKind } from './types'

// Покрытия пола (этап 23, D-16): на комнату, три вида по три цвета. Размер одного повтора рисунка — в см.

export interface FloorKind {
  id: FloorCoveringKind
  name: string
  repeatWidthCm: number
  repeatDepthCm: number
  colors: { id: string; name: string; colorHex: string }[]
}

/** Доска ламината, см (задача 23.2). */
export const PLANK = { lengthCm: 120, widthCm: 19 }

export const FLOOR_KINDS: FloorKind[] = [
  {
    // в повторе четыре ряда досок по ширине и одна доска по длине
    id: 'laminate', name: 'Ламинат', repeatWidthCm: PLANK.lengthCm, repeatDepthCm: PLANK.widthCm * 4,
    colors: [
      { id: 'oak', name: 'Светлый дуб', colorHex: '#d6b98c' },
      { id: 'walnut', name: 'Орех', colorHex: '#8a5f3c' },
      { id: 'ash', name: 'Серый ясень', colorHex: '#b9b2a6' },
    ],
  },
  {
    id: 'linoleum', name: 'Линолеум', repeatWidthCm: 100, repeatDepthCm: 100,
    colors: [
      { id: 'beige', name: 'Бежевый', colorHex: '#d9ccb0' },
      { id: 'grey', name: 'Серый', colorHex: '#aeb4ba' },
      { id: 'olive', name: 'Оливковый', colorHex: '#a7ad86' },
    ],
  },
  {
    id: 'carpet', name: 'Ковролин', repeatWidthCm: 50, repeatDepthCm: 50,
    colors: [
      { id: 'sand', name: 'Песочный', colorHex: '#cdb894' },
      { id: 'blue', name: 'Синий', colorHex: '#6d84ad' },
      { id: 'grey', name: 'Серый', colorHex: '#7c8088' },
    ],
  },
]

export function floorInfo(floor: FloorCovering | null) {
  const kind = FLOOR_KINDS.find((k) => k.id === floor?.kind)
  const color = kind?.colors.find((c) => c.id === floor?.colorId)
  return kind && color ? { kind, color } : null
}

export const floorTitle = (floor: FloorCovering | null): string => {
  const info = floorInfo(floor)
  return info ? `${info.kind.name}, ${info.color.name.toLowerCase()}` : 'Без покрытия'
}

export function setFloorCovering(roomId: string, floor: FloorCovering | null): ChangeRecipe {
  return (draft: Apartment) => {
    const room = byId(draft.rooms, roomId)
    if (!room) throw new Error('Такой комнаты нет')
    room.floor = floor && { ...floor }
  }
}
