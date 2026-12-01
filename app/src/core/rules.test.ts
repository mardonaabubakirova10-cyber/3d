import { describe, expect, it } from 'vitest'
import { makeTwoRoomApartment } from './fixtures'
import { checkPlacement, type Placement } from './furnitureRules'
import { areaSummary } from './geometry'
import { passageGraph, validateEntrance, validateGeometryRules } from './rules'
import { overlapDepth, polygonSelfIntersects, rectPolygon } from './shapes'
import type { Apartment, CatalogItem, Collider } from './types'
import { validateAll } from './validateAll'

const codes = (apt: Apartment) => validateAll(apt).issues.map((i) => i.code)
const edit = (fn: (a: Apartment) => void): Apartment => {
  const a = makeTwoRoomApartment()
  fn(a)
  return a
}

describe('5.1 контуры и наложения', () => {
  it('допустимая квартира проходит все проверки', () => {
    expect(validateAll(makeTwoRoomApartment())).toEqual({ valid: true, issues: [] })
  })
  it('самопересечение («бантик») обнаруживается, обычный прямоугольник — нет', () => {
    const p = (x: number, z: number) => ({ xCm: x, zCm: z })
    expect(polygonSelfIntersects([p(0, 0), p(10, 10), p(10, 0), p(0, 10)])).toBe(true)
    expect(polygonSelfIntersects([p(0, 0), p(10, 0), p(10, 10), p(0, 10)])).toBe(false)
  })
  it('разорванная граница комнаты недопустима', () => {
    expect(codes(edit((a) => a.rooms[0].boundary.splice(1, 1)))).toContain('room-boundary')
  })
  it('нулевая площадь и вырожденная стена недопустимы', () => {
    expect(codes(edit((a) => void (a.vertices[1].xCm = 0))).length).toBeGreaterThan(0)
  })
  it('наложение помещений: копия комнаты на тех же стенах', () => {
    const a = edit((x) => x.rooms.push({ ...structuredClone(x.rooms[0]), id: 'room-dup', name: 'Дубль' }))
    const c = codes(a)
    expect(c).toContain('rooms-overlap')
    expect(c.length).toBeGreaterThan(0)
  })
  it('соседние комнаты, касающиеся по общей стене, не считаются наложенными', () => {
    expect(validateGeometryRules(makeTwoRoomApartment()).map((i) => i.code)).not.toContain('rooms-overlap')
  })
})

describe('5.2 согласованность общей стены', () => {
  it('сдвиг общей перегородки целиком меняет обе комнаты без щели; сумма чистых площадей сохраняется', () => {
    const before = areaSummary(makeTwoRoomApartment()).netTotalM2
    const a = edit((x) => {
      x.vertices.find((v) => v.id === 'v2')!.xCm = 450
      x.vertices.find((v) => v.id === 'v5')!.xCm = 450
    })
    expect(validateAll(a).valid).toBe(true)
    const s = areaSummary(a)
    expect(s.netTotalM2).toBeCloseTo(before, 6)
    expect(s.rooms[0].netM2).toBeGreaterThan(areaSummary(makeTwoRoomApartment()).rooms[0].netM2)
  })
  it('сдвиг только одного конца перегородки ломает прямоугольность и отклоняется', () => {
    const a = edit((x) => void (x.vertices.find((v) => v.id === 'v2')!.xCm = 450))
    expect(codes(a)).toContain('room-shape')
  })
  it('вторая стена на той же линии — двойная стена', () => {
    const a = edit((x) => x.walls.push({ id: 'w-dup', startVertexId: 'v2', endVertexId: 'v5', thicknessCm: 10 }))
    const c = validateGeometryRules(a).map((i) => i.code)
    expect(c).toContain('double-wall')
    expect(c).toContain('orphan-wall')
  })
  it('вершина внутри стены без разбиения', () => {
    const a = edit((x) => x.vertices.push({ id: 'v7', xCm: 400, zCm: 150 }))
    expect(validateGeometryRules(a).map((i) => i.code)).toContain('wall-unsplit')
  })
  it('обе комнаты по одну сторону общей стены', () => {
    const a = edit((x) => x.rooms.push({ ...structuredClone(x.rooms[0]), id: 'room-dup', name: 'Дубль' }))
    expect(validateGeometryRules(a).map((i) => i.code)).toContain('wall-same-side')
  })
})

describe('5.3 проёмы и граф проходов (AC-04, AC-10)', () => {
  it('пересекающиеся двери на одной стене — запрет', () => {
    const a = edit((x) => x.openings.push({ id: 'd2', type: 'door', wallId: 'w-shared', offsetCm: 150, widthCm: 80, heightCm: 210, sillCm: 0, hinge: 'start', swing: 'left' }))
    expect(codes(a)).toContain('opening-overlap')
  })
  it('дверь рядом с дверью без перекрытия допустима, касание — тоже', () => {
    const a = edit((x) => x.openings.push({ id: 'd2', type: 'door', wallId: 'w-shared', offsetCm: 180, widthCm: 60, heightCm: 210, sillCm: 0, hinge: 'start', swing: 'left' }))
    expect(codes(a)).not.toContain('opening-overlap')
  })
  it('окно над дверью по высоте не пересекается', () => {
    const a = edit((x) => x.openings.push({ id: 'w1', type: 'window', wallId: 'w-a-left', offsetCm: 60, widthCm: 120, heightCm: 100, sillCm: 90 }))
    expect(validateAll(a).valid).toBe(true)
  })
  it('окно во внутренней стене запрещено', () => {
    const a = edit((x) => x.openings.push({ id: 'w1', type: 'window', wallId: 'w-shared', offsetCm: 220, widthCm: 50, heightCm: 100, sillCm: 90 }))
    expect(codes(a)).toContain('window-interior')
  })
  it('проём в углу (внутрь соседней стены) запрещён; у самого края — допустим', () => {
    const bad = edit((x) => void (x.openings[0].offsetCm = 5))
    expect(codes(bad)).toContain('opening-corner')
    const edge = edit((x) => void (x.openings[0].offsetCm = 15)) // чистый край стены
    expect(codes(edge)).not.toContain('opening-corner')
    const tooFar = edit((x) => void (x.openings[0].offsetCm = 285 - 80 + 0.5))
    expect(codes(tooFar)).toContain('opening-corner')
  })
  it('проём выше потолка и за пределами стены — запрет', () => {
    expect(codes(edit((x) => void (x.openings[0].heightCm = 260, x.ceilingHeightCm = 240)))).toContain('opening-height')
    expect(codes(edit((x) => void (x.openings[0].offsetCm = 250)))).toContain('opening-bounds')
  })
  it('граф проходов: дверь связывает комнаты; без двери комната недостижима', () => {
    expect(passageGraph(makeTwoRoomApartment()).edges).toHaveLength(1)
    expect(codes(edit((x) => void (x.openings = [])))).toContain('rooms-disconnected')
  })
  it('входная дверь — на стене одной комнаты; без неё квартира не принята как жилая', () => {
    expect(validateEntrance(makeTwoRoomApartment()).map((i) => i.code)).toContain('no-entrance')
    const a = edit((x) => x.openings.push({ id: 'door-in', type: 'door', wallId: 'w-b-right', offsetCm: 100, widthCm: 90, heightCm: 210, sillCm: 0, hinge: 'start', swing: 'left' }))
    expect(passageGraph(a).entrances).toEqual([{ openingId: 'door-in', roomId: 'room-b' }])
    expect(validateEntrance(a)).toEqual([])
    expect(validateAll(a).valid).toBe(true)
  })
})

// --- мебель ---

const item = (id: string, w: number, d: number, h: number, extra: Partial<CatalogItem> = {}): CatalogItem => ({
  id, version: 1, name: id, category: 't', roomTypes: [], widthCm: w, depthCm: d, heightCm: h, layer: 'item', mount: 'floor',
  modelUrl: '', previewUrl: '', license: 'own', source: 'test', ...extra,
})
const col = (cxCm: number, czCm: number, widthCm: number, depthCm: number, yMinCm: number, yMaxCm: number): Collider => ({ cxCm, czCm, widthCm, depthCm, yMinCm, yMaxCm })

const cube = item('cube', 100, 100, 100)
const rug = item('rug', 200, 150, 1, { layer: 'floorCovering', colliders: [col(0, 0, 200, 150, 0, 1)] })
const table = item('table', 160, 80, 76, {
  colliders: [
    col(0, 0, 160, 80, 72, 76),
    ...[[-75, -35], [75, -35], [-75, 35], [75, 35]].map(([x, z]) => col(x, z, 6, 6, 0, 72)),
  ],
})
const chair = item('chair', 40, 40, 90, {
  colliders: [
    col(0, 0, 40, 40, 45, 48),
    ...[[-16, -16], [16, -16], [-16, 16], [16, 16]].map(([x, z]) => col(x, z, 4, 4, 0, 45)),
    col(0, -18, 40, 4, 48, 90),
  ],
})
const dresser = item('dresser', 100, 40, 80)
const shelf = item('shelf', 80, 25, 30, { mount: 'wall' })
const catalog = new Map([cube, rug, table, chair, dresser, shelf].map((i) => [i.id, i]))
const lookup = (id: string) => catalog.get(id)

const put = (apt: Apartment, id: string, itemId: string, x: number, z: number, angle = 0, elev = 0, roomId = 'room-a') => {
  apt.furniture.push({ id, catalogItemId: itemId, assetVersion: 1, roomId, xCm: x, zCm: z, elevationCm: elev, angleDeg: angle, variantId: null, lightOn: false })
}
const check = (apt: Apartment, itemId: string, x: number, z: number, angle = 0, elev = 0, roomId = 'room-a') => {
  const p: Placement = { item: catalog.get(itemId)!, roomId, xCm: x, zCm: z, angleDeg: angle, elevationCm: elev }
  return checkPlacement(apt, p, lookup)
}

describe('5.4 коллайдеры и принадлежность комнате', () => {
  const apt = makeTwoRoomApartment()
  it('предмет внутри — допустим', () => expect(check(apt, 'cube', 200, 150).valid).toBe(true))
  it('центр внутри, но угол после поворота выступает — запрет', () => {
    expect(check(apt, 'cube', 66, 66, 0).valid).toBe(true)
    expect(check(apt, 'cube', 66, 66, 45)).toMatchObject({ valid: false, code: 'out-of-room', reason: 'Предмет выходит за стену' })
  })
  it('два предмета пересекаются — запрет с указанием второго', () => {
    const a = makeTwoRoomApartment()
    put(a, 'f1', 'cube', 200, 150)
    const r = check(a, 'cube', 250, 150)
    expect(r).toMatchObject({ valid: false, code: 'collision', objectIds: ['f1'] })
    expect(r.reason).toContain('cube')
  })
  it('предметы на разной высоте на одном месте допустимы (настенная полка над комодом)', () => {
    const a = makeTwoRoomApartment()
    put(a, 'f1', 'dresser', 200, 35) // комод у верхней стены, высота 0–80
    // полка у той же стены на высоте 120–150: планы пересекаются, высоты нет
    expect(check(a, 'shelf', 200, 15 + 25 / 2, 0, 120).valid).toBe(true)
    // на высоте 60 она пересекает комод и по высоте
    expect(check(a, 'shelf', 200, 15 + 25 / 2, 0, 60)).toMatchObject({ valid: false, code: 'collision' })
  })
  it('несуществующая комната и NaN отклоняются', () => {
    expect(check(apt, 'cube', 200, 150, 0, 0, 'нет').code).toBe('no-room')
    expect(check(apt, 'cube', NaN, 150).code).toBe('data')
  })
  it('validateAll находит конфликт мебели в скрытой комнате при изменении геометрии (AC-09)', () => {
    const a = makeTwoRoomApartment()
    put(a, 'f1', 'cube', 520, 220, 0, 0, 'room-b') // у правой стороны коридора B: x 470–570 из 405–585, вне сектора двери
    expect(validateAll(a, lookup).valid).toBe(true)
    // сдвиг общей перегородки вправо: B сужается до 90 см (x 495–585) → куб шириной 100 не помещается
    a.vertices.find((v) => v.id === 'v2')!.xCm = 490
    a.vertices.find((v) => v.id === 'v5')!.xCm = 490
    a.openings[0].offsetCm = 100
    const r = validateAll(a, lookup)
    expect(r.valid).toBe(false)
    expect(r.issues[0]).toMatchObject({ code: 'out-of-room', objectIds: ['f1'] })
  })
})

describe('5.5 исключения и зоны (D-05, D-06)', () => {
  it('стул под столом: сиденье под столешницей допустимо', () => {
    const a = makeTwoRoomApartment()
    put(a, 't', 'table', 200, 150)
    // спинка снаружи столешницы (z < 110), сиденье заходит под неё, ножки не задевают
    expect(check(a, 'chair', 200, 126, 0).valid).toBe(true)
  })
  it('стул со спинкой сквозь столешницу — запрет', () => {
    const a = makeTwoRoomApartment()
    put(a, 't', 'table', 200, 150)
    expect(check(a, 'chair', 200, 140, 0)).toMatchObject({ valid: false, code: 'collision', objectIds: ['t'] })
  })
  it('стул, задевающий ножку стола, — запрет', () => {
    const a = makeTwoRoomApartment()
    put(a, 't', 'table', 200, 150)
    // ножка стола в (125,115); ножка стула в локальной (-16,-16)
    expect(check(a, 'chair', 125 + 16, 115 + 16 + 12, 0).valid).toBe(false)
  })
  it('ковёр под диваном и под столом допустим; ковёр поверх ковра — нет', () => {
    const a = makeTwoRoomApartment()
    put(a, 'r1', 'rug', 200, 150)
    expect(check(a, 'cube', 200, 150).valid).toBe(true)
    expect(check(a, 'rug', 240, 150)).toMatchObject({ valid: false, code: 'collision' })
  })
  it('мебель под окном допустима; настенная полка на окне — запрет', () => {
    const a = edit((x) => x.openings.push({ id: 'w1', type: 'window', wallId: 'w-a-left', offsetCm: 60, widthCm: 120, heightCm: 100, sillCm: 90 }))
    expect(check(a, 'dresser', 15 + 20, 150, 90).valid).toBe(true) // комод вплотную к стене с окном
    // полка на левой стене (лицом +X, угол 90°) на высоте окна
    expect(check(a, 'shelf', 15 + 25 / 2, 120, 90, 100)).toMatchObject({ valid: false, code: 'wall-opening' })
    expect(check(a, 'shelf', 15 + 25 / 2, 120, 90, 200).valid).toBe(true)
  })
  it('настенный предмет должен прилегать к стене задней стороной и смотреть в комнату', () => {
    const a = makeTwoRoomApartment()
    expect(check(a, 'shelf', 200, 15 + 25 / 2, 0, 120).valid).toBe(true)
    expect(check(a, 'shelf', 200, 100, 0, 120)).toMatchObject({ valid: false, code: 'support' })
    expect(check(a, 'shelf', 200, 15 + 25 / 2, 180, 120)).toMatchObject({ valid: false, code: 'support' })
  })
  it('напольный предмет не может «висеть», потолочный — стоять', () => {
    const a = makeTwoRoomApartment()
    expect(check(a, 'cube', 200, 150, 0, 30)).toMatchObject({ valid: false, code: 'support' })
  })
  it('дверная зона: 30 см перед проёмом со стороны комнаты A', () => {
    const a = makeTwoRoomApartment()
    // общая стена x=400, внутренний край A x=395; зона начинается с x=365
    expect(check(a, 'cube', 300, 140).valid).toBe(true) // 250–350
    expect(check(a, 'cube', 320, 140)).toMatchObject({ valid: false, code: 'door-zone' }) // 270–370
  })
  it('сектор открывания: в комнате, куда открывается дверь, мебель запрещена; в стороне — допустима', () => {
    const a = makeTwoRoomApartment() // дверь открывается в B (hinge start, swing left)
    expect(check(a, 'cube', 460, 150, 0, 0, 'room-b')).toMatchObject({ valid: false, code: 'door-zone' })
    expect(check(a, 'cube', 535, 150, 0, 0, 'room-b').valid).toBe(true)
    const flipped = edit((x) => void (x.openings[0].swing = 'right'))
    expect(check(flipped, 'cube', 500, 150, 0, 0, 'room-b').valid).toBe(true) // сектор ушёл в A, B свободна за 30 см зоной
    expect(check(flipped, 'cube', 330, 150).valid).toBe(false)
  })
  it('ковёр может лежать в зоне двери', () => {
    const a = makeTwoRoomApartment()
    expect(check(a, 'rug', 295, 150).valid).toBe(true) // 195–395 вплотную к стене с дверью
  })
  it('ширина проходов между предметами не проверяется', () => {
    const a = makeTwoRoomApartment()
    put(a, 'f1', 'cube', 100, 150)
    expect(check(a, 'cube', 201, 150).valid).toBe(true) // щель 1 см
  })
})

describe('5.6 допуск, касание, округление', () => {
  const apt = makeTwoRoomApartment()
  it('касание стены без проникновения допустимо; проникновение > 0,01 см — нет', () => {
    expect(check(apt, 'cube', 65, 150).valid).toBe(true) // левая грань ровно на 15
    expect(check(apt, 'cube', 65 - 0.005, 150).valid).toBe(true) // в пределах допуска
    expect(check(apt, 'cube', 65 - 0.02, 150).valid).toBe(false)
  })
  it('касание двух предметов допустимо; проникновение > 0,01 см — запрет', () => {
    const a = makeTwoRoomApartment()
    put(a, 'f1', 'cube', 100, 150)
    expect(check(a, 'cube', 200, 150).valid).toBe(true)
    expect(check(a, 'cube', 200 - 0.005, 150).valid).toBe(true)
    expect(check(a, 'cube', 200 - 0.02, 150).valid).toBe(false)
  })
  it('дробные значения не округляются при проверке (округляются только подписи)', () => {
    expect(check(apt, 'cube', 65.004, 150).valid).toBe(true)
    expect(check(apt, 'cube', 345, 235).valid).toBe(true) // касается правой и нижней стен
    expect(check(apt, 'cube', 345.004, 235).valid).toBe(true)
    expect(check(apt, 'cube', 345.02, 235).valid).toBe(false)
    // 100,4 и 99,6 в подписи дали бы 100, но физически разные
    const a = makeTwoRoomApartment()
    put(a, 'f1', 'cube', 100, 150)
    expect(check(a, 'cube', 199.6, 150).valid).toBe(false)
    expect(check(a, 'cube', 200.4, 150).valid).toBe(true)
  })
  it('глубина проникновения повёрнутых прямоугольников', () => {
    const a = rectPolygon(0, 0, 100, 100, 0)
    expect(overlapDepth(a, rectPolygon(100, 0, 100, 100, 0))).toBeCloseTo(0)
    expect(overlapDepth(a, rectPolygon(90, 0, 100, 100, 0))).toBeCloseTo(10)
    // квадрат, повёрнутый на 45°, касается вершиной грани
    expect(overlapDepth(a, rectPolygon(50 + 50 * Math.SQRT2, 0, 100, 100, 45))).toBeCloseTo(0, 6)
  })
})
