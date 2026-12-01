import { useGLTF } from '@react-three/drei'
import type { RootState } from '@react-three/fiber'
import { techItem } from '../core/techCatalog'
import { editorStore } from '../state/editorStore'

/** Живая сцена для «Качественного снимка»: та же геометрия и та же камера (этап 17). */
export const liveScene: { get: (() => RootState) | null } = { get: null }

/** Повтор загрузки моделей (13.6): сбрасывает кеш неудачных загрузок. */
export function retryModels(): void {
  for (const id of editorStore.getState().modelErrors) {
    const item = techItem(id)
    if (item) useGLTF.clear(item.modelUrl)
  }
  editorStore.getState().retryModels()
}
