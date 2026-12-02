import { useEffect, useMemo, useRef, useState, Suspense, type RefObject } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { DoubleSide, type PointLight } from 'three'
import { daylight, formatHour, TIME_PRESETS } from '../core/daylight'
import { surfaceMaterialId } from '../core/finishes'
import { byId } from '../core/geometry'
import { MAX_LIGHTS, roomLights } from '../core/lights'
import { roomShell } from '../core/roomShell'
import { roomsOfWall } from '../core/rules'
import { techItem } from '../core/techCatalog'
import type { Poly } from '../core/shapes'
import type { Point } from '../core/types'
import { cmToScene } from '../core/units'
import { EYE_CM, moveWalker, roomAt, RUN_CM_PER_S, walkDelta, walkLights, walkObstacles, walkStart, WALK_CM_PER_S } from '../core/walk'
import { editorStore, useEditor } from '../state/editorStore'
import { projectStore, selectApartment, useProject } from '../state/projectStore'
import { ProceduralModel } from './ProceduralModel'
import { Environment, Floor, ModelBoundary, ModelMesh, Sun } from './Room3D'
import { ShadowCaster, Walls } from './RoomShell3D'

// «Прогулка» (этап 24, D-17): вся квартира, вид от первого лица. Проект здесь не изменяется.

const FORWARD = ['KeyW', 'ArrowUp']
const BACK = ['KeyS', 'ArrowDown']
const LEFT = ['KeyA', 'ArrowLeft']
const RIGHT = ['KeyD', 'ArrowRight']
const MOVE_KEYS = [...FORWARD, ...BACK, ...LEFT, ...RIGHT]
const LOOK_RAD_PER_PX = 0.0045
const noop = () => {}

/** Положение и взгляд игрока: меняются каждый кадр, поэтому не состояние React. */
class Walker {
  at: Point
  yaw: number
  pitch = -0.08

  constructor(at: Point, yaw: number) {
    this.at = at
    this.yaw = yaw
  }

  look(dxPx: number, dyPx: number) {
    this.yaw -= dxPx * LOOK_RAD_PER_PX
    this.pitch = Math.min(1.3, Math.max(-1.3, this.pitch - dyPx * LOOK_RAD_PER_PX))
  }

  move(dxCm: number, dzCm: number, obstacles: Poly[]) {
    if (dxCm || dzCm) this.at = moveWalker(this.at, dxCm, dzCm, obstacles)
  }
}

function Apartment3D() {
  const apt = useProject(selectApartment)
  const hours = useEditor((s) => s.timeOfDayHours)
  const light = useMemo(() => daylight(hours), [hours])
  const shared = useMemo(() => new Set(apt.walls.filter((w) => roomsOfWall(apt, w.id).length > 1).map((w) => w.id)), [apt])
  const rooms = useMemo(() => apt.rooms.flatMap((room) => {
    const shell = roomShell(apt, room)
    if (!shell) return []
    const finishes = Object.fromEntries(room.boundary.map((b) => [b.wallId, surfaceMaterialId(apt, b.wallId, room.id)]))
    return [{ room, shell, finishes, lights: roomLights(apt, room.id, techItem) }]
  }), [apt])
  const centre = useMemo(() => {
    const x = apt.vertices.map((v) => v.xCm)
    const z = apt.vertices.map((v) => v.zCm)
    return {
      x: cmToScene((Math.min(...x) + Math.max(...x)) / 2), z: cmToScene((Math.min(...z) + Math.max(...z)) / 2),
      w: cmToScene(Math.max(...x) - Math.min(...x)), d: cmToScene(Math.max(...z) - Math.min(...z)),
    }
  }, [apt])
  const height = cmToScene(apt.ceilingHeightCm)

  return (
    <>
      <color attach="background" args={[light.skyHorizon]} />
      <Environment strength={0.12 + light.ambient * 0.18} />
      <hemisphereLight args={[light.skyHorizon, '#8a7a66', light.ambient]} />
      <Sun light={light} cx={centre.x} cz={centre.z} />
      {/* основание под всей квартирой: пол в толще дверных проёмов */}
      <mesh position={[centre.x, -0.08, centre.z]} receiveShadow>
        <boxGeometry args={[centre.w + 0.6, 0.05, centre.d + 0.6]} />
        <meshStandardMaterial color="#9a8f82" />
      </mesh>
      <ShadowCaster position={[centre.x, height + 0.12, centre.z]} args={[centre.w + 0.8, 0.1, centre.d + 0.8]} />
      {rooms.map(({ room, shell, finishes, lights }) => {
        const { net } = shell
        const cx = cmToScene((net.minX + net.maxX) / 2)
        const cz = cmToScene((net.minZ + net.maxZ) / 2)
        return (
          <group key={room.id}>
            <Floor covering={room.floor} widthCm={net.maxX - net.minX} depthCm={net.maxZ - net.minZ} position={[cx, -0.025, cz]} />
            <mesh position={[cx, height, cz]} rotation={[Math.PI / 2, 0, 0]}>
              <planeGeometry args={[cmToScene(net.maxX - net.minX), cmToScene(net.maxZ - net.minZ)]} />
              <meshStandardMaterial color="#f7f5f0" emissive="#f7f5f0" emissiveIntensity={0.08} side={DoubleSide} />
            </mesh>
            <Walls
              shell={shell} hidden="" onOpenDoor={noop} onSelectSurface={noop} finishes={finishes} selectedWall={null}
              light={light} walkShared={shared}
            />
            {!lights.hasChandelier && (
              <mesh position={[cx, height - 0.06, cz]}>
                <cylinderGeometry args={[0.14, 0.17, 0.08, 24]} />
                <meshStandardMaterial color="#f3e6c8" emissive={room.ceilingLightOn ? '#ffd9a0' : '#000000'} emissiveIntensity={1.4} />
              </mesh>
            )}
          </group>
        )
      })}
      {apt.furniture.map((f) => {
        const item = techItem(f.catalogItemId)
        if (!item) return null
        const lit = item.light !== undefined && rooms.some((r) => r.lights.on.some((l) => l.id === f.id))
        const placeholder = (
          <mesh position={[0, cmToScene(item.heightCm) / 2, 0]}>
            <boxGeometry args={[cmToScene(item.widthCm), cmToScene(item.heightCm), cmToScene(item.depthCm)]} />
            <meshBasicMaterial color="#8d9bb3" wireframe />
          </mesh>
        )
        return (
          <group key={f.id} position={[cmToScene(f.xCm), cmToScene(f.elevationCm), cmToScene(f.zCm)]} rotation={[0, (f.angleDeg * Math.PI) / 180, 0]}>
            {item.modelUrl ? (
              <ModelBoundary item={item} fallback={placeholder}>
                <Suspense fallback={placeholder}><ModelMesh item={item} /></Suspense>
              </ModelBoundary>
            ) : (
              <ProceduralModel item={item} lit={lit} />
            )}
          </group>
        )
      })}
    </>
  )
}

/** Движение, взгляд и свет рядом с игроком. */
function Player({ walker: w, keys, onRoom }: { walker: Walker; keys: RefObject<Set<string>>; onRoom: (id: string) => void }) {
  const apt = useProject(selectApartment)
  const obstacles = useMemo(() => walkObstacles(apt, techItem), [apt])
  const lamps = useRef<(PointLight | null)[]>([])
  const room = useRef<string | null>(null)

  useFrame(({ camera }, delta) => {
    const down = (codes: string[]) => (codes.some((c) => keys.current.has(c)) ? 1 : 0)
    const speed = keys.current.has('ShiftLeft') || keys.current.has('ShiftRight') ? RUN_CM_PER_S : WALK_CM_PER_S
    // длинный кадр не должен превращаться в прыжок
    const step = walkDelta(w.yaw, down(FORWARD) - down(BACK), down(RIGHT) - down(LEFT), speed * Math.min(delta, 0.1))
    w.move(step.dxCm, step.dzCm, obstacles)
    camera.position.set(cmToScene(w.at.xCm), cmToScene(EYE_CM), cmToScene(w.at.zCm))
    camera.rotation.set(w.pitch, w.yaw, 0, 'YXZ')

    const here = roomAt(apt, w.at)
    if (here && here !== room.current) {
      room.current = here
      onRoom(here)
    }
    // число источников постоянно, меняются только положение и яркость: без пересборки шейдеров
    const near = walkLights(apt, w.at, techItem)
    lamps.current.forEach((lamp, i) => {
      if (!lamp) return
      const source = near[i]
      lamp.intensity = source ? (source.kind === 'lamp' ? 3.5 : 7) : 0
      if (source) lamp.position.set(cmToScene(source.xCm), cmToScene(source.yCm) - (source.kind === 'lamp' ? 0 : 0.12), cmToScene(source.zCm))
    })
    if (import.meta.env.DEV) {
      Object.assign(window, { __walk: { xCm: w.at.xCm, zCm: w.at.zCm, yaw: w.yaw, pitch: w.pitch, roomId: here, lights: near.length, eyeCm: camera.position.y * 100 } })
    }
  })

  return (
    <>
      {Array.from({ length: MAX_LIGHTS }, (_, i) => (
        <pointLight key={i} ref={(l) => { lamps.current[i] = l }} color="#ffd6a3" intensity={0} distance={7} castShadow={i < 1} shadow-bias={-0.002} />
      ))}
    </>
  )
}

export function Walk() {
  const hours = useEditor((s) => s.timeOfDayHours)
  const [roomId, setRoomId] = useState(() => editorStore.getState().activeRoomId)
  const [walker] = useState(() => {
    const apt = projectStore.getState().history.present
    const from = editorStore.getState().activeRoomId ?? apt.rooms[0]?.id
    const found = from ? walkStart(apt, from, walkObstacles(apt, techItem)) : null
    return new Walker(found?.at ?? { xCm: 0, zCm: 0 }, found?.yaw ?? 0)
  })
  const keys = useRef(new Set<string>())
  const drag = useRef<{ x: number; y: number } | null>(null)
  const name = useProject((s) => byId(s.history.present.rooms, roomId ?? '')?.name)
  const exit = () => editorStore.getState().setWalking(false)

  useEffect(() => {
    const held = keys.current
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Escape') { exit(); return }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (MOVE_KEYS.includes(e.code)) e.preventDefault()
      held.add(e.code)
    }
    const up = (e: KeyboardEvent) => { held.delete(e.code) }
    const release = () => { held.clear(); drag.current = null }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
      held.clear()
    }
  }, [])

  return (
    <div className="walk" data-testid="walk">
      <div
        className="walk-view" data-testid="walk-view"
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId) }}
        onPointerMove={(e) => {
          const last = drag.current
          if (!last) return
          walker.look(e.clientX - last.x, e.clientY - last.y)
          drag.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerUp={() => { drag.current = null }}
        onPointerCancel={() => { drag.current = null }}
      >
        <Canvas shadows="percentage" camera={{ fov: 70, near: 0.05, far: 200 }}>
          <Apartment3D />
          <Player walker={walker} keys={keys} onRoom={setRoomId} />
        </Canvas>
      </div>
      <div className="walk-hud">
        <button className="primary" data-testid="walk-exit" onClick={exit}>← Выйти из прогулки</button>
        <span className="walk-room" data-testid="walk-room" role="status">{name}</span>
        <span className="spacer" />
        <output>{formatHour(hours)}</output>
        {TIME_PRESETS.map((p) => (
          <button key={p.id} className={hours === p.hours ? 'on' : undefined} aria-pressed={hours === p.hours} onClick={(e) => { editorStore.getState().setTimeOfDay(p.hours); e.currentTarget.blur() }}>{p.name}</button>
        ))}
      </div>
      <p className="walk-help">
        <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> или стрелки — идти · <kbd>Shift</kbd> быстрее · мышью с нажатой кнопкой — смотреть · <kbd>Esc</kbd> выйти
      </p>
    </div>
  )
}
