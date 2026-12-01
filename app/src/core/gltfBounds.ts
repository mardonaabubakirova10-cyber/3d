import { Matrix4, Quaternion, Vector3 } from 'three'

// Габариты glTF по данным файла (min/max атрибута POSITION и преобразования узлов), без загрузки в GPU.
// Результат — в единицах файла (метры по спецификации glTF); пересчёт в см — units.ts.

interface GltfNode { mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }
interface GltfJson {
  scene?: number
  scenes: { nodes: number[] }[]
  nodes: GltfNode[]
  meshes: { primitives: { attributes: { POSITION: number } }[] }[]
  accessors: { min?: number[]; max?: number[] }[]
}

export interface Bounds3 { min: [number, number, number]; max: [number, number, number] }

const nodeMatrix = (n: GltfNode): Matrix4 => {
  if (n.matrix) return new Matrix4().fromArray(n.matrix)
  const t = n.translation ?? [0, 0, 0]
  const r = n.rotation ?? [0, 0, 0, 1]
  const s = n.scale ?? [1, 1, 1]
  return new Matrix4().compose(new Vector3(...t), new Quaternion(...r), new Vector3(...s))
}

export function gltfBounds(json: GltfJson): Bounds3 {
  const min = new Vector3(Infinity, Infinity, Infinity)
  const max = new Vector3(-Infinity, -Infinity, -Infinity)
  const visit = (index: number, parent: Matrix4) => {
    const node = json.nodes[index]
    const world = parent.clone().multiply(nodeMatrix(node))
    if (node.mesh !== undefined) {
      for (const prim of json.meshes[node.mesh].primitives) {
        const acc = json.accessors[prim.attributes.POSITION]
        if (!acc.min || !acc.max) throw new Error('У POSITION нет min/max')
        for (const x of [acc.min[0], acc.max[0]]) for (const y of [acc.min[1], acc.max[1]]) for (const z of [acc.min[2], acc.max[2]]) {
          const p = new Vector3(x, y, z).applyMatrix4(world)
          min.min(p)
          max.max(p)
        }
      }
    }
    node.children?.forEach((c) => visit(c, world))
  }
  json.scenes[json.scene ?? 0].nodes.forEach((n) => visit(n, new Matrix4()))
  return { min: min.toArray() as [number, number, number], max: max.toArray() as [number, number, number] }
}

export const boundsSize = (b: Bounds3): [number, number, number] => [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]]
