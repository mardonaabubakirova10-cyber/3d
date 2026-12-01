import { useEffect, useMemo, useState } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, DoubleSide } from 'three'
import type { Daylight } from '../core/daylight'
import { materialById, type FinishMaterial } from '../core/finishes'
import { isAlongX, type RoomShell, type RoomSide, type ShellOpening, type WallRect } from '../core/roomShell'
import { cmToScene } from '../core/units'
import { finishTexture, outsideTexture } from './textures'

// Стены, окна и двери активной комнаты (этапы 10, 12, 20). Скрытая сторона не рисуется и не ловит
// указатель, но продолжает отбрасывать тень; от её дверей остаются рама и порог.

const WALL_COLORS = { north: '#e4e6ea', south: '#e4e6ea', west: '#dcdfe5', east: '#dcdfe5' }
const FRAME_CM = 6
const noRaycast = () => null

/** Центр и размеры бруска на стене: u и y — из прямоугольника, depth — поперёк стены от поверхности. */
function place(side: RoomSide, r: WallRect, depthFrom: number, depthTo: number) {
  const u = cmToScene((r.u0 + r.u1) / 2)
  const y = cmToScene((r.y0 + r.y1) / 2)
  const d = cmToScene(side.faceCm + side.outward * ((depthFrom + depthTo) / 2))
  const length = cmToScene(r.u1 - r.u0)
  const height = cmToScene(r.y1 - r.y0)
  const depth = cmToScene(Math.abs(depthTo - depthFrom))
  return isAlongX(side.side)
    ? { position: [u, y, d] as [number, number, number], args: [length, height, depth] as [number, number, number] }
    : { position: [d, y, u] as [number, number, number], args: [depth, height, length] as [number, number, number] }
}

function Bar({ side, rect, from, to, color, opacity = 1, onClick }: {
  side: RoomSide; rect: WallRect; from: number; to: number; color: string; opacity?: number
  onClick?: (e: ThreeEvent<MouseEvent>) => void
}) {
  const { position, args } = place(side, rect, from, to)
  return (
    <mesh position={position} onClick={onClick} castShadow={opacity === 1} receiveShadow>
      <boxGeometry args={args} />
      <meshStandardMaterial color={color} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} />
    </mesh>
  )
}

/** Отделка внутренней поверхности куска стены. UV в раппортах: рисунок не растягивается (12.4). */
function Face({ side, rect, material }: { side: RoomSide; rect: WallRect; material: FinishMaterial }) {
  const geometry = useMemo(() => {
    const d = cmToScene(side.faceCm - side.outward * 0.2)
    const point = (u: number, y: number): [number, number, number] =>
      isAlongX(side.side) ? [cmToScene(u), cmToScene(y), d] : [d, cmToScene(y), cmToScene(u)]
    const { u0, u1, y0, y1 } = rect
    const corners: [number, number][] = [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]
    const rw = material.repeatWidthCm ?? 100
    const rh = material.repeatHeightCm ?? 100
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(corners.flatMap(([u, y]) => point(u, y))), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(corners.flatMap(([u, y]) => [u / rw, y / rh])), 2))
    // обход выбран так, чтобы лицевая сторона смотрела в комнату
    const flip = isAlongX(side.side) ? side.outward === 1 : side.outward === -1
    g.setIndex(flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3])
    g.computeVertexNormals()
    return g
  }, [side, rect, material])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry} receiveShadow raycast={noRaycast}>
      <meshStandardMaterial
        key={material.id} side={DoubleSide} roughness={0.95}
        color={material.pattern ? '#ffffff' : material.colorHex} map={material.pattern ? finishTexture(material) : null}
      />
    </mesh>
  )
}

/** Рама по краям проёма: боковые стойки, верх и (у окна) низ. */
function frameRects({ u0, u1, y0, y1, opening }: ShellOpening): WallRect[] {
  const rects = [
    { u0, u1: u0 + FRAME_CM, y0, y1 },
    { u0: u1 - FRAME_CM, u1, y0, y1 },
    { u0, u1, y0: y1 - FRAME_CM, y1 },
  ]
  if (opening.type === 'window') rects.push({ u0, u1, y0, y1: y0 + FRAME_CM })
  return rects
}

function Door({ side, hole, hidden, open, onOpen }: {
  side: RoomSide; hole: ShellOpening; hidden: boolean; open: boolean; onOpen: (h: ShellOpening) => void
}) {
  const [hover, setHover] = useState(false)
  const frame = hover ? '#5b3df5' : '#7a869a'
  const threshold = place(side, { u0: hole.u0, u1: hole.u1, y0: 0, y1: 1.5 }, -14, 0)
  const setCursor = (on: boolean) => {
    setHover(on)
    document.body.style.cursor = on ? 'pointer' : ''
  }
  return (
    <group
      name={`door-${hole.opening.id}`}
      // перетаскивание камеры, начатое на двери, переходом не считается
      onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (!open && e.delta < 5) { setCursor(false); onOpen(hole) } }}
      onPointerOver={(e) => { e.stopPropagation(); if (!open) setCursor(true) }}
      onPointerOut={() => setCursor(false)}
    >
      {frameRects(hole).map((r, i) => <Bar key={i} side={side} rect={r} from={-1} to={hidden ? 4 : side.thicknessCm} color={frame} />)}
      {/* в прогулке проёмы без створок; входная дверь остаётся закрытой */}
      {!hidden && !(open && hole.leadsTo) && (
        <Bar
          side={side} from={Math.max(0, side.thicknessCm - 4)} to={side.thicknessCm} color={hover ? '#b3a5fb' : '#b89b7a'}
          rect={{ u0: hole.u0 + FRAME_CM, u1: hole.u1 - FRAME_CM, y0: 0, y1: hole.y1 - FRAME_CM }}
        />
      )}
      <mesh position={threshold.position} userData={{ noTrace: true }}>
        <boxGeometry args={threshold.args} />
        <meshStandardMaterial color={hover ? '#5b3df5' : '#8d9bb3'} />
      </mesh>
    </group>
  )
}

function Window({ side, hole, light, seed }: { side: RoomSide; hole: ShellOpening; light: Daylight; seed: number }) {
  const middle = side.thicknessCm / 2
  const view = useMemo(() => outsideTexture(light, seed), [light, seed])
  useEffect(() => () => view.dispose(), [view])
  const outer = place(side, hole, side.thicknessCm, side.thicknessCm + 0.4)
  return (
    <group name={`window-${hole.opening.id}`}>
      {frameRects(hole).map((r, i) => <Bar key={i} side={side} rect={r} from={middle - 3} to={middle + 3} color="#ffffff" />)}
      <Bar side={side} rect={hole} from={middle - 0.5} to={middle + 0.5} color="#cfeaff" opacity={0.12} />
      {/* внешний мир виден только через проём */}
      <mesh position={outer.position} userData={{ outside: true }} raycast={noRaycast}>
        <boxGeometry args={outer.args} />
        <meshBasicMaterial map={view} toneMapped={false} />
      </mesh>
    </group>
  )
}

/** Невидимый объём, отбрасывающий тень: солнце попадает в комнату только через проёмы. */
export function ShadowCaster({ position, args }: { position: [number, number, number]; args: [number, number, number] }) {
  return (
    <mesh position={position} castShadow raycast={noRaycast} userData={{ noTrace: true }}>
      <boxGeometry args={args} />
      <meshBasicMaterial colorWrite={false} depthWrite={false} />
    </mesh>
  )
}

export function Walls({ shell, hidden, onOpenDoor, onSelectSurface, finishes, selectedWall, light, walkShared }: {
  shell: RoomShell
  hidden: string
  onOpenDoor: (h: ShellOpening) => void
  onSelectSurface: (wallId: string) => void
  /** wallId → материал стороны этой комнаты. */
  finishes: Record<string, string | null>
  selectedWall: string | null
  light: Daylight
  /** Прогулка: общие стены двух комнат; каждая рисует свою половину толщины, чтобы грани не мерцали. */
  walkShared?: Set<string>
}) {
  const { net } = shell
  return (
    <>
      {shell.sides.map((side, sideIndex) => {
        const isHidden = hidden.includes(side.side)
        const [lo, hi] = isAlongX(side.side) ? [net.minX, net.maxX] : [net.minZ, net.maxZ]
        return (
          <group key={side.side} name={`side-${side.side}`}>
            {side.pieces.map((p, i) => {
              if (isHidden) {
                const box = place(side, p, 0, side.thicknessCm)
                return <ShadowCaster key={i} position={box.position} args={box.args} />
              }
              const material = materialById(finishes[p.wallId] ?? null)
              const face = { u0: Math.max(p.u0, lo), u1: Math.min(p.u1, hi), y0: p.y0, y1: p.y1 }
              return (
                <group key={i}>
                  <Bar
                    side={side} rect={p} from={0} to={walkShared?.has(p.wallId) ? side.thicknessCm / 2 : side.thicknessCm}
                    color={selectedWall === p.wallId ? '#cbbffd' : WALL_COLORS[side.side]}
                    onClick={(e) => { e.stopPropagation(); if (e.delta < 5) onSelectSurface(p.wallId) }}
                  />
                  {material && face.u1 > face.u0 && <Face side={side} rect={face} material={material} />}
                </group>
              )
            })}
            {side.openings.map((o, i) =>
              o.opening.type === 'door'
                ? <Door key={o.opening.id} side={side} hole={o} hidden={isHidden} open={!!walkShared} onOpen={onOpenDoor} />
                : !isHidden && <Window key={o.opening.id} side={side} hole={o} light={light} seed={sideIndex * 7 + i + 1} />,
            )}
          </group>
        )
      })}
    </>
  )
}
