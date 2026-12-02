import { parseProject, serializeProject, type SavedProject } from '../core/projectFile'
import { techItem } from '../core/techCatalog'
import { editorStore } from './editorStore'
import { projectStore } from './projectStore'

// Автосохранение в localStorage и файл проекта. Состояние интерфейса, не входящее в SavedUi
// (камера, выбор, перенос), не сохраняется.

export const AUTOSAVE_KEY = 'interior-planner:autosave'

function currentText(): string | null {
  const ed = editorStore.getState()
  if (ed.loadedLayoutId === null) return null
  return serializeProject(projectStore.getState().history.present, {
    stage: ed.stage,
    startRooms: ed.startRooms,
    startAreaText: ed.startAreaText,
    loadedLayoutId: ed.loadedLayoutId,
    activeRoomId: ed.activeRoomId,
    timeOfDayHours: ed.timeOfDayHours,
    planScope: ed.planScope,
  })
}

/** Переносит сохранённый проект в хранилища; история отмены начинается заново. */
export function applyProject(p: SavedProject): void {
  projectStore.getState().load(p.apartment)
  const ed = editorStore.getState()
  ed.setStartRooms(p.ui.startRooms)
  ed.setStartAreaText(p.ui.startAreaText)
  ed.setLoadedLayout(p.ui.loadedLayoutId)
  ed.setPendingLayout(null)
  ed.setDraft(null)
  ed.setMessage(null)
  ed.setPlanScope(p.ui.planScope)
  ed.setTimeOfDay(p.ui.timeOfDayHours)
  ed.setActiveRoom(p.ui.activeRoomId)
  ed.setStage(p.ui.stage)
}

export type OpenResult = { ok: true } | { ok: false; error: string }

export function openProjectText(text: string): OpenResult {
  const res = parseProject(text, techItem)
  if (!res.ok) return res
  applyProject(res.project)
  return { ok: true }
}

/** Сохранённый ранее проект из браузера, если он есть и читается. */
export function readAutosave(): SavedProject | null {
  try {
    const text = localStorage.getItem(AUTOSAVE_KEY)
    if (!text) return null
    const res = parseProject(text, techItem)
    return res.ok ? res.project : null
  } catch {
    return null
  }
}

export function clearAutosave(): void {
  try {
    localStorage.removeItem(AUTOSAVE_KEY)
  } catch {
    /* хранилище недоступно — сохранения нет */
  }
}

/** Скачивает проект файлом. */
export function downloadProject(): boolean {
  const text = currentText()
  if (text === null) return false
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'kvartira.planner.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

/** Запускает автосохранение (с паузой после последнего изменения). Возвращает функцию остановки. */
export function startAutosave(delayMs = 500): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const save = () => {
    timer = undefined
    const text = currentText()
    if (text === null) return
    try {
      localStorage.setItem(AUTOSAVE_KEY, text)
    } catch {
      /* переполнение или запрет хранилища: работа продолжается без автосохранения */
    }
  }
  const schedule = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = setTimeout(save, delayMs)
  }
  const unsubs = [projectStore.subscribe(schedule), editorStore.subscribe(schedule)]
  return () => {
    unsubs.forEach((u) => u())
    if (timer !== undefined) clearTimeout(timer)
  }
}
