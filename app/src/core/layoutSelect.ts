import { LAYOUTS, layoutNetAreaM2, type LayoutId, type LayoutInfo } from './layouts'

/** Допустимые значения поля «примерная площадь», м² (ввод пользователя, задача 7.1). */
export const AREA_INPUT_MIN_M2 = 20
export const AREA_INPUT_MAX_M2 = 150

export type AreaParse = { ok: true; value: number } | { ok: false; error: string }

/** Разбор ввода площади: принимает запятую или точку, пробелы и необязательную подпись «м²». */
export function parseAreaInput(text: string): AreaParse {
  const cleaned = text.trim().replace(/\s*(м²|м2|кв\.?\s*м\.?|m2)\s*$/i, '').replace(/\s+/g, '').replace(',', '.')
  if (cleaned === '') return { ok: false, error: 'Введите примерную площадь в квадратных метрах, например 45' }
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return { ok: false, error: 'Площадь — число в м², например 45 или 45,5' }
  const value = Number(cleaned)
  if (value < AREA_INPUT_MIN_M2 || value > AREA_INPUT_MAX_M2) {
    return { ok: false, error: `Площадь должна быть от ${AREA_INPUT_MIN_M2} до ${AREA_INPUT_MAX_M2} м²` }
  }
  return { ok: true, value }
}

export interface RankedLayout {
  layout: LayoutInfo
  /** Фактическая сумма чистых площадей схемы, м². */
  actualM2: number
  /** Введённая площадь попадает в диапазон схемы. */
  inRange: boolean
  /** Отклонение фактической площади схемы от введённой, м² (со знаком). */
  diffM2: number
}

/**
 * Подбор схем (задача 7.3): среди схем с нужным числом жилых комнат сначала те, диапазон которых
 * содержит введённую площадь, затем по близости фактической площади. Схемы показываются все три,
 * чтобы пользователь видел и более близкие по составу варианты.
 */
export function rankLayouts(rooms: 1 | 2 | 3, areaM2: number): RankedLayout[] {
  return LAYOUTS.filter((l) => l.rooms === rooms)
    .map((layout) => {
      const actualM2 = layoutNetAreaM2(layout.id)
      return {
        layout,
        actualM2,
        inRange: areaM2 >= layout.rangeM2[0] && areaM2 <= layout.rangeM2[1],
        diffM2: actualM2 - areaM2,
      }
    })
    .sort((a, b) => Number(b.inRange) - Number(a.inRange) || Math.abs(a.diffM2) - Math.abs(b.diffM2))
}

export const isLayoutId = (id: string | null): id is LayoutId => !!id && LAYOUTS.some((l) => l.id === id)
