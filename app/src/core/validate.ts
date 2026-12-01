import { floorInfo } from './floors'
import { byId, isAxisAlignedRectangle, roomAxisPolygon, roomNetRect, rectWidthCm, rectDepthCm, wallLengthCm } from './geometry'
import type { Apartment } from './types'

export interface ValidationIssue {
  code: string
  message: string
  objectIds: string[]
}

export interface ValidationResult {
  valid: boolean
  issues: ValidationIssue[]
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

const LIMITS = {
  ceiling: [220, 400],
  roomSide: [80, 1500],
  doorWidth: [60, 200],
  doorHeight: [190, 260],
  windowWidth: [40, 300],
  windowHeight: [40, 260],
  sill: [0, 150],
} as const

const inRange = (v: number, [lo, hi]: readonly [number, number]) => v >= lo && v <= hi

/**
 * Базовая проверка целостности модели (этап 3). Полные геометрические правила — этап 5.
 * Не меняет квартиру; возвращает конкретные причины.
 */
export function validateApartment(apt: Apartment): ValidationResult {
  const issues: ValidationIssue[] = []
  const add = (code: string, message: string, ...objectIds: string[]) => issues.push({ code, message, objectIds })

  if (!finite(apt.ceilingHeightCm) || !inRange(apt.ceilingHeightCm, LIMITS.ceiling)) {
    add('ceiling-height', 'Высота потолка должна быть от 220 до 400 см')
  }

  const ids = new Set<string>()
  for (const item of [...apt.vertices, ...apt.walls, ...apt.rooms, ...apt.openings, ...apt.furniture]) {
    if (ids.has(item.id)) add('duplicate-id', `Повторяется идентификатор «${item.id}»`, item.id)
    ids.add(item.id)
  }

  for (const v of apt.vertices) {
    if (!finite(v.xCm) || !finite(v.zCm)) add('bad-number', 'Координата вершины не число', v.id)
  }

  for (const w of apt.walls) {
    if (!byId(apt.vertices, w.startVertexId) || !byId(apt.vertices, w.endVertexId)) {
      add('wall-ref', 'Стена ссылается на несуществующую вершину', w.id)
    } else if (!(wallLengthCm(apt, w) > 0)) {
      add('wall-length', 'У стены нулевая длина', w.id)
    }
    if (!finite(w.thicknessCm) || w.thicknessCm <= 0) add('wall-thickness', 'Толщина стены должна быть положительной', w.id)
  }

  for (const room of apt.rooms) {
    if (room.floor && !floorInfo(room.floor)) add('floor-covering', `У комнаты «${room.name}» неизвестное покрытие пола`, room.id)
    const poly = roomAxisPolygon(apt, room)
    if (!poly) {
      add('room-boundary', `Граница комнаты «${room.name}» не замкнута или ссылается на отсутствующую стену`, room.id)
      continue
    }
    if (!isAxisAlignedRectangle(poly)) {
      add('room-shape', `Комната «${room.name}» не прямоугольная`, room.id)
      continue
    }
    const net = roomNetRect(apt, room)
    if (!net || !(rectWidthCm(net) > 0) || !(rectDepthCm(net) > 0)) {
      add('room-area', `У комнаты «${room.name}» нет положительной площади`, room.id)
    } else if (!inRange(rectWidthCm(net), LIMITS.roomSide) || !inRange(rectDepthCm(net), LIMITS.roomSide)) {
      add('room-size', `Стороны комнаты «${room.name}» должны быть от 80 до 1500 см`, room.id)
    }
  }

  for (const o of apt.openings) {
    const wall = byId(apt.walls, o.wallId)
    if (!wall) {
      add('opening-wall', 'Проём ссылается на несуществующую стену', o.id)
      continue
    }
    if (![o.offsetCm, o.widthCm, o.heightCm, o.sillCm].every(finite)) {
      add('bad-number', 'Размеры проёма должны быть числами', o.id)
      continue
    }
    const [wLim, hLim] = o.type === 'door' ? [LIMITS.doorWidth, LIMITS.doorHeight] : [LIMITS.windowWidth, LIMITS.windowHeight]
    if (!inRange(o.widthCm, wLim) || !inRange(o.heightCm, hLim)) add('opening-size', 'Размер проёма вне допустимых пределов', o.id)
    if (o.type === 'window' && !inRange(o.sillCm, LIMITS.sill)) add('opening-sill', 'Подоконник вне пределов 0–150 см', o.id)
    if (o.offsetCm < 0 || o.offsetCm + o.widthCm > wallLengthCm(apt, wall) + 1e-6) {
      add('opening-bounds', 'Проём выходит за пределы стены', o.id, wall.id)
    }
    if (o.sillCm + o.heightCm > apt.ceilingHeightCm) add('opening-height', 'Проём выше потолка', o.id)
  }

  for (const f of apt.furniture) {
    if (!byId(apt.rooms, f.roomId)) add('furniture-room', 'Предмет ссылается на несуществующую комнату', f.id)
    if (![f.xCm, f.zCm, f.angleDeg, f.elevationCm].every(finite)) add('bad-number', 'Положение предмета не число', f.id)
  }

  for (const s of apt.surfaces) {
    if (!byId(apt.walls, s.wallId) || !byId(apt.rooms, s.roomId)) {
      add('surface-ref', 'Отделка ссылается на несуществующую стену или комнату', s.wallId, s.roomId)
    }
  }

  return { valid: issues.length === 0, issues }
}
