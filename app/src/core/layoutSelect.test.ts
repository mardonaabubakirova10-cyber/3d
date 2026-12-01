import { describe, expect, it } from 'vitest'
import { parseAreaInput, rankLayouts } from './layoutSelect'

describe('ввод площади (7.1)', () => {
  it('принимает запятую, точку и подпись м²', () => {
    expect(parseAreaInput('45')).toEqual({ ok: true, value: 45 })
    expect(parseAreaInput(' 45,5 ')).toEqual({ ok: true, value: 45.5 })
    expect(parseAreaInput('45.5 м²')).toEqual({ ok: true, value: 45.5 })
    expect(parseAreaInput('60 кв.м')).toEqual({ ok: true, value: 60 })
  })

  it('отклоняет пустой ввод, текст, минус и значения вне пределов с понятной причиной', () => {
    for (const bad of ['', '   ', 'abc', '-5', '4 5 x', '1e3', '12,3,4']) {
      const r = parseAreaInput(bad)
      expect(r.ok, bad).toBe(false)
      if (!r.ok) expect(r.error.length).toBeGreaterThan(5)
    }
    expect(parseAreaInput('5')).toMatchObject({ ok: false })
    expect(parseAreaInput('500')).toMatchObject({ ok: false })
  })
})

describe('подбор схем (7.3)', () => {
  it('возвращает три схемы выбранной комнатности, подходящая по диапазону — первой', () => {
    const r = rankLayouts(2, 66)
    expect(r).toHaveLength(3)
    expect(r.every((x) => x.layout.rooms === 2)).toBe(true)
    expect(r[0].inRange).toBe(true)
    expect(r[0].layout.rangeM2[0]).toBeLessThanOrEqual(66)
  })

  it('вне всех диапазонов — ближайшая по фактической площади', () => {
    const r = rankLayouts(1, 30)
    expect(r[0].inRange).toBe(false)
    expect(Math.abs(r[0].diffM2)).toBeLessThanOrEqual(Math.abs(r[1].diffM2))
    expect(r[0].layout.id).toBe('1A')
  })

  it('фактическая площадь — не введённая: diff показывает расхождение', () => {
    const [first] = rankLayouts(3, 85)
    expect(first.actualM2).not.toBe(85)
    expect(first.diffM2).toBeCloseTo(first.actualM2 - 85, 6)
  })
})
