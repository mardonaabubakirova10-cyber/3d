import type { Apartment } from './types'
import type { CatalogLookup } from './furnitureRules'
import { validateAll } from './validateAll'
import type { ValidationIssue } from './validate'

/** Рецепт изменения: меняет переданную копию. Исходную квартиру не трогает (SPEC §9). */
export type ChangeRecipe = (draft: Apartment) => void

export interface Proposal {
  ok: boolean
  /** Кандидат всегда построен на копии; применяется целиком или не применяется. */
  candidate: Apartment
  issues: ValidationIssue[]
}

/** Предложение изменения: копия → рецепт → проверка. Ничего не применяет. */
export function proposeChange(current: Apartment, recipe: ChangeRecipe, lookup?: CatalogLookup): Proposal {
  const candidate = structuredClone(current)
  try {
    recipe(candidate)
  } catch (error) {
    return {
      ok: false,
      candidate: current,
      issues: [{ code: 'recipe-error', message: error instanceof Error ? error.message : 'Ошибка изменения', objectIds: [] }],
    }
  }
  const { valid, issues } = validateAll(candidate, lookup)
  return { ok: valid, candidate, issues }
}

/** Дополнительные проверки (мебель, проёмы, скрытые комнаты) подключаются на этапах 5, 15. */
export type ExtraValidator = (candidate: Apartment, current: Apartment) => ValidationIssue[]
