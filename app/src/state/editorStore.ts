import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import type { LayoutId } from '../core/layouts'

// Состояние интерфейса: не входит в проект и в историю отмены (SPEC §4, D-12).

export type Stage = 'params' | 'layout' | 'setup' | 'interior'

/** Временный кандидат переноса: в проект и историю не попадает. */
export interface Draft {
  /** null — новый предмет, который тянут из каталога. */
  instanceId: string | null
  catalogItemId: string
  roomId: string
  mode: 'move' | 'rotate'
  /** Указатель вне видов: отпускание ничего не меняет. */
  outside: boolean
  xCm: number
  zCm: number
  angleDeg: number
  elevationCm: number
  grabDxCm: number
  grabDzCm: number
  valid: boolean
  reason: string | null
}

export interface EditorState {
  draft: Draft | null
  /** Последнее сообщение пользователю (например, причина запрета). */
  message: string | null
  setDraft: (draft: Draft | null) => void
  setMessage: (message: string | null) => void
  stage: Stage
  activeRoomId: string | null
  selectedIds: string[]
  camera: { azimuthDeg: number; polarDeg: number; distanceCm: number }
  /** Выбранная сторона стены активной комнаты (этап 12). */
  selectedWallSurface: string | null
  selectSurface: (wallId: string | null) => void
  /** Открыта панель «Пол» активной комнаты (этап 23). */
  floorPanel: boolean
  setFloorPanel: (open: boolean) => void
  /** План интерьера: крупно комната или вся квартира (SPEC §10.1). */
  planScope: 'room' | 'all'
  setPlanScope: (scope: 'room' | 'all') => void
  /** Режим «Прогулка» (D-17): вид, а не часть проекта. */
  walking: boolean
  setWalking: (walking: boolean) => void
  /** Модели, которые не удалось загрузить; номер попытки заставляет загрузить заново (13.6). */
  modelErrors: string[]
  modelAttempt: number
  setModelError: (itemId: string) => void
  retryModels: () => void
  /** Час 0–24 (D-12). Не часть проекта. */
  timeOfDayHours: number
  /** Стартовый сценарий (SPEC §8): параметры и выбор схемы; возврат между шагами их не теряет. */
  startRooms: 1 | 2 | 3
  startAreaText: string
  /** Схема, загруженная в проект сейчас. */
  loadedLayoutId: LayoutId | null
  /** Другая схема ждёт подтверждения замены (есть правки). */
  pendingLayoutId: LayoutId | null
  setStartRooms: (rooms: 1 | 2 | 3) => void
  setStartAreaText: (text: string) => void
  setLoadedLayout: (id: LayoutId | null) => void
  setPendingLayout: (id: LayoutId | null) => void
  setStage: (stage: Stage) => void
  /** Дверь, через которую вошли в активную комнату: с её стороны ставится камера. */
  entryOpeningId: string | null
  setActiveRoom: (roomId: string | null, entryOpeningId?: string | null) => void
  select: (ids: string[]) => void
  setTimeOfDay: (hours: number) => void
}

export function createEditorStore() {
  return createStore<EditorState>()((set) => ({
    draft: null,
    message: null,
    setDraft: (draft) => set({ draft }),
    setMessage: (message) => set({ message }),
    stage: 'params',
    activeRoomId: null,
    selectedIds: [],
    camera: { azimuthDeg: 45, polarDeg: 55, distanceCm: 600 },
    selectedWallSurface: null,
    selectSurface: (wallId) => set((s) => ({ selectedWallSurface: wallId, floorPanel: false, selectedIds: wallId ? [] : s.selectedIds })),
    floorPanel: false,
    setFloorPanel: (floorPanel) => set((s) => ({ floorPanel, selectedWallSurface: floorPanel ? null : s.selectedWallSurface })),
    planScope: 'room',
    setPlanScope: (planScope) => set({ planScope }),
    walking: false,
    setWalking: (walking) => set({ walking }),
    modelErrors: [],
    modelAttempt: 0,
    setModelError: (id) => set((s) => (s.modelErrors.includes(id) ? s : { modelErrors: [...s.modelErrors, id] })),
    retryModels: () => set((s) => ({ modelErrors: [], modelAttempt: s.modelAttempt + 1, message: null })),
    timeOfDayHours: 12,
    startRooms: 2,
    startAreaText: '',
    loadedLayoutId: null,
    pendingLayoutId: null,
    setStartRooms: (startRooms) => set({ startRooms }),
    setStartAreaText: (startAreaText) => set({ startAreaText }),
    setLoadedLayout: (loadedLayoutId) => set({ loadedLayoutId }),
    setPendingLayout: (pendingLayoutId) => set({ pendingLayoutId }),
    setStage: (stage) => set({ stage, walking: false }),
    // Смена комнаты сбрасывает выбор (SPEC §14).
    entryOpeningId: null,
    setActiveRoom: (activeRoomId, entryOpeningId = null) => set({ activeRoomId, entryOpeningId, selectedIds: [], selectedWallSurface: null }),
    select: (selectedIds) => set((s) => ({ selectedIds, selectedWallSurface: selectedIds.length ? null : s.selectedWallSurface })),
    setTimeOfDay: (hours) => set({ timeOfDayHours: Number.isFinite(hours) ? Math.min(24, Math.max(0, hours)) : 12 }),
  }))
}

export const editorStore = createEditorStore()
export const useEditor = <T,>(selector: (s: EditorState) => T): T => useStore(editorStore, selector)
