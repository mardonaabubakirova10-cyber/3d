// Единицы (SPEC §5). 100 см = 1 единица сцены; преобразование — только на границе сцены.

export const CM_PER_SCENE_UNIT = 100
export const CM2_PER_M2 = 10_000

export const cmToScene = (cm: number): number => cm / CM_PER_SCENE_UNIT
export const sceneToCm = (units: number): number => units * CM_PER_SCENE_UNIT

export const cm2ToM2 = (cm2: number): number => cm2 / CM2_PER_M2
export const m2ToCm2 = (m2: number): number => m2 * CM2_PER_M2

/**
 * Масштаб импортированной модели: считается по ИЗМЕРЕННОМУ размеру, а не по предположению об
 * исходных единицах, поэтому повторное применение к уже нормализованной модели даёт 1 (AC-02).
 */
export function assetScaleFactor(measuredSizeSceneUnits: number, targetSizeCm: number): number {
  if (!(measuredSizeSceneUnits > 0) || !(targetSizeCm > 0)) {
    throw new RangeError('Размеры модели должны быть положительными')
  }
  return cmToScene(targetSizeCm) / measuredSizeSceneUnits
}

/**
 * Ввод целых сантиметров (SPEC §3.2): принимает запятую и точку, округляет до целого.
 * Возвращает null для пустого, нечислового и бесконечного ввода.
 */
export function parseCmInput(text: string): number | null {
  const normalized = text.trim().replace(',', '.')
  if (normalized === '' || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(normalized)) return null
  const value = Number(normalized)
  return Number.isFinite(value) ? Math.round(value) : null
}
