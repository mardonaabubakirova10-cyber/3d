import { describe, expect, it } from 'vitest'
import { cmToPx, fitView, panBy, pxToCm, viewBoxOf, zoomAt, type PlanView } from './planView'

const bounds = { minX: 0, minZ: 0, maxX: 600, maxZ: 300 }

describe('вид плана (6.2)', () => {
  it('pxToCm обратен cmToPx при любом масштабе и сдвиге', () => {
    const views: PlanView[] = [
      { originXCm: 0, originZCm: 0, pxPerCm: 1 },
      { originXCm: -120, originZCm: 40, pxPerCm: 0.37 },
      { originXCm: 500, originZCm: -90, pxPerCm: 4 },
    ]
    for (const v of views) {
      const p = { xCm: 215.5, zCm: 87 }
      const back = pxToCm(v, cmToPx(v, p))
      expect(back.xCm).toBeCloseTo(p.xCm, 6)
      expect(back.zCm).toBeCloseTo(p.zCm, 6)
    }
  })

  it('одна точка проекта даёт те же координаты при разных масштабах', () => {
    const target = { xCm: 400, zCm: 150 }
    const a = fitView(bounds, 1200, 600)
    const b = fitView(bounds, 480, 320)
    expect(a.pxPerCm).not.toBeCloseTo(b.pxPerCm)
    for (const v of [a, b, zoomAt(a, { x: 300, y: 200 }, 2.5), panBy(b, 70, -33)]) {
      const px = cmToPx(v, target)
      const cm = pxToCm(v, px)
      expect(cm.xCm).toBeCloseTo(target.xCm, 6)
      expect(cm.zCm).toBeCloseTo(target.zCm, 6)
    }
  })

  it('fitView помещает прямоугольник в область по центру', () => {
    const v = fitView(bounds, 1000, 500, 50)
    const tl = cmToPx(v, { xCm: 0, zCm: 0 })
    const br = cmToPx(v, { xCm: 600, zCm: 300 })
    expect(tl.x).toBeGreaterThanOrEqual(50 - 1e-6)
    expect(tl.y).toBeGreaterThanOrEqual(50 - 1e-6)
    expect(br.x).toBeLessThanOrEqual(950 + 1e-6)
    expect(br.y).toBeLessThanOrEqual(450 + 1e-6)
    expect(tl.x + br.x).toBeCloseTo(1000, 6)
    expect(tl.y + br.y).toBeCloseTo(500, 6)
  })

  it('zoomAt держит точку под курсором на месте', () => {
    const v = fitView(bounds, 800, 400)
    const px = { x: 250, y: 130 }
    const before = pxToCm(v, px)
    const after = pxToCm(zoomAt(v, px, 1.7), px)
    expect(after.xCm).toBeCloseTo(before.xCm, 6)
    expect(after.zCm).toBeCloseTo(before.zCm, 6)
  })

  it('масштаб ограничен', () => {
    const v = fitView(bounds, 800, 400)
    expect(zoomAt(v, { x: 0, y: 0 }, 1e6).pxPerCm).toBeLessThanOrEqual(8)
    expect(zoomAt(v, { x: 0, y: 0 }, 1e-6).pxPerCm).toBeGreaterThanOrEqual(0.1)
  })

  it('viewBox: 1 единица = 1 см', () => {
    const v: PlanView = { originXCm: 10, originZCm: 20, pxPerCm: 2 }
    expect(viewBoxOf(v, 800, 400)).toBe('10 20 400 200')
  })

  it('panBy: содержимое следует за указателем', () => {
    const v: PlanView = { originXCm: 0, originZCm: 0, pxPerCm: 2 }
    const p = { xCm: 100, zCm: 50 }
    const moved = panBy(v, 30, -10)
    const a = cmToPx(v, p)
    const b = cmToPx(moved, p)
    expect(b.x - a.x).toBeCloseTo(30, 6)
    expect(b.y - a.y).toBeCloseTo(-10, 6)
  })
})
