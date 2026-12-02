import type { CatalogItem, Collider, RoomType } from './types'

// Каталог помещений (этап 13). Модели Poly Haven (CC0) и собственные простые модели, построенные кодом.
// Размеры моделей из файлов проверяются тестом models.test.ts; источники — ASSETS.md.

/** Корень сайта: «/» локально и «/<репозиторий>/» на GitHub Pages. */
const BASE = import.meta.env.BASE_URL

const LIVING: RoomType[] = ['living', 'kitchenLiving']
const BED: RoomType[] = ['bedroom']
const KITCHEN: RoomType[] = ['kitchen', 'kitchenLiving']
const HALL: RoomType[] = ['hall', 'corridor']
const WET: RoomType[] = ['bathroom', 'toilet', 'bathToilet']
const BATH: RoomType[] = ['bathroom', 'bathToilet']
const EVERY: RoomType[] = [...new Set([...LIVING, ...BED, ...KITCHEN, ...HALL, ...WET])]

const leg = (cxCm: number, czCm: number, size: number, yMaxCm: number): Collider => ({ cxCm, czCm, widthCm: size, depthCm: size, yMinCm: 0, yMaxCm })
const corners = (w: number, d: number, size: number, yMaxCm: number): Collider[] =>
  [-1, 1].flatMap((x) => [-1, 1].map((z) => leg((x * (w - size)) / 2, (z * (d - size)) / 2, size, yMaxCm)))

/** Стол: столешница и четыре ножки — под него можно задвинуть стул (D-05). */
const tableColliders = (w: number, d: number, h: number): Collider[] => [
  { cxCm: 0, czCm: 0, widthCm: w, depthCm: d, yMinCm: h - 6, yMaxCm: h },
  ...corners(w, d, 8, h - 6),
]
/** Стул: сиденье, ножки и спинка со стороны локальной −Z. */
const chairColliders = (w: number, d: number, h: number, seat: number): Collider[] => [
  { cxCm: 0, czCm: 0, widthCm: w, depthCm: d, yMinCm: seat - 8, yMaxCm: seat },
  { cxCm: 0, czCm: -d / 2 + 4, widthCm: w, depthCm: 8, yMinCm: seat, yMaxCm: h },
  ...corners(w, d, 5, seat - 8),
]

const model = (
  id: string, name: string, category: string, widthCm: number, depthCm: number, heightCm: number, roomTypes: RoomType[],
  extra: Partial<CatalogItem> = {},
): CatalogItem => ({
  id, version: 1, name, category, roomTypes, widthCm, depthCm, heightCm, layer: 'item', mount: 'floor',
  modelUrl: `${BASE}models/${id}/${id}.gltf`, previewUrl: `${BASE}previews/${id}.png`,
  license: 'CC0', source: `https://polyhaven.com/a/${id}`, ...extra,
})

const own = (
  id: string, name: string, category: string, widthCm: number, depthCm: number, heightCm: number, roomTypes: RoomType[],
  extra: Partial<CatalogItem> = {},
): CatalogItem => ({
  id, version: 1, name, category, roomTypes, widthCm, depthCm, heightCm, layer: 'item', mount: 'floor',
  modelUrl: '', procedural: id, previewUrl: `${BASE}previews/${id}.png`, license: 'own', source: 'построено кодом (ProceduralModel.tsx)', ...extra,
})

export const HAVEN_ITEMS: CatalogItem[] = [
  model('sofa_03', 'Большой диван', 'sofas', 273, 93, 112, LIVING),
  model('Sofa_01', 'Компактный диван', 'sofas', 157, 66, 80, [...LIVING, ...BED]),
  model('vintage_day_bed', 'Кушетка', 'sofas', 197, 85, 113, [...LIVING, ...BED]),
  model('mid_century_lounge_chair', 'Кресло-лаунж', 'seating', 101, 119, 117, [...LIVING, ...BED]),
  model('Ottoman_01', 'Пуф', 'seating', 88, 62, 62, [...LIVING, ...BED, ...HALL]),
  model('painted_wooden_bench', 'Скамья', 'seating', 116, 50, 89, [...HALL, ...KITCHEN]),
  model('dining_chair_02', 'Стул', 'seating', 43, 58, 97, KITCHEN, { colliders: chairColliders(43, 58, 97, 47) }),
  model('painted_wooden_chair_01', 'Стул деревянный', 'seating', 43, 54, 96, KITCHEN, { colliders: chairColliders(43, 54, 96, 47) }),
  model('bar_chair_round_01', 'Барный стул', 'seating', 48, 49, 75, KITCHEN),
  model('wooden_stool_01', 'Табурет', 'seating', 43, 44, 44, [...KITCHEN, ...HALL, ...WET]),
  model('GothicBed_01', 'Кровать двуспальная', 'beds', 149, 204, 153, BED),
  model('old_bed_frame', 'Кровать односпальная', 'beds', 90, 200, 120, BED),
  model('dining_table', 'Обеденный стол', 'tables', 226, 139, 88, KITCHEN, { colliders: tableColliders(226, 139, 88), surfaceTop: true }),
  model('wooden_table_02', 'Стол кухонный', 'tables', 113, 71, 80, KITCHEN, { colliders: tableColliders(113, 71, 80), surfaceTop: true }),
  model('round_wooden_table_02', 'Стол круглый', 'tables', 80, 80, 75, KITCHEN, { surfaceTop: true }),
  model('side_table_01', 'Приставной столик', 'tables', 55, 45, 55, [...LIVING, ...BED], { surfaceTop: true }),
  model('modern_coffee_table_02', 'Журнальный столик квадратный', 'tables', 120, 120, 37, LIVING, { surfaceTop: true }),
  model('painted_wooden_nightstand', 'Тумба', 'storage', 50, 51, 62, [...BED, ...HALL], { surfaceTop: true }),
  model('ClassicNightstand_01', 'Тумба прикроватная', 'storage', 57, 42, 70, BED, { surfaceTop: true }),
  model('modern_wooden_cabinet', 'Комод-буфет', 'storage', 244, 52, 68, [...LIVING, ...BED, ...KITCHEN], { surfaceTop: true }),
  model('painted_wooden_cabinet', 'Шкаф низкий', 'storage', 119, 62, 118, [...LIVING, ...BED, ...HALL], { surfaceTop: true }),
  model('wooden_bookshelf_worn', 'Книжный шкаф', 'storage', 137, 58, 206, [...LIVING, ...BED, ...HALL]),
  model('ClassicConsole_01', 'Консоль', 'storage', 154, 59, 95, [...HALL, ...LIVING], { surfaceTop: true }),
  model('Television_01', 'Телевизор', 'decor', 60, 47, 46, [...LIVING, ...BED]),
  model('electric_stove', 'Плита', 'decor', 50, 65, 86, KITCHEN),
  model('potted_plant_01', 'Растение в горшке', 'decor', 59, 63, 135, [...LIVING, ...BED, ...HALL, ...WET]),
  model('wicker_basket_01', 'Корзина малая', 'decor', 38, 30, 12, [...HALL, ...WET, ...BED]),
  model('wicker_basket_02', 'Корзина', 'decor', 37, 27, 22, [...HALL, ...WET, ...KITCHEN]),
]

export const OWN_ITEMS: CatalogItem[] = [
  own('toilet', 'Унитаз', 'bathroom', 40, 65, 75, ['toilet', 'bathToilet']),
  own('washbasin', 'Раковина с тумбой', 'bathroom', 60, 50, 85, WET),
  own('bathtub', 'Ванна', 'bathroom', 170, 75, 55, BATH),
  own('shower', 'Душевая кабина', 'bathroom', 90, 90, 200, BATH),
  own('washer', 'Стиральная машина', 'decor', 60, 55, 85, [...BATH, ...KITCHEN, ...HALL]),
  own('hamper', 'Корзина для белья', 'bathroom', 40, 40, 60, WET),
  own('fridge', 'Холодильник', 'decor', 60, 65, 185, KITCHEN),
  own('kitchen_base', 'Кухонный модуль', 'storage', 60, 60, 85, KITCHEN, { surfaceTop: true }),
  own('kitchen_sink', 'Кухонная мойка с тумбой', 'storage', 120, 60, 85, KITCHEN),
  own('wardrobe', 'Шкаф-купе', 'storage', 150, 60, 220, [...BED, ...HALL]),
  own('shoe_rack', 'Обувница', 'storage', 80, 35, 55, HALL, { surfaceTop: true }),
  own('rug', 'Ковёр', 'decor', 200, 140, 1, [...LIVING, ...BED, ...HALL], { layer: 'floorCovering', previewUrl: '' }),
]

/** Светильники и люстры (этапы 21.2, 21.6): собственные простые модели. */
export const LIGHT_ITEMS: CatalogItem[] = [
  own('floor_lamp', 'Торшер', 'light', 45, 45, 165, EVERY, { light: 'lamp', previewUrl: '' }),
  own('table_lamp', 'Настольная лампа', 'light', 30, 30, 45, EVERY, { light: 'lamp', mount: 'surface', previewUrl: '' }),
  own('wall_sconce', 'Настенное бра', 'light', 25, 18, 30, EVERY, { light: 'lamp', mount: 'wall', mountHeightCm: 160, previewUrl: '' }),
  own('chandelier_classic', 'Люстра классическая', 'light', 70, 70, 55, EVERY, { light: 'chandelier', mount: 'ceiling', previewUrl: '' }),
  own('chandelier_round', 'Люстра круглая современная', 'light', 80, 80, 35, EVERY, { light: 'chandelier', mount: 'ceiling', previewUrl: '' }),
  own('chandelier_plafond', 'Люстра-плафон', 'light', 50, 50, 15, EVERY, { light: 'chandelier', mount: 'ceiling', previewUrl: '' }),
]

export const CATEGORY_NAMES: Record<string, string> = {
  sofas: 'Диваны', seating: 'Кресла и стулья', beds: 'Кровати', tables: 'Столы', storage: 'Хранение',
  bathroom: 'Сантехника', decor: 'Техника и декор', light: 'Свет', tech: 'Тестовые блоки',
}
