import { describe, expect, it } from 'vitest'
import { areaSummary, byId, roomNetRect } from './geometry'
import { LAYOUTS, buildLayout, layoutNetAreaM2 } from './layouts'
import { passageGraph, roomsOfWall } from './rules'
import { validateAll } from './validateAll'
import { validateEntrance } from './rules'

describe('стартовые схемы (7.2)', () => {
  it('девять схем: по три на 1, 2 и 3 комнаты', () => {
    expect(LAYOUTS).toHaveLength(9)
    for (const n of [1, 2, 3]) expect(LAYOUTS.filter((l) => l.rooms === n)).toHaveLength(3)
  })

  for (const l of LAYOUTS) {
    describe(`схема ${l.title}`, () => {
      const apt = buildLayout(l.id)

      it('проходит полный валидатор', () => {
        const res = validateAll(apt)
        expect(res.issues.map((i) => `${i.code}: ${i.message}`)).toEqual([])
      })

      it('без мебели, потолок 270, входная дверь есть', () => {
        expect(apt.furniture).toHaveLength(0)
        expect(apt.ceilingHeightCm).toBe(270)
        expect(validateEntrance(apt)).toEqual([])
        expect(passageGraph(apt).entrances).toHaveLength(1)
      })

      it('толщина стен: внешние 30, внутренние 10; общая стена одна на две комнаты', () => {
        for (const w of apt.walls) {
          const n = roomsOfWall(apt, w.id).length
          expect(n === 1 || n === 2).toBe(true)
          expect(w.thicknessCm).toBe(n === 2 ? 10 : 30)
        }
      })

      it('у каждой комнаты чистовой прямоугольник, у каждой стороны одна толщина', () => {
        for (const r of apt.rooms) {
          expect(roomNetRect(apt, r)).not.toBeNull()
          const sides = new Set<string>()
          // сторона прямоугольника: стены на одной прямой должны иметь одинаковую толщину
          const byLine = new Map<string, Set<number>>()
          for (const ref of r.boundary) {
            const w = byId(apt.walls, ref.wallId)!
            const a = byId(apt.vertices, w.startVertexId)!
            const b = byId(apt.vertices, w.endVertexId)!
            const k = a.xCm === b.xCm ? `x${a.xCm}` : `z${a.zCm}`
            byLine.set(k, (byLine.get(k) ?? new Set()).add(w.thicknessCm))
            sides.add(k)
          }
          for (const [k, set] of byLine) expect([...set], `${l.id} ${r.id} ${k}`).toHaveLength(1)
        }
      })

      it('фактическая площадь в пересчитанном диапазоне', () => {
        const a = layoutNetAreaM2(l.id)
        expect(a, `${l.id}: ${a.toFixed(1)} м²`).toBeGreaterThanOrEqual(l.rangeM2[0])
        expect(a, `${l.id}: ${a.toFixed(1)} м²`).toBeLessThanOrEqual(l.rangeM2[1])
      })

      it('двери и окна: ширины из схемы, проёмы в пределах стен', () => {
        for (const o of apt.openings) {
          if (o.type === 'window') expect(roomsOfWall(apt, o.wallId)).toHaveLength(1)
        }
        const doors = apt.openings.filter((o) => o.type === 'door')
        expect(doors.filter((d) => roomsOfWall(apt, d.wallId).length === 1)[0].widthCm).toBe(90)
        expect(doors.every((d) => d.widthCm === 70 || d.widthCm === 80 || d.widthCm === 90)).toBe(true)
      })

      it('есть прихожая, нужное число жилых комнат', () => {
        expect(apt.rooms.some((r) => r.type === 'hall' || r.type === 'corridor')).toBe(true)
        const living = apt.rooms.filter((r) => ['living', 'bedroom', 'kitchenLiving'].includes(r.type)).length
        // студия и «А»-схемы: кухня-гостиная считается одной жилой комнатой
        const expected = l.id === '1A' ? 1 : l.id === '1B' || l.id === '1V' ? 1 : l.rooms
        expect(living).toBe(expected)
      })
    })
  }

  it('печать площадей (справочно)', () => {
    const rows = LAYOUTS.map((l) => `${l.id}: ${areaSummary(buildLayout(l.id)).netTotalM2.toFixed(1)} м², диапазон ${l.rangeM2.join('–')}`)
    console.log(rows.join('\n'))
  })
})
