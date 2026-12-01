// Сжатие геометрии моделей (задача 13.3): EXT_meshopt_compression. Запуск из папки app: node scripts/optimize-models.mjs
// Текстуры не трогаются (уже WebP 1K). Повторный запуск уже сжатые модели пропускает.
// Вершинные float хранятся с 16 битами мантиссы (фильтр EXPONENTIAL) и после распаковки снова float32,
// поэтому «Качественный снимок» и расчёт габаритов работают без изменений.
// Пакет meshoptimizer стоит как зависимость three; в приложении распаковщик идёт вместе с drei.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

const EXT = 'EXT_meshopt_compression'
const BITS = 16
const FLOAT = 5126
const COMPONENT_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }

await MeshoptEncoder.ready
await MeshoptDecoder.ready

function compress(dir, name) {
  const gltfPath = join(dir, `${name}.gltf`)
  const json = JSON.parse(readFileSync(gltfPath, 'utf8'))
  if (json.extensionsUsed?.includes(EXT)) return null
  if (json.buffers.length !== 1) throw new Error(`${name}: ожидается один буфер`)
  // индексы определяются по использованию: target у bufferView в glTF необязателен
  const indexAccessors = new Set(json.meshes.flatMap((m) => m.primitives.map((p) => p.indices)))
  const binPath = join(dir, json.buffers[0].uri)
  const bin = readFileSync(binPath)

  const chunks = []
  let packed = 0
  let fallback = 0
  let maxError = 0
  json.bufferViews = json.bufferViews.map((view, index) => {
    const accessors = json.accessors.filter((a) => a.bufferView === index)
    if (!accessors.length) throw new Error(`${name}: bufferView ${index} без accessor`)
    const source = new Uint8Array(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength))
    const indices = accessors.every((a) => indexAccessors.has(json.accessors.indexOf(a)))
    const size = COMPONENT_BYTES[accessors[0].componentType]
    const parts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessors[0].type]
    const stride = indices ? size : view.byteStride ?? size * parts
    const count = view.byteLength / stride
    // TRIANGLES переставляет вершины внутри троек, поэтому годится, только если вся область — один набор треугольников:
    // выравнивающий пропуск или 32-битные индексы рядом с 16-битными сдвигают тройки и портят сетку
    const triangles = indices && accessors.length === 1 && !accessors[0].byteOffset && accessors[0].count === count && count % 3 === 0
    const mode = indices ? (triangles ? 'TRIANGLES' : 'INDICES') : 'ATTRIBUTES'
    const floats = !indices && accessors.every((a) => a.componentType === FLOAT) && stride % 4 === 0
    if (!Number.isInteger(count) || (!indices && stride % 4 !== 0)) throw new Error(`${name}: bufferView ${index}: шаг ${stride}`)

    const filter = floats ? 'EXPONENTIAL' : 'NONE'
    const input = floats
      ? MeshoptEncoder.encodeFilterExp(new Float32Array(source.buffer, 0, source.byteLength / 4), count, stride, BITS)
      : source
    const encoded = MeshoptEncoder.encodeGltfBuffer(input, count, stride, mode)

    // проверка: распакованное совпадает с исходным (float — в пределах округления мантиссы)
    const decoded = new Uint8Array(count * stride)
    MeshoptDecoder.decodeGltfBuffer(decoded, count, stride, encoded, mode, filter)
    if (floats) {
      const a = new Float32Array(source.buffer, 0, source.byteLength / 4)
      const b = new Float32Array(decoded.buffer)
      for (let i = 0; i < a.length; i++) maxError = Math.max(maxError, Math.abs(a[i] - b[i]) / Math.max(1, Math.abs(a[i])))
    } else if (indices) {
      const View = size === 2 ? Uint16Array : Uint32Array
      const a = new View(source.buffer)
      const b = new View(decoded.buffer)
      // кодек треугольников может циклически переставить вершины: треугольник и его обход те же
      for (let i = 0; i < count; i += mode === 'TRIANGLES' ? 3 : 1) {
        const same = mode === 'TRIANGLES'
          ? [0, 1, 2].some((r) => [0, 1, 2].every((k) => a[i + k] === b[i + ((k + r) % 3)]))
          : a[i] === b[i]
        if (!same) throw new Error(`${name}: индексы не совпали`)
      }
    } else if (!decoded.every((v, i) => v === source[i])) throw new Error(`${name}: атрибуты не совпали`)

    const offset = packed
    chunks.push(encoded, new Uint8Array((4 - (encoded.length % 4)) % 4))
    packed += Math.ceil(encoded.length / 4) * 4
    const fallbackOffset = fallback
    fallback += Math.ceil(view.byteLength / 4) * 4
    return {
      ...view, buffer: 1, byteOffset: fallbackOffset,
      extensions: { [EXT]: { buffer: 0, byteOffset: offset, byteLength: encoded.length, byteStride: stride, count, mode, filter } },
    }
  })
  json.buffers = [{ uri: json.buffers[0].uri, byteLength: packed }, { byteLength: fallback, extensions: { [EXT]: { fallback: true } } }]
  json.extensionsUsed = [...(json.extensionsUsed ?? []), EXT]
  json.extensionsRequired = [...(json.extensionsRequired ?? []), EXT]
  writeFileSync(binPath, Buffer.concat(chunks))
  writeFileSync(gltfPath, JSON.stringify(json))
  return { name, before: bin.length, after: packed, maxError }
}

const done = []
for (const root of ['public/models', 'public/models-test']) {
  for (const name of readdirSync(root)) {
    const result = compress(join(root, name), name)
    if (result) done.push(result)
  }
}
const sum = (key) => done.reduce((s, r) => s + r[key], 0)
const mb = (n) => (n / 1024 / 1024).toFixed(2)
console.log(`сжато моделей: ${done.length}; геометрия ${mb(sum('before'))} → ${mb(sum('after'))} МБ; макс. отклонение float ${Math.max(0, ...done.map((r) => r.maxError)).toExponential(1)}`)
