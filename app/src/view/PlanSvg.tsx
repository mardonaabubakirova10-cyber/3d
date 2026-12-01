import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  byId, formatM2, polygonAreaCm2, rectDepthCm, rectWidthCm, roomAxisPolygon, roomNetRect, roomOuterRect,
} from '../core/geometry'
import { fitView, panBy, pxToCm, viewBoxOf, zoomAt, type PlanView } from '../core/planView'
import { floorInfo } from '../core/floors'
import { techItem } from '../core/techCatalog'
import { doorSwingZone } from '../core/furnitureRules'
import { wallChain } from '../core/geometryEdit'
import type { Apartment, Rect } from '../core/types'
import { selectApartment, useProject } from '../state/projectStore'
import { editorStore, useEditor } from '../state/editorStore'
import { materialById, surfaceLines, surfaceMaterialId } from '../core/finishes'
import { beginDrag, leaveDrag, moveDrag } from '../state/placementActions'

/** Режим настройки геометрии (этап 8): выбор и перетаскивание стен, предпросмотр кандидата. */
export interface PlanSetup {
  previewApt: Apartment | null
  selectedWallId: string | null
  selectedOpeningId: string | null
  dragging: boolean
  onSelectWall: (id: string) => void
  onSelectOpening: (id: string) => void
  onOpeningDragStart: (id: string, cm: { xCm: number; zCm: number }) => void
  onWallDragStart: (id: string, cm: { xCm: number; zCm: number }) => void
  onDrag: (cm: { xCm: number; zCm: number }, snap: boolean) => void
  onDragEnd: () => void
  /** Предметы, из-за которых изменение нельзя применить (15.4). */
  highlightIds: string[]
}

const FALLBACK_SIZE = { w: 800, h: 500 }

/**
 * SVG-план квартиры в сантиметрах: 1 единица viewBox = 1 см (задачи 6.1, 6.2).
 * Вид (масштаб и сдвиг) хранится только здесь и не входит в проект и историю.
 * Колесо — масштаб вокруг курсора, перетаскивание пустого места — сдвиг, двойной щелчок — вписать.
 */
export function PlanSvg({ roomId, setup }: { roomId: string; setup?: PlanSetup }) {
  const aptCurrent = useProject(selectApartment)
  const apt = setup?.previewApt ?? aptCurrent
  const draft = useEditor((s) => s.draft)
  const selected = useEditor((s) => s.selectedIds)
  const svgRef = useRef<SVGSVGElement>(null)
  const panRef = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null)
  const scope = useEditor((s) => s.planScope)
  const selectedWall = useEditor((s) => s.selectedWallSurface)
  const [size, setSize] = useState(FALLBACK_SIZE)
  const [view, setView] = useState<PlanView | null>(null)
  const [panning, setPanning] = useState(false)

  // границы всех помещений по внешним поверхностям стен
  const bounds: Rect | null = (() => {
    const rects = aptCurrent.rooms.map((r) => roomOuterRect(aptCurrent, r)).filter((r): r is Rect => !!r)
    if (!rects.length) return null
    return {
      minX: Math.min(...rects.map((r) => r.minX)), minZ: Math.min(...rects.map((r) => r.minZ)),
      maxX: Math.max(...rects.map((r) => r.maxX)), maxZ: Math.max(...rects.map((r) => r.maxZ)),
    }
  })()
  // в интерьере по умолчанию крупно показывается активная комната (SPEC §10.1)
  const focusRoom = !setup && scope === 'room' ? byId(aptCurrent.rooms, roomId) : undefined
  const frame: Rect | null = (focusRoom && roomOuterRect(aptCurrent, focusRoom)) || bounds
  const boundsKey = frame ? `${frame.minX},${frame.minZ},${frame.maxX},${frame.maxZ}` : ''

  useLayoutEffect(() => {
    const el = svgRef.current
    if (!el) return
    const read = () => {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) setSize({ w: r.width, h: r.height })
    }
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // начальный вид — вписать квартиру; сбрасывается при смене внешнего контура или размера области
  const fitKey = `${boundsKey}|${Math.round(size.w)}x${Math.round(size.h)}`
  const [viewKey, setViewKey] = useState(fitKey)
  if (viewKey !== fitKey) {
    setViewKey(fitKey)
    setView(null)
  }

  const current: PlanView | null = view ?? (frame ? fitView(frame, size.w, size.h) : null)

  /** Указатель → координаты проекта (см): пиксель области → pxToCm с учётом масштаба и сдвига. */
  const toCm = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect()
    const p = pxToCm(current!, { x: e.clientX - r.left, y: e.clientY - r.top })
    return { xCm: p.xCm, zCm: p.zCm }
  }

  const dragEnd = setup?.onDragEnd
  const wallDragging = setup?.dragging ?? false
  useEffect(() => {
    if (!wallDragging || !dragEnd) return
    window.addEventListener('pointerup', dragEnd)
    return () => window.removeEventListener('pointerup', dragEnd)
  }, [wallDragging, dragEnd])

  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const px = { x: e.clientX - r.left, y: e.clientY - r.top }
      const factor = Math.exp(-e.deltaY * 0.0015)
      setView((v) => {
        const base = v ?? (frame ? fitView(frame, size.w, size.h) : null)
        return base ? zoomAt(base, px, factor) : v
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [boundsKey, size.w, size.h]) // eslint-disable-line react-hooks/exhaustive-deps

  const activeRoom = byId(apt.rooms, roomId)
  const activeNet = activeRoom && roomNetRect(apt, activeRoom)
  if (!current || !bounds || !frame) return <svg ref={svgRef} data-testid="plan" style={{ width: '100%', height: '100%' }} />

  const gridPx = 50 * current.pxPerCm
  const fs = (px: number) => px / current.pxPerCm // размер шрифта в см при заданном размере в пикселях

  return (
    <svg
      ref={svgRef}
      viewBox={viewBoxOf(current, size.w, size.h)}
      data-testid="plan"
      style={{ width: '100%', height: '100%', touchAction: 'none', userSelect: 'none', cursor: panning ? 'grabbing' : 'default' }}
      onPointerMove={(e) => {
        if (setup?.dragging) { setup.onDrag(toCm(e), !e.altKey); return }
        if (editorStore.getState().draft) { moveDrag(toCm(e), !e.altKey); return }
        const last = panRef.current
        if (last) {
          panRef.current = { ...last, x: e.clientX, y: e.clientY }
          setView(panBy(current, e.clientX - last.x, e.clientY - last.y))
        }
      }}
      onPointerDown={(e) => {
        if (draft || setup?.dragging || (e.target as Element).closest('[data-testid^="plan-item-"],[data-wall-hit],[data-opening-hit],[data-surface-hit],[data-testid="rotate-handle"]')) return
        panRef.current = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY }
        setPanning(true)
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerUp={(e) => {
        const start = panRef.current
        panRef.current = null
        setPanning(false)
        // нажатие (без сдвига) на другую комнату переводит в неё план и 3D
        if (!start || setup || Math.hypot(e.clientX - start.startX, e.clientY - start.startY) > 4) return
        const at = toCm(e)
        const room = apt.rooms.find((r) => {
          const n = roomNetRect(apt, r)
          return n && at.xCm > n.minX && at.xCm < n.maxX && at.zCm > n.minZ && at.zCm < n.maxZ
        })
        if (room && room.id !== roomId) editorStore.getState().setActiveRoom(room.id)
      }}
      onPointerLeave={leaveDrag}
      onPointerCancel={() => { panRef.current = null; setPanning(false) }}
      onDoubleClick={() => setView(null)}
    >
      <defs>
        {/* сетка 50 см: даёт ощущение масштаба */}
        <pattern id="plan-grid" width="50" height="50" patternUnits="userSpaceOnUse">
          <path d="M 50 0 L 0 0 0 50" fill="none" stroke="var(--plan-grid)" strokeWidth={gridPx < 6 ? 0 : 1} vectorEffect="non-scaling-stroke" />
        </pattern>
      </defs>

      {/* стены: ось стены — линия толщиной в толщину стены; общая стена рисуется один раз */}
      {apt.walls.map((w) => {
        const a = byId(apt.vertices, w.startVertexId)
        const b = byId(apt.vertices, w.endVertexId)
        if (!a || !b) return null
        return (
          <line
            key={w.id} data-testid={`plan-wall-${w.id}`}
            x1={a.xCm} y1={a.zCm} x2={b.xCm} y2={b.zCm}
            stroke="var(--plan-wall)" strokeWidth={w.thicknessCm}
          />
        )
      })}

      {setup && (() => {
        let chainIds = new Set<string>()
        try { chainIds = new Set(setup.selectedWallId ? wallChain(apt, setup.selectedWallId).map((w) => w.id) : []) } catch { /* выбранная стена исчезла */ }
        return apt.walls.map((w) => {
          const a = byId(apt.vertices, w.startVertexId)
          const b = byId(apt.vertices, w.endVertexId)
          if (!a || !b) return null
          const selected = w.id === setup.selectedWallId
          return (
            <g key={w.id}>
              {chainIds.has(w.id) && (
                <line x1={a.xCm} y1={a.zCm} x2={b.xCm} y2={b.zCm} stroke="var(--accent)" strokeOpacity={selected ? 1 : 0.45} strokeWidth={w.thicknessCm} pointerEvents="none" />
              )}
            </g>
          )
        })
      })()}

      {/* полы помещений */}
      {apt.rooms.map((room) => {
        const net = roomNetRect(apt, room)
        if (!net) return null
        const active = room.id === roomId
        const covering = floorInfo(room.floor)
        return (
          <g key={room.id}>
            <rect
              data-testid={active ? 'plan-floor' : `plan-floor-${room.id}`}
              data-floor={covering ? `${covering.kind.id}:${covering.color.id}` : ''}
              x={net.minX} y={net.minZ} width={rectWidthCm(net)} height={rectDepthCm(net)}
              fill={`var(--room-${room.type}, var(--surface))`} stroke={active ? 'var(--accent)' : 'var(--border-strong)'} strokeWidth={active ? 3 : 1.5}
              vectorEffect="non-scaling-stroke"
            />
            {covering && (
              // полупрозрачно: подписи и предметы остаются читаемыми и на тёмных покрытиях
              <rect x={net.minX} y={net.minZ} width={rectWidthCm(net)} height={rectDepthCm(net)} fill={covering.color.colorHex} fillOpacity={0.45} pointerEvents="none" />
            )}
            <rect x={net.minX} y={net.minZ} width={rectWidthCm(net)} height={rectDepthCm(net)} fill="url(#plan-grid)" pointerEvents="none" />
          </g>
        )
      })}

      {/* проёмы: общая дверь одна и видна с обеих сторон */}
      {apt.openings.map((o) => {
        const w = byId(apt.walls, o.wallId)
        const a = w && byId(apt.vertices, w.startVertexId)
        const b = w && byId(apt.vertices, w.endVertexId)
        if (!w || !a || !b) return null
        const len = Math.hypot(b.xCm - a.xCm, b.zCm - a.zCm)
        if (len === 0) return null
        const ux = (b.xCm - a.xCm) / len
        const uz = (b.zCm - a.zCm) / len
        return (
          <line
            key={o.id} data-testid={`plan-opening-${o.id}`}
            x1={a.xCm + ux * o.offsetCm} y1={a.zCm + uz * o.offsetCm}
            x2={a.xCm + ux * (o.offsetCm + o.widthCm)} y2={a.zCm + uz * (o.offsetCm + o.widthCm)}
            stroke={o.type === 'door' ? 'var(--accent)' : '#7fd1ff'} strokeWidth={w.thicknessCm + 2}
          />
        )
      })}

      {setup && apt.openings.map((o) => {
        const w = byId(apt.walls, o.wallId)
        const a = w && byId(apt.vertices, w.startVertexId)
        const b = w && byId(apt.vertices, w.endVertexId)
        if (!w || !a || !b) return null
        const len = Math.hypot(b.xCm - a.xCm, b.zCm - a.zCm)
        const ux = (b.xCm - a.xCm) / len
        const uz = (b.zCm - a.zCm) / len
        const zone = o.type === 'door' ? doorSwingZone(apt, o) : null
        const selectedOpening = o.id === setup.selectedOpeningId
        return (
          <g key={o.id} pointerEvents="none">
            {zone && (
              <polygon
                data-testid={`door-zone-${o.id}`} points={zone.map((p) => `${p.xCm},${p.zCm}`).join(' ')}
                fill="var(--accent)" fillOpacity={selectedOpening ? 0.2 : 0.08} stroke="var(--accent)" strokeOpacity={0.5} strokeWidth={1} strokeDasharray="6 4" vectorEffect="non-scaling-stroke"
              />
            )}
            {selectedOpening && (
              <line
                data-testid={`opening-selected-${o.id}`}
                x1={a.xCm + ux * o.offsetCm} y1={a.zCm + uz * o.offsetCm} x2={a.xCm + ux * (o.offsetCm + o.widthCm)} y2={a.zCm + uz * (o.offsetCm + o.widthCm)}
                stroke="var(--accent-hover)" strokeOpacity={0.4} strokeWidth={w.thicknessCm + 12}
              />
            )}
          </g>
        )
      })}

      {/* подписи помещений: название и чистая площадь */}
      {apt.rooms.map((room) => {
        const net = roomNetRect(apt, room)
        const poly = roomAxisPolygon(apt, room)
        if (!net) return null
        const area = poly ? formatM2(Math.abs(polygonAreaCm2(poly)) / 10000) : ''
        const cx = (net.minX + net.maxX) / 2
        return (
          // обводка цветом фона: подписи читаются на любом покрытии пола
          <g key={room.id} pointerEvents="none" data-testid={`plan-label-${room.id}`} stroke="var(--surface)" strokeWidth={fs(3)} paintOrder="stroke">
            <text x={cx} y={net.minZ + fs(18)} textAnchor="middle" fontSize={fs(13)} fontWeight={600} fill="var(--text-muted)">{room.name}</text>
            {area && <text x={cx} y={net.minZ + fs(34)} textAnchor="middle" fontSize={fs(12)} fill="var(--text-muted)">{area}</text>}
            {setup && (
              <text x={cx} y={net.minZ + fs(50)} textAnchor="middle" fontSize={fs(12)} fontWeight={600} fill="var(--text)" data-testid={`plan-dims-${room.id}`}>
                {Math.round(rectWidthCm(net))} × {Math.round(rectDepthCm(net))} см
              </text>
            )}
          </g>
        )
      })}

      {/* отделка сторон стен активной комнаты и зоны их выбора (этап 12) */}
      {!setup && activeRoom && surfaceLines(apt, activeRoom).map((l) => {
        const strip = (depth: number) => ({
          x: l.inX < 0 ? l.x1 - depth : l.x1, y: l.inZ < 0 ? l.z1 - depth : l.z1,
          width: l.inX ? depth : l.x2 - l.x1, height: l.inZ ? depth : l.z2 - l.z1,
        })
        const material = materialById(surfaceMaterialId(apt, l.wallId, roomId))
        return (
          <g key={l.wallId}>
            <rect
              data-testid={`plan-finish-${l.wallId}`} data-material={material?.id ?? ''} {...strip(fs(6))}
              fill={material ? material.accentHex ?? material.colorHex : 'transparent'} pointerEvents="none"
            />
            <rect
              data-testid={`plan-surface-hit-${l.wallId}`} data-surface-hit {...strip(fs(12))} style={{ cursor: 'pointer' }}
              fill={selectedWall === l.wallId ? 'var(--accent)' : 'transparent'} fillOpacity={0.35}
              onPointerDown={(e) => { e.stopPropagation(); editorStore.getState().selectSurface(l.wallId) }}
            />
          </g>
        )
      })}

      {/* мебель всех помещений */}
      {apt.furniture.map((f) => {
        const item = techItem(f.catalogItemId)
        if (!item) return null
        const dragging = draft?.instanceId === f.id
        const x = dragging ? draft.xCm : f.xCm
        const z = dragging ? draft.zCm : f.zCm
        const angle = dragging ? draft.angleDeg : f.angleDeg
        const bad = (dragging && !draft.valid) || !!setup?.highlightIds.includes(f.id)
        return (
          <g key={f.id} transform={`rotate(${-angle} ${x} ${z})`} data-testid={`plan-item-${f.id}`} pointerEvents={setup || f.roomId !== roomId ? 'none' : undefined}>
            <rect
              x={x - item.widthCm / 2} y={z - item.depthCm / 2} width={item.widthCm} height={item.depthCm}
              fill={bad ? 'var(--danger)' : 'var(--accent)'}
              fillOpacity={dragging || bad ? 0.35 : item.layer === 'floorCovering' ? 0.07 : 0.16}
              stroke={bad ? 'var(--danger)' : 'var(--accent)'} strokeWidth={selected.includes(f.id) ? 4 : 2}
              style={{ cursor: 'grab' }}
              onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); beginDrag(f.id, toCm(e)) }}
            />
            <text x={x} y={z + 6} textAnchor="middle" fontSize={18} fill="var(--text)" pointerEvents="none" transform={`rotate(${angle} ${x} ${z})`}>{item.name.length > 14 || item.layer === 'floorCovering' ? '' : item.name}</text>
          </g>
        )
      })}

      {/* кандидат из каталога: в проект попадает только после допустимого отпускания */}
      {draft && draft.instanceId === null && !draft.outside && Number.isFinite(draft.xCm) && (() => {
        const item = techItem(draft.catalogItemId)
        if (!item) return null
        const color = draft.valid ? 'var(--accent)' : 'var(--danger)'
        return (
          <g data-testid="plan-candidate" pointerEvents="none" transform={`rotate(${-draft.angleDeg} ${draft.xCm} ${draft.zCm})`}>
            <rect x={draft.xCm - item.widthCm / 2} y={draft.zCm - item.depthCm / 2} width={item.widthCm} height={item.depthCm}
              fill={color} fillOpacity={0.3} stroke={color} strokeWidth={2} strokeDasharray="8 5" />
          </g>
        )
      })()}

      {/* ручка поворота у лицевой стороны выбранного предмета (D-10) */}
      {!setup && (() => {
        const inst = apt.furniture.find((f) => f.id === selected[0] && f.roomId === roomId)
        const item = inst && techItem(inst.catalogItemId)
        if (!inst || !item || item.mount === 'wall') return null
        const pose = draft?.instanceId === inst.id ? draft : inst
        const a = (pose.angleDeg * Math.PI) / 180
        const reach = item.depthCm / 2 + fs(20)
        const hx = pose.xCm + Math.sin(a) * reach
        const hz = pose.zCm + Math.cos(a) * reach
        return (
          <g>
            <line x1={pose.xCm} y1={pose.zCm} x2={hx} y2={hz} stroke="var(--accent)" strokeWidth={fs(1.5)} pointerEvents="none" />
            <circle
              data-testid="rotate-handle" cx={hx} cy={hz} r={fs(7)} fill="var(--surface)" stroke="var(--accent)" strokeWidth={fs(2.5)}
              style={{ cursor: 'grab' }}
              onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); beginDrag(inst.id, toCm(e), 'rotate') }}
            />
          </g>
        )
      })()}

      {/* зоны нажатия на стены (поверх полов): выбор и перетаскивание линии стены */}
      {setup && apt.walls.map((w) => {
        const a = byId(apt.vertices, w.startVertexId)
        const b = byId(apt.vertices, w.endVertexId)
        if (!a || !b) return null
        return (
          <line
            key={w.id} data-wall-hit data-testid={`wall-hit-${w.id}`} x1={a.xCm} y1={a.zCm} x2={b.xCm} y2={b.zCm}
            stroke="transparent" strokeWidth={Math.max(w.thicknessCm, 16 / current.pxPerCm)}
            style={{ cursor: 'pointer' }}
            onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); setup.onSelectWall(w.id); setup.onWallDragStart(w.id, toCm(e)) }}
          />
        )
      })}

      {setup && apt.openings.map((o) => {
        const w = byId(apt.walls, o.wallId)
        const a = w && byId(apt.vertices, w.startVertexId)
        const b = w && byId(apt.vertices, w.endVertexId)
        if (!w || !a || !b) return null
        const len = Math.hypot(b.xCm - a.xCm, b.zCm - a.zCm)
        const ux = (b.xCm - a.xCm) / len
        const uz = (b.zCm - a.zCm) / len
        return (
          <line
            key={o.id} data-opening-hit data-testid={`opening-hit-${o.id}`}
            x1={a.xCm + ux * o.offsetCm} y1={a.zCm + uz * o.offsetCm} x2={a.xCm + ux * (o.offsetCm + o.widthCm)} y2={a.zCm + uz * (o.offsetCm + o.widthCm)}
            stroke="transparent" strokeWidth={Math.max(w.thicknessCm + 6, 18 / current.pxPerCm)}
            style={{ cursor: 'ew-resize' }}
            onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); setup.onSelectOpening(o.id); setup.onOpeningDragStart(o.id, toCm(e)) }}
          />
        )
      })}

      {/* размеры активной комнаты в см */}
      {activeNet && !setup && (
        <g pointerEvents="none">
          <text x={(activeNet.minX + activeNet.maxX) / 2} y={frame.minZ - fs(10)} textAnchor="middle" fill="var(--text-muted)" fontSize={fs(13)} fontWeight={600}>
            {Math.round(rectWidthCm(activeNet))} см
          </text>
          <text x={frame.maxX + fs(10)} y={(activeNet.minZ + activeNet.maxZ) / 2} fill="var(--text-muted)" fontSize={fs(13)} fontWeight={600}>
            {Math.round(rectDepthCm(activeNet))} см
          </text>
        </g>
      )}
    </svg>
  )
}
