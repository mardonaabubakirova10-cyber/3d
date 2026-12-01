import { EPS_CM } from './geometry'
import type { Point } from './types'

// Плоские фигуры для проверок: выпуклые многоугольники и пересечения (SAT). Единицы — см.

export type Poly = Point[]

/** Прямоугольник с центром (cx, cz), повёрнутый как в Three.js: x' = x·cos + z·sin, z' = −x·sin + z·cos. */
export function rectPolygon(cx: number, cz: number, widthCm: number, depthCm: number, angleDeg: number): Poly {
  const a = (angleDeg * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const hw = widthCm / 2
  const hd = depthCm / 2
  return [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([x, z]) => ({ xCm: cx + x * cos + z * sin, zCm: cz - x * sin + z * cos }))
}

const axes = (p: Poly): Point[] =>
  p.map((a, i) => {
    const b = p[(i + 1) % p.length]
    const ex = b.xCm - a.xCm
    const ez = b.zCm - a.zCm
    const len = Math.hypot(ex, ez) || 1
    return { xCm: -ez / len, zCm: ex / len }
  })

const project = (p: Poly, ax: Point): [number, number] => {
  let lo = Infinity
  let hi = -Infinity
  for (const v of p) {
    const d = v.xCm * ax.xCm + v.zCm * ax.zCm
    lo = Math.min(lo, d)
    hi = Math.max(hi, d)
  }
  return [lo, hi]
}

/**
 * Глубина проникновения двух выпуклых многоугольников: минимальное перекрытие по осям разделения.
 * ≤ 0 — фигуры разделены или касаются; > 0 — пересекаются на эту глубину, см.
 */
export function overlapDepth(a: Poly, b: Poly): number {
  let min = Infinity
  for (const ax of [...axes(a), ...axes(b)]) {
    const [a0, a1] = project(a, ax)
    const [b0, b1] = project(b, ax)
    min = Math.min(min, Math.min(a1, b1) - Math.max(a0, b0))
  }
  return min
}

/** Пересечение с учётом допуска: касание и проникновение до 0,01 см допустимы (SPEC §5.6). */
export const polygonsCollide = (a: Poly, b: Poly): boolean => overlapDepth(a, b) > EPS_CM

/** Сектор четверти круга: вершина, направление вдоль створки, направление открывания, радиус (вписанный). */
export function quarterDisc(center: Point, along: Point, toward: Point, radius: number, segments = 24): Poly {
  const step = Math.PI / 2 / segments
  const r = radius / Math.cos(step / 2) // описанный многоугольник: не занижает зону
  const pts: Poly = [center]
  for (let k = 0; k <= segments; k++) {
    const t = k * step
    pts.push({
      xCm: center.xCm + r * (Math.cos(t) * along.xCm + Math.sin(t) * toward.xCm),
      zCm: center.zCm + r * (Math.cos(t) * along.zCm + Math.sin(t) * toward.zCm),
    })
  }
  return pts
}

const orient = (a: Point, b: Point, c: Point) => (b.xCm - a.xCm) * (c.zCm - a.zCm) - (b.zCm - a.zCm) * (c.xCm - a.xCm)

/** Отрезки [p1,p2] и [p3,p4] пересекаются или касаются. */
export function segmentsIntersect(p1: Point, p2: Point, p3: Point, p4: Point): boolean {
  const d1 = orient(p3, p4, p1)
  const d2 = orient(p3, p4, p2)
  const d3 = orient(p1, p2, p3)
  const d4 = orient(p1, p2, p4)
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true
  const on = (a: Point, b: Point, c: Point) =>
    Math.abs(orient(a, b, c)) < 1e-9 &&
    Math.min(a.xCm, b.xCm) <= c.xCm + 1e-9 && c.xCm <= Math.max(a.xCm, b.xCm) + 1e-9 &&
    Math.min(a.zCm, b.zCm) <= c.zCm + 1e-9 && c.zCm <= Math.max(a.zCm, b.zCm) + 1e-9
  return on(p3, p4, p1) || on(p3, p4, p2) || on(p1, p2, p3) || on(p1, p2, p4)
}

/** Самопересечение контура: пересекаются или касаются несоседние стороны. */
export function polygonSelfIntersects(poly: Poly): boolean {
  const n = poly.length
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue
      if (segmentsIntersect(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return true
    }
  }
  return false
}
