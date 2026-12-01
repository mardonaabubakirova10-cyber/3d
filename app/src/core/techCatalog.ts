import { HAVEN_ITEMS, LIGHT_ITEMS, OWN_ITEMS } from './catalog'
import { PILOT_ITEMS } from './pilotCatalog'
import type { CatalogItem } from './types'

/** Тестовые блоки для проверки алгоритмов: показываются только в технической сцене /?tech. */
const tech = (id: string, name: string, widthCm: number, depthCm: number, heightCm: number): CatalogItem => ({
  id, version: 1, name, category: 'tech', roomTypes: [], widthCm, depthCm, heightCm,
  layer: 'item', mount: 'floor', modelUrl: '', previewUrl: '', license: 'own', source: 'технический образец',
})

export const TECH_CATALOG: CatalogItem[] = [
  tech('tech-cube', 'Куб 100×100×100', 100, 100, 100),
  tech('tech-block', 'Блок 200×90×85', 200, 90, 85),
]

/** Каталог, доступный пользователю. */
export const USER_ITEMS: CatalogItem[] = [...PILOT_ITEMS, ...HAVEN_ITEMS, ...OWN_ITEMS, ...LIGHT_ITEMS]
export const ALL_ITEMS: CatalogItem[] = [...TECH_CATALOG, ...USER_ITEMS]
export const techItem = (id: string): CatalogItem | undefined => ALL_ITEMS.find((i) => i.id === id)
