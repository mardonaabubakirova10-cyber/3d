import { describe, expect, it } from 'vitest'
import { makeTwoRoomApartment } from './fixtures'
import { byId, rectDepthCm, rectWidthCm, roomNetRect } from './geometry'
import { candidateCorners, snapCm, validatePlacement } from './placement'
import { roomShell } from './roomShell'

const apt = makeTwoRoomApartment()
const room = byId(apt.rooms, 'room-a')!

describe('4.1 план и 3D из одного состояния', () => {
  it('чистовые размеры оболочки 3D (см) совпадают с размерами на плане', () => {
    const net = roomNetRect(apt, room)!
    const shell = roomShell(apt, room)!
    expect(rectWidthCm(shell.net)).toBeCloseTo(rectWidthCm(net))
    expect(rectDepthCm(shell.net)).toBeCloseTo(rectDepthCm(net))
    expect(shell.sides).toHaveLength(4)
    expect(shell.heightCm).toBe(apt.ceilingHeightCm)
  })
})

describe('4.4 перенос и поворот (AC-06–08, техническая сцена)', () => {
  const cube = { widthCm: 100, depthCm: 100 }
  it('внутри комнаты — допустимо', () => {
    expect(validatePlacement(apt, 'room-a', { ...cube, xCm: 200, zCm: 150, angleDeg: 0 }).valid).toBe(true)
  })
  it('касание стены без проникновения допустимо', () => {
    // чистая область x 15–385, z 15–285
    expect(validatePlacement(apt, 'room-a', { ...cube, xCm: 65, zCm: 65, angleDeg: 0 }).valid).toBe(true)
  })
  it('выход за стену — запрет с текстовой причиной', () => {
    const r = validatePlacement(apt, 'room-a', { ...cube, xCm: 60, zCm: 150, angleDeg: 0 })
    expect(r).toEqual({ valid: false, reason: 'Предмет выходит за стену' })
  })
  it('центр внутри, но угол после поворота выступает — запрет', () => {
    const base = { widthCm: 100, depthCm: 100, xCm: 65, zCm: 65 }
    expect(validatePlacement(apt, 'room-a', { ...base, angleDeg: 0 }).valid).toBe(true)
    expect(validatePlacement(apt, 'room-a', { ...base, angleDeg: 45 }).valid).toBe(false)
  })
  it('поворот на 90° меняет габарит блока 200×90', () => {
    const block = { widthCm: 200, depthCm: 90, zCm: 150 }
    expect(validatePlacement(apt, 'room-a', { ...block, xCm: 200, angleDeg: 0 }).valid).toBe(true)
    // у верхней стены вертикальный блок (200 по Z) не помещается при z=60
    expect(validatePlacement(apt, 'room-a', { ...block, xCm: 200, zCm: 60, angleDeg: 90 }).valid).toBe(false)
  })
  it('углы повёрнутого предмета: 90° переставляет оси', () => {
    const c = candidateCorners({ xCm: 0, zCm: 0, angleDeg: 90, widthCm: 200, depthCm: 100 })
    const xs = c.map((p) => Math.round(p.xCm))
    const zs = c.map((p) => Math.round(p.zCm))
    expect(Math.max(...xs) - Math.min(...xs)).toBe(100)
    expect(Math.max(...zs) - Math.min(...zs)).toBe(200)
  })
  it('NaN отклоняется; привязка к сетке 5 см', () => {
    expect(validatePlacement(apt, 'room-a', { ...cube, xCm: NaN, zCm: 0, angleDeg: 0 }).valid).toBe(false)
    expect(snapCm(102)).toBe(100)
    expect(snapCm(103)).toBe(105)
  })
})
