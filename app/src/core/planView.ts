import type { Point, Rect } from './types'

/**
 * Вид 2D-плана: соответствие между координатами проекта (см) и пикселями области SVG (задача 6.2).
 * Точка проекта (xCm, zCm) попадает в пиксель ((xCm − originXCm) · pxPerCm, (zCm − originZCm) · pxPerCm).
 * Сдвиг и масштаб живут здесь, а не в данных проекта: они не входят в квартиру и историю.
 */
export interface PlanView {
  /** Координата проекта в левом верхнем углу области. */
  originXCm: number
  originZCm: number
  /** Пикселей на сантиметр. */
  pxPerCm: number
}

export const MIN_PX_PER_CM = 0.1
export const MAX_PX_PER_CM = 8

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export const cmToPx = (v: PlanView, p: Point): Point2 => ({
  x: (p.xCm - v.originXCm) * v.pxPerCm,
  y: (p.zCm - v.originZCm) * v.pxPerCm,
})

/** Обратное преобразование: пиксель области → координаты проекта (см). */
export const pxToCm = (v: PlanView, px: Point2): Point => ({
  xCm: v.originXCm + px.x / v.pxPerCm,
  zCm: v.originZCm + px.y / v.pxPerCm,
})

export interface Point2 {
  x: number
  y: number
}

/** Вид, в котором прямоугольник проекта целиком помещается в область с полем в пикселях. */
export function fitView(bounds: Rect, widthPx: number, heightPx: number, marginPx = 70): PlanView {
  const w = Math.max(1, bounds.maxX - bounds.minX)
  const d = Math.max(1, bounds.maxZ - bounds.minZ)
  const availW = Math.max(1, widthPx - 2 * marginPx)
  const availH = Math.max(1, heightPx - 2 * marginPx)
  const pxPerCm = clamp(Math.min(availW / w, availH / d), MIN_PX_PER_CM, MAX_PX_PER_CM)
  const midX = (bounds.minX + bounds.maxX) / 2
  const midZ = (bounds.minZ + bounds.maxZ) / 2
  return {
    pxPerCm,
    originXCm: midX - widthPx / 2 / pxPerCm,
    originZCm: midZ - heightPx / 2 / pxPerCm,
  }
}

/** Масштабирование вокруг пикселя курсора: точка проекта под курсором остаётся на месте. */
export function zoomAt(v: PlanView, px: Point2, factor: number): PlanView {
  const pxPerCm = clamp(v.pxPerCm * factor, MIN_PX_PER_CM, MAX_PX_PER_CM)
  const anchor = pxToCm(v, px)
  return {
    pxPerCm,
    originXCm: anchor.xCm - px.x / pxPerCm,
    originZCm: anchor.zCm - px.y / pxPerCm,
  }
}

/** Сдвиг вида на заданное число пикселей (содержимое следует за указателем). */
export function panBy(v: PlanView, dxPx: number, dyPx: number): PlanView {
  return {
    ...v,
    originXCm: v.originXCm - dxPx / v.pxPerCm,
    originZCm: v.originZCm - dyPx / v.pxPerCm,
  }
}

/** viewBox SVG, соответствующий виду: единица пользовательской системы = 1 см. */
export function viewBoxOf(v: PlanView, widthPx: number, heightPx: number): string {
  return `${v.originXCm} ${v.originZCm} ${widthPx / v.pxPerCm} ${heightPx / v.pxPerCm}`
}
