import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import type { CatalogLookup } from '../core/furnitureRules'
import { techItem } from '../core/techCatalog'
import { proposeChange, type ChangeRecipe, type ExtraValidator } from '../core/change'
import { canRedo, canUndo, commit, createHistory, redo, undo, type History } from '../core/history'
import type { Apartment } from '../core/types'
import type { ValidationIssue } from '../core/validate'

// Данные проекта (квартира, мебель, отделка) — отдельно от выбора, камеры и времени суток
// (editorStore). Только это состояние входит в историю отмены (SPEC §4, D-12).

export interface ApplyResult {
  ok: boolean
  issues: ValidationIssue[]
}

export interface ProjectState {
  history: History<Apartment>
  /** Атомарно применяет изменение: при любой ошибке проверки состояние не меняется. */
  tryApply: (recipe: ChangeRecipe, extra?: ExtraValidator[]) => ApplyResult
  undo: () => void
  redo: () => void
  /** Загрузка новой квартиры (выбор схемы): история очищается. */
  load: (apartment: Apartment) => void
}

export function createProjectStore(initial: Apartment, lookup?: CatalogLookup) {
  return createStore<ProjectState>()((set, get) => ({
    history: createHistory(initial),
    tryApply: (recipe, extra = []) => {
      const current = get().history.present
      const proposal = proposeChange(current, recipe, lookup)
      const issues = [...proposal.issues]
      if (proposal.ok) for (const check of extra) issues.push(...check(proposal.candidate, current))
      if (issues.length > 0) return { ok: false, issues }
      set({ history: commit(get().history, proposal.candidate) })
      return { ok: true, issues: [] }
    },
    undo: () => set({ history: undo(get().history) }),
    redo: () => set({ history: redo(get().history) }),
    load: (apartment) => set({ history: createHistory(apartment) }),
  }))
}

export const projectStore = createProjectStore(
  {
    id: 'empty',
    schemaVersion: 1,
    ceilingHeightCm: 270,
    vertices: [],
    walls: [],
    rooms: [],
    openings: [],
    surfaces: [],
    furniture: [],
  },
  techItem,
)

export const useProject = <T,>(selector: (s: ProjectState) => T): T => useStore(projectStore, selector)
export const selectApartment = (s: ProjectState): Apartment => s.history.present
export const selectCanUndo = (s: ProjectState): boolean => canUndo(s.history)
export const selectCanRedo = (s: ProjectState): boolean => canRedo(s.history)
