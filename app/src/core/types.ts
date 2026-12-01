// Единая модель квартиры. Все линейные размеры — в сантиметрах (SPEC §5, §6).

export interface Point {
  xCm: number
  zCm: number
}

export interface Vertex extends Point {
  id: string
}

export interface Wall {
  id: string
  startVertexId: string
  endVertexId: string
  thicknessCm: number
}

/** Ориентированная ссылка на стену в границе комнаты: reversed — обход от конца к началу. */
export interface BoundaryRef {
  wallId: string
  reversed: boolean
}

export type RoomType =
  | 'living'
  | 'kitchen'
  | 'kitchenLiving'
  | 'bedroom'
  | 'bathroom'
  | 'toilet'
  | 'bathToilet'
  | 'hall'
  | 'corridor'

export type FloorCoveringKind = 'laminate' | 'linoleum' | 'carpet'

export interface FloorCovering {
  kind: FloorCoveringKind
  colorId: string
}

export interface Room {
  id: string
  type: RoomType
  name: string
  /** Упорядоченная замкнутая граница по осям стен. Полигон выводится из геометрии. */
  boundary: BoundaryRef[]
  /** Покрытие пола (D-16); входит в проект и историю. */
  floor: FloorCovering | null
  /** Потолочный светильник комнаты включён (D-11). */
  ceilingLightOn: boolean
}

export type OpeningType = 'door' | 'window'

export interface Opening {
  id: string
  type: OpeningType
  wallId: string
  /** Чистое расстояние от начала стены до ближнего края проёма. */
  offsetCm: number
  widthCm: number
  heightCm: number
  /** Высота подоконника; у двери 0. */
  sillCm: number
  /** Только для двери: сторона петель и сторона открывания относительно направления стены. */
  hinge?: 'start' | 'end'
  swing?: 'left' | 'right'
}

/** Стабильная пара «стена + комната» — адрес внутренней поверхности (SPEC §6). */
export interface WallSurface {
  wallId: string
  roomId: string
  materialId: string | null
}

export type MountKind = 'floor' | 'wall' | 'ceiling' | 'surface'

/** Упрощённый объём для проверок: прямоугольник в локальных осях предмета и интервал высот над опорой. */
export interface Collider {
  cxCm: number
  czCm: number
  widthCm: number
  depthCm: number
  yMinCm: number
  yMaxCm: number
}

export interface CatalogItem {
  id: string
  version: number
  name: string
  category: string
  roomTypes: RoomType[]
  /** Габариты по осям модели, см. */
  widthCm: number
  depthCm: number
  heightCm: number
  /** Слой: обычный предмет или покрытие пола (ковёр). */
  layer: 'item' | 'floorCovering'
  /** Составные коллайдеры; если нет — один объём по габаритам (задача 5.4). */
  colliders?: Collider[]
  mount: MountKind
  /** Настенный предмет: высота установки нижнего края, см. */
  mountHeightCm?: number
  /** На него можно ставить предметы «на столешницу». */
  surfaceTop?: boolean
  /** Собственная модель, построенная кодом. */
  procedural?: string
  /** Светильник: лампа со своей кнопкой или люстра под выключателем комнаты. */
  light?: 'lamp' | 'chandelier'
  modelUrl: string
  previewUrl: string
  license: string
  source: string
}

export interface FurnitureInstance {
  id: string
  catalogItemId: string
  assetVersion: number
  roomId: string
  xCm: number
  zCm: number
  /** Высота опоры над полом: 0 на полу, высота установки на стене, потолок и т. п. */
  elevationCm: number
  angleDeg: number
  variantId: string | null
  /** Для светильников и люстр (D-11, D-14). */
  lightOn: boolean
}

export interface MaterialDefinition {
  id: string
  kind: 'paint' | 'wallpaper' | 'floor'
  name: string
  colorHex?: string
  /** Физический размер одного повтора текстуры, см (SPEC §13). */
  repeatWidthCm?: number
  repeatHeightCm?: number
  source?: string
}

export interface Apartment {
  id: string
  schemaVersion: number
  /** Высота потолка, одна на всю квартиру (D-04). */
  ceilingHeightCm: number
  vertices: Vertex[]
  walls: Wall[]
  rooms: Room[]
  openings: Opening[]
  surfaces: WallSurface[]
  furniture: FurnitureInstance[]
}

export const SCHEMA_VERSION = 1

export interface Rect {
  minX: number
  minZ: number
  maxX: number
  maxZ: number
}
