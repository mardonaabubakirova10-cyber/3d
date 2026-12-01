import { setFloorCovering } from '../core/floors'
import { byId } from '../core/geometry'
import type { FloorCovering } from '../core/types'
import { projectStore } from './projectStore'

/** Покрытие меняется только если выбрано другое: пустой шаг в истории отмены не нужен. */
export function applyFloor(roomId: string, floor: FloorCovering | null): void {
  const current = byId(projectStore.getState().history.present.rooms, roomId)?.floor
  if (floor?.kind !== current?.kind || floor?.colorId !== current?.colorId) {
    projectStore.getState().tryApply(setFloorCovering(roomId, floor))
  }
}
