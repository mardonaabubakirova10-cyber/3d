import { parseAreaInput } from '../core/layoutSelect'
import { buildLayout, type LayoutId } from '../core/layouts'
import { editorStore } from './editorStore'
import { projectStore, selectCanUndo } from './projectStore'

// Переходы стартового сценария (задачи 7.4, 7.5). Состояние шагов живёт в editorStore и не входит в историю.

/** Шаг 1 → 2: проверяет ввод площади; при ошибке возвращает её текст. */
export function goToLayouts(): string | null {
  const parsed = parseAreaInput(editorStore.getState().startAreaText)
  if (!parsed.ok) return parsed.error
  editorStore.getState().setStage('layout')
  return null
}

function loadLayout(id: LayoutId) {
  const apt = buildLayout(id)
  projectStore.getState().load(apt) // история очищается: новая квартира — новая история
  const ed = editorStore.getState()
  ed.setLoadedLayout(id)
  ed.setPendingLayout(null)
  ed.setDraft(null) // от прежней квартиры не остаются перенос и сообщение
  ed.setMessage(null)
  ed.setPlanScope('room')
  ed.setActiveRoom(apt.rooms.find((r) => r.type !== 'hall' && r.type !== 'corridor')?.id ?? apt.rooms[0]?.id ?? null)
  ed.setStage('setup')
}

/**
 * Выбор схемы (SPEC §8): повторный выбор той же схемы продолжает работу с ней; другая схема заменяет
 * квартиру сразу, если правок нет, иначе ждёт подтверждения и очищает историю отмены.
 */
export function chooseLayout(id: LayoutId): void {
  const ed = editorStore.getState()
  if (ed.loadedLayoutId === id) {
    ed.setPendingLayout(null)
    ed.setStage('setup')
    return
  }
  const hasEdits = ed.loadedLayoutId !== null && selectCanUndo(projectStore.getState())
  if (hasEdits) {
    ed.setPendingLayout(id)
    return
  }
  loadLayout(id)
}

export function confirmReplace(): void {
  const id = editorStore.getState().pendingLayoutId
  if (id) loadLayout(id)
}

export function cancelReplace(): void {
  editorStore.getState().setPendingLayout(null)
}
