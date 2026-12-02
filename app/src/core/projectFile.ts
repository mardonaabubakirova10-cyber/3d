import type { CatalogLookup } from './furnitureRules'
import { LAYOUTS, type LayoutId } from './layouts'
import { SCHEMA_VERSION, type Apartment } from './types'
import { validateAll } from './validateAll'

// Файл проекта и автосохранение: JSON с квартирой и настройками интерфейса. Без сервера и аккаунтов.

export const FILE_FORMAT = 'interior-planner'
export const FILE_VERSION = 1

export type SavedStage = 'params' | 'layout' | 'setup' | 'interior'

export interface SavedUi {
  stage: SavedStage
  startRooms: 1 | 2 | 3
  startAreaText: string
  loadedLayoutId: LayoutId
  activeRoomId: string | null
  timeOfDayHours: number
  planScope: 'room' | 'all'
}

export interface SavedProject {
  format: typeof FILE_FORMAT
  version: number
  savedAt: string
  apartment: Apartment
  ui: SavedUi
}

export type ParseResult = { ok: true; project: SavedProject } | { ok: false; error: string }

export function serializeProject(apartment: Apartment, ui: SavedUi, now: Date = new Date()): string {
  const project: SavedProject = { format: FILE_FORMAT, version: FILE_VERSION, savedAt: now.toISOString(), apartment, ui }
  return JSON.stringify(project, null, 2)
}

const STAGES: SavedStage[] = ['params', 'layout', 'setup', 'interior']

/** Разбирает и проверяет файл: любая ошибка даёт понятное сообщение, состояние приложения не меняется. */
export function parseProject(text: string, lookup?: CatalogLookup): ParseResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'Файл повреждён: это не JSON.' }
  }
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'Файл не похож на проект планировщика.' }
  const r = raw as Record<string, unknown>
  if (r.format !== FILE_FORMAT) return { ok: false, error: 'Файл не похож на проект планировщика.' }
  if (typeof r.version !== 'number' || r.version > FILE_VERSION) return { ok: false, error: 'Файл создан более новой версией приложения.' }
  const apt = r.apartment as Apartment | undefined
  if (!apt || typeof apt !== 'object' || apt.schemaVersion !== SCHEMA_VERSION) return { ok: false, error: 'Неподдерживаемая версия данных квартиры.' }
  for (const key of ['vertices', 'walls', 'rooms', 'openings', 'surfaces', 'furniture'] as const) {
    if (!Array.isArray(apt[key])) return { ok: false, error: 'В файле нет данных квартиры.' }
  }
  if (apt.rooms.length === 0) return { ok: false, error: 'В файле нет комнат.' }
  const checked = validateAll(apt, lookup)
  if (!checked.valid) return { ok: false, error: 'Квартира в файле не прошла проверку: ' + checked.issues[0].message }
  const u = (r.ui ?? {}) as Partial<SavedUi>
  // схема нужна экрану настройки; при порче поля берётся из идентификатора квартиры («layout-2A»)
  const known = (id: unknown): id is LayoutId => LAYOUTS.some((l) => l.id === id)
  const fromId = typeof apt.id === 'string' ? apt.id.replace(/^layout-/, '') : ''
  const layout = known(u.loadedLayoutId) ? u.loadedLayoutId : known(fromId) ? fromId : null
  if (!layout) return { ok: false, error: 'В файле не указана исходная схема квартиры.' }
  const roomIds = new Set(apt.rooms.map((x) => x.id))
  const ui: SavedUi = {
    stage: u.stage && STAGES.includes(u.stage) ? u.stage : 'interior',
    startRooms: u.startRooms === 1 || u.startRooms === 3 ? u.startRooms : 2,
    startAreaText: typeof u.startAreaText === 'string' ? u.startAreaText.slice(0, 20) : '',
    loadedLayoutId: layout,
    activeRoomId: u.activeRoomId && roomIds.has(u.activeRoomId) ? u.activeRoomId : apt.rooms[0].id,
    timeOfDayHours: typeof u.timeOfDayHours === 'number' && Number.isFinite(u.timeOfDayHours) ? Math.min(24, Math.max(0, u.timeOfDayHours)) : 12,
    planScope: u.planScope === 'all' ? 'all' : 'room',
  }
  return { ok: true, project: { format: FILE_FORMAT, version: FILE_VERSION, savedAt: typeof r.savedAt === 'string' ? r.savedAt : '', apartment: apt, ui } }
}
