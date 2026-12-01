import { useMemo } from 'react'
import { byId, formatM2, rectAreaCm2, roomNetRect, roomOuterRect } from '../core/geometry'
import { cm2ToM2 } from '../core/units'
import type { Apartment, Rect } from '../core/types'

/** Статичное превью квартиры (схема выбора): стены, полы, проёмы и подписи из общей модели; 1 единица = 1 см. */
export function ApartmentThumb({ apt, testId, labels = true }: { apt: Apartment; testId?: string; labels?: boolean }) {
  const view = useMemo(() => {
    const rects = apt.rooms.map((r) => roomOuterRect(apt, r)).filter((r): r is Rect => !!r)
    if (!rects.length) return null
    const b = {
      minX: Math.min(...rects.map((r) => r.minX)), minZ: Math.min(...rects.map((r) => r.minZ)),
      maxX: Math.max(...rects.map((r) => r.maxX)), maxZ: Math.max(...rects.map((r) => r.maxZ)),
    }
    const m = 20
    return { b, vb: `${b.minX - m} ${b.minZ - m} ${b.maxX - b.minX + 2 * m} ${b.maxZ - b.minZ + 2 * m}` }
  }, [apt])
  if (!view) return null
  return (
    <svg viewBox={view.vb} data-testid={testId} role="img" aria-label="Схема квартиры" style={{ width: '100%', height: '100%' }}>
      {apt.walls.map((w) => {
        const a = byId(apt.vertices, w.startVertexId)
        const b = byId(apt.vertices, w.endVertexId)
        if (!a || !b) return null
        return <line key={w.id} x1={a.xCm} y1={a.zCm} x2={b.xCm} y2={b.zCm} stroke="var(--plan-wall)" strokeWidth={w.thicknessCm} />
      })}
      {apt.rooms.map((r) => {
        const n = roomNetRect(apt, r)
        if (!n) return null
        return <rect key={r.id} x={n.minX} y={n.minZ} width={n.maxX - n.minX} height={n.maxZ - n.minZ} fill={`var(--room-${r.type}, var(--surface))`} />
      })}
      {apt.openings.map((o) => {
        const w = byId(apt.walls, o.wallId)
        const a = w && byId(apt.vertices, w.startVertexId)
        const b = w && byId(apt.vertices, w.endVertexId)
        if (!w || !a || !b) return null
        const len = Math.hypot(b.xCm - a.xCm, b.zCm - a.zCm)
        const ux = (b.xCm - a.xCm) / len
        const uz = (b.zCm - a.zCm) / len
        return (
          <line
            key={o.id}
            x1={a.xCm + ux * o.offsetCm} y1={a.zCm + uz * o.offsetCm}
            x2={a.xCm + ux * (o.offsetCm + o.widthCm)} y2={a.zCm + uz * (o.offsetCm + o.widthCm)}
            stroke={o.type === 'door' ? 'var(--accent)' : '#7fd1ff'} strokeWidth={w.thicknessCm + 2}
          />
        )
      })}
      {labels && apt.rooms.map((r) => {
        const n = roomNetRect(apt, r)
        if (!n) return null
        const cx = (n.minX + n.maxX) / 2
        const cz = (n.minZ + n.maxZ) / 2
        const small = n.maxX - n.minX < 230 || n.maxZ - n.minZ < 150
        return (
          <g key={r.id} pointerEvents="none">
            {!small && <text x={cx} y={cz - 4} textAnchor="middle" fontSize={26} fontWeight={600} fill="var(--text-muted)">{r.name}</text>}
            <text x={cx} y={cz + (small ? 8 : 26)} textAnchor="middle" fontSize={small ? 22 : 24} fill="var(--text-muted)">{formatM2(cm2ToM2(rectAreaCm2(n)))}</text>
          </g>
        )
      })}
    </svg>
  )
}
