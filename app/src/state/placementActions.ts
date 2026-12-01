import { checkPlacement } from '../core/furnitureRules'
import { byId, rectDepthCm, rectWidthCm, roomNetRect } from '../core/geometry'
import { normalizeAngle, snapCm } from '../core/placement'
import { resolvePlacement, supports, supportUnder, type Pose } from '../core/placeAt'
import { techItem } from '../core/techCatalog'
import type { Apartment, CatalogItem, FurnitureInstance, Point } from '../core/types'
import { editorStore, type Draft } from './editorStore'
import { projectStore } from './projectStore'

// Общие действия переноса и поворота: один валидатор для 2D-плана, 3D-сцены и каталога (этап 14).

const apt = () => projectStore.getState().history.present
const editor = () => editorStore.getState()
const ROTATE_STEP = 15

function check(item: CatalogItem, roomId: string, pose: Pose, id?: string) {
  const r = checkPlacement(apt(), { id, item, roomId, ...pose }, techItem)
  return { valid: r.valid, reason: r.reason }
}

/** Предметы, стоящие на столешнице этого экземпляра: переносятся и удаляются вместе с ним. */
function riders(a: Apartment, base: FurnitureInstance): FurnitureInstance[] {
  return a.furniture.filter((f) => {
    const item = techItem(f.catalogItemId)
    return item?.mount === 'surface' && supportUnder(a, f.roomId, item, f, techItem)?.id === base.id
  })
}

/** Новое положение существующего предмета вместе со стоящими на нём. Возвращает причину отказа. */
function applyPose(instanceId: string, pose: Pose): string | null {
  const inst = byId(apt().furniture, instanceId)
  if (!inst) return null
  if (inst.xCm === pose.xCm && inst.zCm === pose.zCm && inst.angleDeg === pose.angleDeg && inst.elevationCm === pose.elevationCm) return null
  const carried = riders(apt(), inst).map((r) => r.id)
  const result = projectStore.getState().tryApply((a) => {
    const target = byId(a.furniture, instanceId)!
    const turn = ((pose.angleDeg - target.angleDeg) * Math.PI) / 180
    for (const rider of a.furniture.filter((f) => carried.includes(f.id))) {
      const dx = rider.xCm - target.xCm
      const dz = rider.zCm - target.zCm
      rider.xCm = pose.xCm + dx * Math.cos(turn) + dz * Math.sin(turn)
      rider.zCm = pose.zCm - dx * Math.sin(turn) + dz * Math.cos(turn)
      rider.angleDeg = normalizeAngle(rider.angleDeg + pose.angleDeg - target.angleDeg)
    }
    Object.assign(target, pose)
  })
  return result.ok ? null : result.issues[0]?.message ?? 'Положение недопустимо'
}

function place(item: CatalogItem, roomId: string, pose: Pose): boolean {
  const id = `f-${Date.now()}-${Math.floor(Math.random() * 1e4)}`
  const result = projectStore.getState().tryApply((d) => {
    d.furniture.push({ id, catalogItemId: item.id, assetVersion: item.version, roomId, ...pose, variantId: null, lightOn: false })
  })
  if (!result.ok) {
    editor().setMessage(result.issues[0]?.message ?? 'Предмет не добавлен')
    return false
  }
  editor().select([id])
  editor().setMessage(null)
  return true
}

/** Добавляет предмет в первое свободное место комнаты (от центра к краям). */
export function addAtFreeSpot(catalogItemId: string, roomId: string): boolean {
  const item = techItem(catalogItemId)
  const room = byId(apt().rooms, roomId)
  const net = room && roomNetRect(apt(), room)
  if (!item || !net) return false
  const cx = (net.minX + net.maxX) / 2
  const cz = (net.minZ + net.maxZ) / 2
  let points: Point[] = []
  if (item.mount === 'surface') {
    const tops = supports(apt(), roomId, techItem)
    if (tops.length === 0) {
      editor().setMessage(`Сначала поставьте стол или тумбу: «${item.name}» ставится на столешницу`)
      return false
    }
    points = tops.map((t) => ({ xCm: t.inst.xCm, zCm: t.inst.zCm }))
  } else {
    for (let x = net.minX; x <= net.maxX; x += 25) for (let z = net.minZ; z <= net.maxZ; z += 25) points.push({ xCm: snapCm(x), zCm: snapCm(z) })
    // настенный предмет сначала пробует стену напротив камеры — верхнюю на плане
    const origin = item.mount === 'wall' ? { xCm: cx, zCm: net.minZ } : { xCm: cx, zCm: cz }
    points.sort((p, q) => Math.hypot(p.xCm - origin.xCm, p.zCm - origin.zCm) - Math.hypot(q.xCm - origin.xCm, q.zCm - origin.zCm))
  }
  for (const at of points) {
    const pose = resolvePlacement(apt(), item, roomId, at, 0, techItem)
    if (check(item, roomId, pose).valid) return place(item, roomId, pose)
  }
  const tooBig = rectWidthCm(net) < item.widthCm || rectDepthCm(net) < item.depthCm
  editor().setMessage(tooBig ? 'Предмет не помещается в комнату' : 'В комнате нет свободного места для этого предмета')
  return false
}

const startDraft = (d: Omit<Draft, 'valid' | 'reason' | 'outside'>, valid: boolean) =>
  editor().setDraft({ ...d, valid, reason: null, outside: false, })

export function beginDrag(instanceId: string, point: Point, mode: 'move' | 'rotate' = 'move'): void {
  const inst = byId(apt().furniture, instanceId)
  const item = inst && techItem(inst.catalogItemId)
  if (!inst || !item) return
  editor().select([instanceId])
  if (mode === 'rotate' && item.mount === 'wall') return // угол настенного предмета задаёт стена
  startDraft({
    instanceId, catalogItemId: inst.catalogItemId, roomId: inst.roomId, mode,
    xCm: inst.xCm, zCm: inst.zCm, angleDeg: inst.angleDeg, elevationCm: inst.elevationCm,
    grabDxCm: inst.xCm - point.xCm, grabDzCm: inst.zCm - point.zCm,
  }, true)
}

/** Перенос из каталога: кандидат появляется, когда указатель оказывается над планом или 3D. */
export function beginCatalogDrag(catalogItemId: string, roomId: string): void {
  editor().select([])
  startDraft({
    instanceId: null, catalogItemId, roomId, mode: 'move',
    xCm: NaN, zCm: NaN, angleDeg: 0, elevationCm: 0, grabDxCm: 0, grabDzCm: 0,
  }, false)
  editor().setDraft({ ...editor().draft!, outside: true })
}

export function moveDrag(point: Point, snap: boolean): void {
  const e = editor()
  const d = e.draft
  const item = d && techItem(d.catalogItemId)
  if (!d || !item || !Number.isFinite(point.xCm) || !Number.isFinite(point.zCm)) return
  let pose: Pose
  if (d.mode === 'rotate') {
    // лицевая сторона предмета (локальная +Z) смотрит на указатель
    const deg = (Math.atan2(point.xCm - d.xCm, point.zCm - d.zCm) * 180) / Math.PI
    const angleDeg = normalizeAngle(snap ? Math.round(deg / ROTATE_STEP) * ROTATE_STEP : Math.round(deg))
    pose = { xCm: d.xCm, zCm: d.zCm, angleDeg, elevationCm: d.elevationCm }
  } else {
    const rawX = point.xCm + d.grabDxCm
    const rawZ = point.zCm + d.grabDzCm
    const at = { xCm: snap ? snapCm(rawX) : rawX, zCm: snap ? snapCm(rawZ) : rawZ }
    pose = resolvePlacement(apt(), item, d.roomId, at, d.angleDeg, techItem)
  }
  const res = check(item, d.roomId, pose, d.instanceId ?? undefined)
  e.setDraft({ ...d, ...pose, ...res, outside: false })
  e.setMessage(res.reason)
}

/** Указатель ушёл из видов: отпускание там отменяет перенос (14.6). */
export function leaveDrag(): void {
  const d = editor().draft
  if (d && !d.outside) editor().setDraft({ ...d, outside: true })
}

/** Отпускание: допустимое положение фиксируется один раз; недопустимое отклоняется. */
export function endDrag(): void {
  const e = editor()
  const d = e.draft
  if (!d) return
  e.setDraft(null)
  const item = techItem(d.catalogItemId)
  if (!item) return
  const pose: Pose = { xCm: d.xCm, zCm: d.zCm, angleDeg: d.angleDeg, elevationCm: d.elevationCm }
  if (d.instanceId === null) {
    if (d.outside) e.setMessage('Предмет не добавлен')
    else if (!d.valid) e.setMessage(`Предмет не добавлен: ${d.reason}`)
    else place(item, d.roomId, pose)
    return
  }
  if (d.outside) {
    e.setMessage('Перенос отменён')
    return
  }
  const reason = d.valid ? applyPose(d.instanceId, pose) : d.reason
  e.setMessage(reason ? `${reason}. Предмет вернулся на прежнее место` : null)
}

export function cancelDrag(): void {
  const e = editor()
  if (e.draft) {
    e.setDraft(null)
    e.setMessage('Перенос отменён')
  }
}

function selectedInstance(): FurnitureInstance | undefined {
  const id = editor().selectedIds[0]
  return id ? byId(apt().furniture, id) : undefined
}

function changeSelected(change: (inst: FurnitureInstance) => Pose): void {
  const inst = selectedInstance()
  const item = inst && techItem(inst.catalogItemId)
  if (!inst || !item) return
  const pose = change(inst)
  const res = check(item, inst.roomId, pose, inst.id)
  editor().setMessage(res.valid ? applyPose(inst.id, pose) : res.reason)
}

/** Поворот на шаг (R / Shift+R = ±15°). Во время переноса поворачивает кандидат. */
export function rotateSelected(stepDeg: number): void {
  const d = editor().draft
  const draftItem = d && techItem(d.catalogItemId)
  if (d && draftItem) {
    if (draftItem.mount === 'wall') return
    const angleDeg = normalizeAngle(d.angleDeg + stepDeg)
    if (d.outside) {
      editor().setDraft({ ...d, angleDeg })
      return
    }
    const res = check(draftItem, d.roomId, { ...d, angleDeg }, d.instanceId ?? undefined)
    editor().setDraft({ ...d, angleDeg, ...res })
    editor().setMessage(res.reason)
    return
  }
  const inst = selectedInstance()
  if (inst && techItem(inst.catalogItemId)?.mount === 'wall') {
    editor().setMessage('Настенный предмет не поворачивается: угол задаёт стена')
    return
  }
  changeSelected((i) => ({ xCm: i.xCm, zCm: i.zCm, elevationCm: i.elevationCm, angleDeg: normalizeAngle(i.angleDeg + stepDeg) }))
}

/** Стрелки: 1 см, с Shift 10 см (D-10). */
export function nudgeSelected(dxCm: number, dzCm: number): void {
  if (editor().draft) return
  changeSelected((inst) =>
    resolvePlacement(apt(), techItem(inst.catalogItemId)!, inst.roomId, { xCm: inst.xCm + dxCm, zCm: inst.zCm + dzCm }, inst.angleDeg, techItem),
  )
}

export function deleteSelected(): void {
  const inst = selectedInstance()
  if (!inst) return
  const ids = new Set([inst.id, ...riders(apt(), inst).map((r) => r.id)])
  projectStore.getState().tryApply((a) => {
    a.furniture = a.furniture.filter((f) => !ids.has(f.id))
  })
  editor().select([])
}

export function toggleLamp(): void {
  const inst = selectedInstance()
  if (!inst) return
  projectStore.getState().tryApply((a) => {
    const target = byId(a.furniture, inst.id)
    if (target) target.lightOn = !target.lightOn
  })
}

/** Выключатель комнаты (D-11): входит в проект и историю. */
export function toggleRoomLight(roomId: string): void {
  projectStore.getState().tryApply((a) => {
    const room = byId(a.rooms, roomId)
    if (room) room.ceilingLightOn = !room.ceilingLightOn
  })
}
