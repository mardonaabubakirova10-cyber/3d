import type { CatalogItem } from './types'

const BASE = import.meta.env.BASE_URL

/** Пробные реальные модели этапа 4 (CC0, Poly Haven), см. ASSETS.md. Не утверждённый ассортимент (D-07). */
const pilot = (
  id: string, name: string, category: string, widthCm: number, depthCm: number, heightCm: number, source: string,
): CatalogItem => ({
  id, version: 1, name, category, roomTypes: ['living', 'kitchenLiving'], widthCm, depthCm, heightCm, layer: 'item', mount: 'floor',
  modelUrl: `${BASE}models-test/${id}/${id}.gltf`, previewUrl: `${BASE}previews/${id}.png`, license: 'CC0', source,
})

// Габариты — по данным файлов (проверяются тестом models.test.ts), округлены до целых см.
export const PILOT_ITEMS: CatalogItem[] = [
  pilot('sofa_02', 'Диван', 'seating', 181, 82, 71, 'https://polyhaven.com/a/sofa_02'),
  pilot('modern_coffee_table_01', 'Журнальный столик', 'tables', 60, 120, 39, 'https://polyhaven.com/a/modern_coffee_table_01'),
  pilot('modern_arm_chair_01', 'Кресло', 'seating', 82, 99, 102, 'https://polyhaven.com/a/modern_arm_chair_01'),
]
