import { SCHEMA_VERSION, type Apartment, type BoundaryRef, type Opening, type RoomType, type Wall } from './types'

/**
 * Сборщик стартовых схем (задача 7.2). Схема задаётся прямоугольниками помещений по осям стен (см)
 * и списком проёмов; вершины, стены с разбиением в Т-узлах, границы комнат, поверхности и проёмы
 * собираются автоматически в общую модель. Общая стена создаётся один раз.
 */
export interface RoomSpec {
  id: string
  type: RoomType
  name: string
  /** Оси стен: [x0, z0, x1, z1], x0 < x1, z0 < z1; z растёт вниз (как на плане). */
  rect: [number, number, number, number]
}

export type Side = 'N' | 'S' | 'W' | 'E'

export interface DoorSpec {
  /** Дверь между двумя комнатами (общая стена) или входная (вторая — 'out', сторона задаётся side). */
  rooms: [string, string | 'out']
  side?: Side
  /** Координата центра проёма вдоль стены: x для горизонтальной стены, z для вертикальной. */
  at: number
  widthCm: number
  /** Комната, в сторону которой открывается створка. */
  opensInto: string
}

export interface WindowSpec {
  room: string
  side: Side
  at: number
  widthCm: number
  heightCm?: number
  sillCm?: number
}

export interface LayoutSpec {
  rooms: RoomSpec[]
  doors: DoorSpec[]
  windows: WindowSpec[]
}

export const EXTERIOR_WALL_CM = 30
export const INTERIOR_WALL_CM = 10
export const CEILING_CM = 270
export const DOOR_HEIGHT_CM = 210
export const WINDOW_HEIGHT_CM = 140
export const WINDOW_SILL_CM = 90

interface P {
  x: number
  z: number
}

const key = (p: P) => `${p.x},${p.z}`

export function buildApartment(id: string, spec: LayoutSpec): Apartment {
  // вершины: все углы комнат
  const vertexIds = new Map<string, string>()
  const points: P[] = []
  const addPoint = (p: P) => {
    if (!vertexIds.has(key(p))) {
      vertexIds.set(key(p), `v${vertexIds.size + 1}`)
      points.push(p)
    }
  }
  for (const r of spec.rooms) {
    const [x0, z0, x1, z1] = r.rect
    addPoint({ x: x0, z: z0 }); addPoint({ x: x1, z: z0 }); addPoint({ x: x1, z: z1 }); addPoint({ x: x0, z: z1 })
  }

  /** Вершины на отрезке (включая концы), по возрастанию вдоль него. */
  const pointsOnSegment = (a: P, b: P): P[] =>
    points
      .filter((p) => {
        const cross = (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)
        if (cross !== 0) return false
        return p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.z >= Math.min(a.z, b.z) && p.z <= Math.max(a.z, b.z)
      })
      .sort((p, q) => p.x - q.x || p.z - q.z)

  // стены: канонически от меньшей координаты к большей; считаем, сколько комнат использует кусок
  const wallUse = new Map<string, number>()
  const edgesOf = (rect: RoomSpec['rect']): [P, P][] => {
    const [x0, z0, x1, z1] = rect
    return [[{ x: x0, z: z0 }, { x: x1, z: z0 }], [{ x: x1, z: z0 }, { x: x1, z: z1 }], [{ x: x1, z: z1 }, { x: x0, z: z1 }], [{ x: x0, z: z1 }, { x: x0, z: z0 }]]
  }
  const pieceKey = (p: P, q: P) => `${key(p)}|${key(q)}`
  for (const r of spec.rooms) {
    for (const [a, b] of edgesOf(r.rect)) {
      const line = pointsOnSegment(a, b)
      for (let i = 0; i + 1 < line.length; i++) {
        const k = pieceKey(line[i], line[i + 1])
        wallUse.set(k, (wallUse.get(k) ?? 0) + 1)
      }
    }
  }
  const walls: Wall[] = []
  const wallIds = new Map<string, string>()
  const ensureWall = (p: P, q: P): string => {
    const k = pieceKey(p, q)
    let wid = wallIds.get(k)
    if (!wid) {
      wid = `w${wallIds.size + 1}`
      wallIds.set(k, wid)
      walls.push({
        id: wid,
        startVertexId: vertexIds.get(key(p))!,
        endVertexId: vertexIds.get(key(q))!,
        thicknessCm: (wallUse.get(k) ?? 1) > 1 ? INTERIOR_WALL_CM : EXTERIOR_WALL_CM,
      })
    }
    return wid
  }

  const rooms = spec.rooms.map((r) => {
    const boundary: BoundaryRef[] = []
    for (const [a, b] of edgesOf(r.rect)) {
      const line = pointsOnSegment(a, b)
      const forward = a.x < b.x || a.z < b.z // порядок обхода совпадает с канонической ориентацией
      const seq = forward ? line : [...line].reverse()
      for (let i = 0; i + 1 < seq.length; i++) {
        const [p, q] = forward ? [seq[i], seq[i + 1]] : [seq[i + 1], seq[i]]
        boundary.push({ wallId: ensureWall(p, q), reversed: !forward })
      }
    }
    return { id: r.id, type: r.type, name: r.name, boundary, floor: null, ceilingLightOn: true }
  })

  const vertexOf = (vid: string) => points.find((p) => vertexIds.get(key(p)) === vid)!

  /** Находит стену, содержащую отрезок [at − w/2, at + w/2] на линии; возвращает стену и смещение от её начала. */
  const locate = (line: { horizontal: boolean; coord: number }, at: number, width: number) => {
    for (const w of walls) {
      const a = vertexOf(w.startVertexId)
      const b = vertexOf(w.endVertexId)
      const sameLine = line.horizontal ? a.z === line.coord && b.z === line.coord : a.x === line.coord && b.x === line.coord
      if (!sameLine) continue
      const start = line.horizontal ? a.x : a.z
      const end = line.horizontal ? b.x : b.z
      if (at - width / 2 >= start && at + width / 2 <= end) return { wall: w, offsetCm: at - width / 2 - start }
    }
    throw new Error(`Схема ${id}: нет стены под проём (${line.horizontal ? 'z' : 'x'}=${line.coord}, at=${at}, w=${width})`)
  }
  const roomRect = (rid: string) => {
    const r = spec.rooms.find((x) => x.id === rid)
    if (!r) throw new Error(`Схема ${id}: нет комнаты «${rid}»`)
    return r.rect
  }
  const sideLine = (rect: RoomSpec['rect'], side: Side) => {
    const [x0, z0, x1, z1] = rect
    return side === 'N' ? { horizontal: true, coord: z0 } : side === 'S' ? { horizontal: true, coord: z1 } : side === 'W' ? { horizontal: false, coord: x0 } : { horizontal: false, coord: x1 }
  }
  const sharedSide = (a: RoomSpec['rect'], b: RoomSpec['rect']): Side | null => {
    if (a[2] === b[0] && Math.min(a[3], b[3]) > Math.max(a[1], b[1])) return 'E'
    if (a[0] === b[2] && Math.min(a[3], b[3]) > Math.max(a[1], b[1])) return 'W'
    if (a[3] === b[1] && Math.min(a[2], b[2]) > Math.max(a[0], b[0])) return 'S'
    if (a[1] === b[3] && Math.min(a[2], b[2]) > Math.max(a[0], b[0])) return 'N'
    return null
  }

  const openings: Opening[] = []
  spec.doors.forEach((d, i) => {
    const [ra, rb] = d.rooms
    const side = rb === 'out' ? d.side! : sharedSide(roomRect(ra), roomRect(rb))
    if (!side) throw new Error(`Схема ${id}: комнаты «${ra}» и «${rb}» не граничат`)
    const { wall, offsetCm } = locate(sideLine(roomRect(ra), side), d.at, d.widthCm)
    // створка открывается в сторону комнаты opensInto: левая сторона по ходу стены — (u.z, −u.x)
    const a = vertexOf(wall.startVertexId)
    const b = vertexOf(wall.endVertexId)
    const horizontal = a.z === b.z
    const intoRect = roomRect(d.opensInto)
    const c = horizontal ? (intoRect[1] + intoRect[3]) / 2 : (intoRect[0] + intoRect[2]) / 2
    const wallCoord = horizontal ? a.z : a.x
    const dir = Math.sign(c - wallCoord) // направление к комнате по оси, перпендикулярной стене
    const left = horizontal ? -1 : 1 // у стены вдоль +x левая сторона — −z, вдоль +z — +x
    openings.push({
      id: `door-${i + 1}`, type: 'door', wallId: wall.id, offsetCm, widthCm: d.widthCm,
      heightCm: DOOR_HEIGHT_CM, sillCm: 0, hinge: 'start', swing: dir === left ? 'left' : 'right',
    })
  })
  spec.windows.forEach((w, i) => {
    const width = w.widthCm
    const { wall, offsetCm } = locate(sideLine(roomRect(w.room), w.side), w.at, width)
    openings.push({
      id: `window-${i + 1}`, type: 'window', wallId: wall.id, offsetCm, widthCm: width,
      heightCm: w.heightCm ?? WINDOW_HEIGHT_CM, sillCm: w.sillCm ?? WINDOW_SILL_CM,
    })
  })

  const surfaces = rooms.flatMap((r) => r.boundary.map((b) => ({ wallId: b.wallId, roomId: r.id, materialId: null })))

  return {
    id,
    schemaVersion: SCHEMA_VERSION,
    ceilingHeightCm: CEILING_CM,
    vertices: points.map((p) => ({ id: vertexIds.get(key(p))!, xCm: p.x, zCm: p.z })),
    walls,
    rooms,
    openings,
    surfaces,
    furniture: [],
  }
}
