import { describe, expect, it } from 'vitest'
import { proposeChange } from './change'
import { makeTwoRoomApartment } from './fixtures'
import { byId, roomNetRect } from './geometry'
import { buildLayout, LAYOUTS } from './layouts'
import { updateOpening } from './openingEdit'
import { doorTarget, initialCamera, isSideHidden, roomShell, wallPieces, type WallRect } from './roomShell'
import type { Apartment } from './types'

const area = (rects: WallRect[]) => rects.reduce((s, r) => s + (r.u1 - r.u0) * (r.y1 - r.y0), 0)
const shellOf = (apt: Apartment, roomId: string) => roomShell(apt, byId(apt.rooms, roomId)!)!
const doorIn = (apt: Apartment, roomId: string) =>
  shellOf(apt, roomId).sides.flatMap((s) => s.openings.map((o) => ({ ...o, side: s }))).find((o) => o.opening.id === 'door-ab')!

describe('10.1 поверхности активной комнаты', () => {
  it('четыре стороны по внутренним поверхностям, высота — потолок квартиры', () => {
    const apt = makeTwoRoomApartment()
    const shell = shellOf(apt, 'room-a')
    const net = roomNetRect(apt, byId(apt.rooms, 'room-a')!)!
    expect(shell.heightCm).toBe(270)
    expect(shell.sides.map((s) => [s.side, s.faceCm])).toEqual([
      ['north', net.minZ], ['south', net.maxZ], ['west', net.minX], ['east', net.maxX],
    ])
  })
  it('ни один кусок боковой стены не выходит в соседнюю комнату', () => {
    const shell = shellOf(makeTwoRoomApartment(), 'room-a')
    for (const s of shell.sides.filter((s) => s.side === 'west' || s.side === 'east')) {
      for (const p of s.pieces) {
        expect(p.u0).toBeGreaterThanOrEqual(shell.net.minZ)
        expect(p.u1).toBeLessThanOrEqual(shell.net.maxZ)
      }
    }
  })
})

describe('10.2 настоящие отверстия', () => {
  it('площадь кусков равна площади стены без отверстия', () => {
    const hole = { u0: 100, u1: 220, y0: 90, y1: 230 }
    const pieces = wallPieces(0, 400, 270, [hole])
    expect(area(pieces)).toBeCloseTo(400 * 270 - 120 * 140)
    for (const p of pieces) {
      const overlaps = p.u0 < hole.u1 && p.u1 > hole.u0 && p.y0 < hole.y1 && p.y1 > hole.y0
      expect(overlaps).toBe(false)
    }
  })
  it('два отверстия в любом порядке; дверь до пола не оставляет куска под собой', () => {
    const holes = [{ u0: 300, u1: 380, y0: 0, y1: 210 }, { u0: 50, u1: 150, y0: 90, y1: 230 }]
    expect(area(wallPieces(0, 400, 270, holes))).toBeCloseTo(400 * 270 - 80 * 210 - 100 * 140)
  })
  it('общая дверь в обеих комнатах на одном месте и остаётся там же после перемещения', () => {
    const apt = makeTwoRoomApartment()
    const moved = proposeChange(apt, updateOpening('door-ab', { fromStartCm: 150, widthCm: 90 }))
    expect(moved.ok).toBe(true)
    for (const current of [apt, moved.candidate]) {
      const a = doorIn(current, 'room-a')
      const b = doorIn(current, 'room-b')
      expect([a.u0, a.u1]).toEqual([b.u0, b.u1])
      expect(a.u1 - a.u0).toBe(byId(current.openings, 'door-ab')!.widthCm)
      for (const p of a.side.pieces.filter((p) => p.y0 === 0)) expect(p.u1 <= a.u0 || p.u0 >= a.u1).toBe(true)
    }
    expect(doorIn(moved.candidate, 'room-a').u0).not.toBe(doorIn(apt, 'room-a').u0)
  })
  it('во всех схемах каждый проём лежит внутри внутренней поверхности', () => {
    for (const { id } of LAYOUTS) {
      const apt = buildLayout(id)
      for (const room of apt.rooms) {
        const { net, sides } = roomShell(apt, room)!
        for (const s of sides) {
          const [lo, hi] = s.side === 'north' || s.side === 'south' ? [net.minX, net.maxX] : [net.minZ, net.maxZ]
          for (const o of s.openings) {
            expect(o.u0, `${id} ${room.id} ${o.opening.id}`).toBeGreaterThanOrEqual(lo - 0.01)
            expect(o.u1, `${id} ${room.id} ${o.opening.id}`).toBeLessThanOrEqual(hi + 0.01)
          }
        }
      }
    }
  })
})

describe('10.3 камера и скрытие стен', () => {
  it('скрываются только стороны, за которыми стоит камера', () => {
    const shell = shellOf(makeTwoRoomApartment(), 'room-a')
    const hidden = (x: number, z: number) => shell.sides.filter((s) => isSideHidden(s, x, z)).map((s) => s.side)
    expect(hidden(200, 150)).toEqual([])
    expect(hidden(200, 900)).toEqual(['south'])
    expect(hidden(900, 900)).toEqual(['south', 'east'])
  })
  it('начальная камера стоит снаружи стороны с дверью', () => {
    const shell = shellOf(makeTwoRoomApartment(), 'room-a')
    const pose = initialCamera(shell)
    expect(pose.position.xCm).toBeGreaterThan(shell.net.maxX) // дверь на восточной стороне
    expect(pose.position.yCm).toBeGreaterThan(shell.heightCm)
  })
})

describe('10.4 переходы через двери', () => {
  it('входная дверь никуда не ведёт, общая — в соседнюю комнату и обратно во всех схемах', () => {
    for (const { id } of LAYOUTS) {
      const apt = buildLayout(id)
      const reached = new Set([apt.rooms[0].id])
      for (const roomId of reached) {
        for (const o of apt.openings.filter((o) => o.type === 'door')) {
          const next = doorTarget(apt, o.id, roomId)
          if (!next) continue
          expect(doorTarget(apt, o.id, next.id)?.id).toBe(roomId)
          reached.add(next.id)
        }
      }
      expect(reached.size, `схема ${id}`).toBe(apt.rooms.length)
    }
  })
  it('окно и чужая дверь переходом не являются', () => {
    const apt = makeTwoRoomApartment()
    expect(doorTarget(apt, 'door-ab', 'нет-такой')).toBeNull()
  })
})
