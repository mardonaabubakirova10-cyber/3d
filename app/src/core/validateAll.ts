import type { Apartment } from './types'
import { validateFurniture, type CatalogLookup } from './furnitureRules'
import { validateGeometryRules } from './rules'
import { validateApartment, type ValidationResult } from './validate'

/**
 * Полная проверка квартиры: целостность → геометрические правила → мебель (в таком порядке,
 * чтобы поздние проверки не сыпали производными ошибками при битой геометрии).
 */
export function validateAll(apt: Apartment, lookup?: CatalogLookup): ValidationResult {
  let issues = validateApartment(apt).issues
  if (issues.length === 0) issues = validateGeometryRules(apt)
  if (issues.length === 0) issues = validateFurniture(apt, lookup)
  return { valid: issues.length === 0, issues }
}
