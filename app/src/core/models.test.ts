import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { boundsSize, gltfBounds } from './gltfBounds'
import { USER_ITEMS } from './techCatalog'
import { sceneToCm } from './units'

// 4.3: габариты реальных моделей из самих файлов совпадают с размерами в каталоге (см).
describe('габариты моделей каталога', () => {
  for (const item of USER_ITEMS.filter((i) => i.modelUrl)) {
    it(`${item.name}: размеры файла = размеры каталога (±1 см)`, () => {
      const file = `public${item.modelUrl}`
      const [w, h, d] = boundsSize(gltfBounds(JSON.parse(readFileSync(file, 'utf8')))).map(sceneToCm)
      expect(w).toBeCloseTo(item.widthCm, 0)
      expect(d).toBeCloseTo(item.depthCm, 0)
      expect(h).toBeCloseTo(item.heightCm, 0)
    })
  }
})
