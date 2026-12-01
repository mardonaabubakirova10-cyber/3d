// Перевод JPG-текстур пробных моделей в WebP (задача 13.3). Запуск из папки app: node scripts/textures-to-webp.mjs
// Кодирует установленный Chrome (через Playwright), новых пакетов не нужно. Повторный запуск ничего не делает.
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const ROOT = 'public/models-test'
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
let before = 0
let after = 0

for (const name of readdirSync(ROOT)) {
  const gltfPath = join(ROOT, name, `${name}.gltf`)
  if (!existsSync(gltfPath)) continue
  const json = JSON.parse(readFileSync(gltfPath, 'utf8'))
  const old = []
  for (const [index, image] of (json.images ?? []).entries()) {
    if (!image.uri?.endsWith('.jpg')) continue
    const source = join(ROOT, name, image.uri)
    const jpg = readFileSync(source)
    // карта нормалей чувствительнее к потерям: ей качество выше
    const quality = image.uri.includes('_nor_') ? 0.95 : 0.9
    const base64 = await page.evaluate(async ({ data, quality }) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob(), { colorSpaceConversion: 'none' })
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d').drawImage(bitmap, 0, 0)
      return canvas.toDataURL('image/webp', quality).split(',')[1]
    }, { data: jpg.toString('base64'), quality })
    const webp = Buffer.from(base64, 'base64')
    const uri = image.uri.replace(/\.jpg$/, '.webp')
    writeFileSync(join(ROOT, name, uri), webp)
    old.push(source)
    before += jpg.length
    after += webp.length
    json.images[index] = { ...image, uri, mimeType: 'image/webp' }
    for (const texture of json.textures) {
      if (texture.source !== index) continue
      delete texture.source
      texture.extensions = { ...texture.extensions, EXT_texture_webp: { source: index } }
    }
  }
  if (!old.length) continue
  for (const list of ['extensionsUsed', 'extensionsRequired']) {
    json[list] = [...new Set([...(json[list] ?? []), 'EXT_texture_webp'])]
  }
  writeFileSync(gltfPath, JSON.stringify(json))
  old.forEach((file) => unlinkSync(file))
}
await browser.close()
const mb = (n) => (n / 1024 / 1024).toFixed(2)
console.log(`текстуры JPG → WebP: ${mb(before)} → ${mb(after)} МБ`)
