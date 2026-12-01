import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls, useGLTF } from '@react-three/drei'
import { Box3, BoxGeometry, DirectionalLight, Group as Object3DGroup, Mesh, Plane, PMREMGenerator, Vector3 } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { daylight, type Daylight } from '../core/daylight'
import { surfaceMaterialId } from '../core/finishes'
import { floorInfo } from '../core/floors'
import { byId } from '../core/geometry'
import { roomLights } from '../core/lights'
import { footprint, insideConvex, supports } from '../core/placeAt'
import { initialCamera, isSideHidden, roomShell, type RoomShell, type ShellOpening } from '../core/roomShell'
import { techItem } from '../core/techCatalog'
import { assetScaleFactor, cmToScene, sceneToCm } from '../core/units'
import type { CatalogItem, FloorCovering } from '../core/types'
import { selectApartment, useProject } from '../state/projectStore'
import { editorStore, useEditor } from '../state/editorStore'
import { beginDrag, cancelDrag, leaveDrag, moveDrag } from '../state/placementActions'
import { liveScene } from './live'
import { ProceduralModel } from './ProceduralModel'
import { ShadowCaster, Walls } from './RoomShell3D'
import { floorTexture } from './textures'

const dev = () => window as unknown as { __modelCm?: Record<string, number[]>; __room3d?: unknown; __scene?: unknown; __cam?: number[] }

/**
 * Реальная модель, нормализованная один раз: масштаб считается по измеренной ширине и размеру каталога,
 * начало координат — центр основания (SPEC §5.5, AC-02). Геометрия и текстуры общие для всех копий.
 */
export function ModelMesh({ item }: { item: CatalogItem }) {
  const gltf = useGLTF(item.modelUrl)
  const obj = useMemo(() => {
    const clone = gltf.scene.clone(true)
    const box = new Box3().setFromObject(clone)
    const size = box.getSize(new Vector3())
    const center = box.getCenter(new Vector3())
    const k = assetScaleFactor(size.x, item.widthCm)
    clone.scale.multiplyScalar(k)
    clone.position.set(-center.x * k, -box.min.y * k, -center.z * k)
    clone.traverse((o) => {
      if (o instanceof Mesh) o.castShadow = o.receiveShadow = true
    })
    const holder = new Object3DGroup()
    holder.add(clone)
    if (import.meta.env.DEV) {
      const m = new Box3().setFromObject(holder).getSize(new Vector3())
      ;(dev().__modelCm ??= {})[item.id] = [sceneToCm(m.x), sceneToCm(m.y), sceneToCm(m.z)]
    }
    return holder
  }, [gltf, item])
  return <primitive object={obj} />
}

/** Ошибка одной модели не ломает редактор: сообщение и повтор загрузки (13.6, AC-13). */
export class ModelBoundary extends Component<{ item: CatalogItem; fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    editorStore.getState().setModelError(this.props.item.id)
    editorStore.getState().setMessage(`Не удалось загрузить модель «${this.props.item.name}»`)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

interface Shown {
  key: string
  instanceId: string | null
  item: CatalogItem
  xCm: number
  zCm: number
  angleDeg: number
  elevationCm: number
  lit: boolean
}

function Item({ it, frame, invalid, ring, toCm }: {
  it: Shown; frame: boolean; invalid: boolean; ring: boolean; toCm: (e: ThreeEvent<PointerEvent>) => { xCm: number; zCm: number }
}) {
  const attempt = useEditor((s) => s.modelAttempt)
  const { item } = it
  const dims: [number, number, number] = [cmToScene(item.widthCm), cmToScene(item.heightCm), cmToScene(item.depthCm)]
  const box = (color: string, opacity: number, wireframe = false) => (
    <mesh position={[0, dims[1] / 2, 0]} userData={{ noTrace: true }}>
      <boxGeometry args={dims} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} wireframe={wireframe} />
    </mesh>
  )
  const radius = Math.max(dims[0], dims[2]) / 2 + 0.14
  return (
    <group
      name={`item-${it.key}`}
      position={[cmToScene(it.xCm), cmToScene(it.elevationCm), cmToScene(it.zCm)]}
      rotation={[0, (it.angleDeg * Math.PI) / 180, 0]}
      onPointerDown={(e) => {
        if (!it.instanceId || e.button !== 0) return
        e.stopPropagation()
        beginDrag(it.instanceId, toCm(e))
      }}
    >
      {item.modelUrl ? (
        <ModelBoundary key={`${item.id}-${attempt}`} item={item} fallback={box('#c93434', 1, true)}>
          <Suspense fallback={box('#8d9bb3', 1, true)}>
            <ModelMesh item={item} />
          </Suspense>
        </ModelBoundary>
      ) : (
        <ProceduralModel item={item} lit={it.lit} />
      )}
      {frame && box(invalid ? '#c93434' : '#5b3df5', invalid ? 0.45 : 0.14)}
      {ring && it.instanceId && (
        <mesh
          position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]} userData={{ noTrace: true }}
          onPointerDown={(e) => { e.stopPropagation(); beginDrag(it.instanceId!, toCm(e), 'rotate') }}
        >
          <torusGeometry args={[radius, 0.025, 8, 64]} />
          <meshBasicMaterial color="#5b3df5" />
        </mesh>
      )}
    </group>
  )
}

/** Отражения без загрузки файлов: процедурное окружение three.js. */
export function Environment({ strength }: { strength: number }) {
  const get = useThree((s) => s.get)
  useEffect(() => {
    const { gl, scene } = get()
    const pmrem = new PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const target = pmrem.fromScene(room, 0.04)
    scene.environment = target.texture
    return () => {
      scene.environment = null
      target.dispose()
      pmrem.dispose()
      room.dispose()
    }
  }, [get])
  useEffect(() => { Object.assign(get().scene, { environmentIntensity: strength }) }, [get, strength])
  return null
}

/** Плита пола; uv — сколько повторов покрытия укладывается по ширине и глубине. */
function floorGeometry(widthCm: number, depthCm: number, covering: FloorCovering | null) {
  const kind = floorInfo(covering)?.kind
  const repeatW = kind?.repeatWidthCm ?? widthCm
  const repeatD = kind?.repeatDepthCm ?? depthCm
  const box = new BoxGeometry(cmToScene(widthCm), 0.05, cmToScene(depthCm))
  const uv = box.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * widthCm) / repeatW, (uv.getY(i) * depthCm) / repeatD)
  return box
}

/** Пол по чистовому прямоугольнику комнаты; UV растянуты так, что повтор покрытия имеет размер в см. */
export function Floor({ covering, widthCm, depthCm, position }: {
  covering: FloorCovering | null; widthCm: number; depthCm: number; position: [number, number, number]
}) {
  const info = floorInfo(covering)
  const geometry = useMemo(() => floorGeometry(widthCm, depthCm, covering), [widthCm, depthCm, covering])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh name="floor" position={position} geometry={geometry} receiveShadow>
      <meshStandardMaterial
        key={info ? info.kind.id + info.color.id : 'bare'}
        color={info ? '#ffffff' : '#c8b79c'} map={info ? floorTexture(info.kind, info.color.colorHex) : null}
        roughness={info?.kind.id === 'carpet' ? 1 : info?.kind.id === 'linoleum' ? 0.55 : 0.7}
      />
    </mesh>
  )
}

export function Sun({ light, cx, cz }: { light: Daylight; cx: number; cz: number }) {
  const [sun] = useState(() => new DirectionalLight())
  const [x, y, z] = light.direction
  return (
    <>
      <primitive
        object={sun} position={[cx + x * 12, y * 12, cz + z * 12]} color={light.color} intensity={light.intensity}
        castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.02}
        shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={9} shadow-camera-bottom={-9} shadow-camera-far={40}
      />
      <primitive object={sun.target} position={[cx, 0, cz]} />
    </>
  )
}

function Scene({ roomId }: { roomId: string }) {
  const apt = useProject(selectApartment)
  const draft = useEditor((s) => s.draft)
  const selected = useEditor((s) => s.selectedIds)
  const selectedWall = useEditor((s) => s.selectedWallSurface)
  const hours = useEditor((s) => s.timeOfDayHours)
  const light = useMemo(() => daylight(hours), [hours])
  const room = byId(apt.rooms, roomId)
  const shell = useMemo(() => (room ? roomShell(apt, room) : null), [apt, room])
  const lights = useMemo(() => roomLights(apt, roomId, techItem), [apt, roomId])
  const get = useThree((s) => s.get)
  const finishes = useMemo(
    () => Object.fromEntries((room?.boundary ?? []).map((b) => [b.wallId, surfaceMaterialId(apt, b.wallId, roomId)])),
    [apt, room, roomId],
  )

  useEffect(() => {
    liveScene.get = get
    return () => { liveScene.get = null }
  }, [get])

  useEffect(() => {
    if (!import.meta.env.DEV) return
    dev().__scene = {
      roomId,
      walls: shell?.sides.length ?? 0,
      floor: room?.floor ?? null,
      items: apt.furniture.filter((f) => f.roomId === roomId).map((f) => ({
        id: f.id, catalogItemId: f.catalogItemId, xCm: f.xCm, zCm: f.zCm, elevationCm: f.elevationCm,
        angleDeg: f.angleDeg, selected: selected.includes(f.id),
      })),
    }
  }, [apt, room, roomId, shell, selected])

  useFrame(({ camera }) => {
    if (import.meta.env.DEV) dev().__cam = camera.position.toArray().map((v) => Math.round(v * 1000) / 1000)
  })

  if (!shell) return null
  const { net } = shell
  const cx = cmToScene((net.minX + net.maxX) / 2)
  const cz = cmToScene((net.minZ + net.maxZ) / 2)
  const width = cmToScene(net.maxX - net.minX)
  const depth = cmToScene(net.maxZ - net.minZ)
  const height = cmToScene(shell.heightCm)

  // Точка по лучу курсора на плоскости пола; для настольных предметов — на столешнице под курсором.
  const toCm = (e: ThreeEvent<PointerEvent>) => {
    const at = (yCm: number) => {
      const hit = e.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -cmToScene(yCm)), new Vector3())
      return hit ? { xCm: sceneToCm(hit.x), zCm: sceneToCm(hit.z) } : { xCm: NaN, zCm: NaN }
    }
    const item = draft && techItem(draft.catalogItemId)
    if (item?.mount === 'surface') {
      for (const s of supports(apt, roomId, techItem)) {
        const p = at(s.item.heightCm)
        if (insideConvex(footprint(s.item, s.inst), p)) return p
      }
    }
    return at(0)
  }

  const shown: Shown[] = apt.furniture.filter((f) => f.roomId === roomId).flatMap((f) => {
    const item = techItem(f.catalogItemId)
    if (!item) return []
    const pose = draft?.instanceId === f.id ? draft : f
    const lit = item.light !== undefined && lights.on.some((l) => l.id === f.id)
    return [{ key: f.id, instanceId: f.id, item, xCm: pose.xCm, zCm: pose.zCm, angleDeg: pose.angleDeg, elevationCm: pose.elevationCm, lit }]
  })
  const candidate = draft && draft.instanceId === null && !draft.outside && draft.roomId === roomId ? techItem(draft.catalogItemId) : undefined
  if (candidate && draft) {
    shown.push({ key: 'candidate', instanceId: null, item: candidate, xCm: draft.xCm, zCm: draft.zCm, angleDeg: draft.angleDeg, elevationCm: draft.elevationCm, lit: false })
  }

  const pendantOn = lights.on.some((l) => l.kind === 'pendant')
  return (
    <>
      <Environment strength={0.12 + light.ambient * 0.18} />
      <hemisphereLight args={[light.skyHorizon, '#8a7a66', light.ambient]} />
      <Sun light={light} cx={cx} cz={cz} />
      {/* потолка в сцене не видно, но свет с неба через него не проходит */}
      <ShadowCaster position={[cx, height + 0.05, cz]} args={[width + 0.6, 0.1, depth + 0.6]} />
      {lights.on.map((l, i) => (
        <pointLight
          key={l.id} position={[cmToScene(l.xCm), cmToScene(l.yCm) - (l.kind === 'lamp' ? 0 : 0.12), cmToScene(l.zCm)]}
          color="#ffd6a3" intensity={l.kind === 'lamp' ? 3.5 : 9} distance={9} castShadow={i < 2} shadow-bias={-0.002}
        />
      ))}
      {!lights.hasChandelier && (
        <group position={[cx, height, cz]}>
          <mesh position={[0, -0.12, 0]}>
            <cylinderGeometry args={[0.008, 0.008, 0.24, 8]} />
            <meshStandardMaterial color="#39414d" />
          </mesh>
          <mesh position={[0, -0.29, 0]}>
            <cylinderGeometry args={[0.06, 0.17, 0.11, 24]} />
            <meshStandardMaterial color="#f3e6c8" emissive={pendantOn ? '#ffd9a0' : '#000000'} emissiveIntensity={pendantOn ? 1.4 : 0} />
          </mesh>
        </group>
      )}
      <Floor covering={room?.floor ?? null} widthCm={net.maxX - net.minX} depthCm={net.maxZ - net.minZ} position={[cx, -0.025, cz]} />
      {/* невидимая плоскость ловит движение указателя при переносе, в том числе за стенами */}
      <mesh
        position={[cx, 0.002, cz]} rotation={[-Math.PI / 2, 0, 0]} userData={{ noTrace: true }}
        onPointerMove={(e) => draft && moveDrag(toCm(e), !e.nativeEvent.altKey)}
      >
        <planeGeometry args={[40, 40]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {shown.map((it) => {
        const dragging = !!draft && (draft.instanceId ?? 'candidate') === it.key
        const isSelected = selected.includes(it.key)
        return (
          <Item
            key={it.key} it={it} toCm={toCm} frame={dragging || isSelected} invalid={dragging && !draft!.valid}
            ring={isSelected && it.item.mount !== 'wall'}
          />
        )
      })}
      <CameraAndWalls
        key={roomId} roomId={roomId} shell={shell} locked={!!draft} light={light} finishes={finishes} selectedWall={selectedWall}
      />
    </>
  )
}

/** Переход через дверь (10.4). Входная дверь не ведёт в комнату квартиры. */
function openDoor(hole: ShellOpening) {
  const editor = editorStore.getState()
  cancelDrag()
  if (!hole.leadsTo) {
    editor.setMessage('Это входная дверь: за ней нет комнат квартиры')
    return
  }
  editor.setActiveRoom(hole.leadsTo.id, hole.opening.id)
  editor.setMessage(null)
}

/**
 * Камера и стены одной комнаты: создаётся заново при переходе (key), поэтому камера встаёт со стороны
 * двери, а изменения мебели её не сбивают.
 */
function CameraAndWalls({ roomId, shell, locked, light, finishes, selectedWall }: {
  roomId: string; shell: RoomShell; locked: boolean; light: Daylight; finishes: Record<string, string | null>; selectedWall: string | null
}) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const [pose] = useState(() => initialCamera(shell, editorStore.getState().entryOpeningId))
  const target = useMemo(
    () => [cmToScene(pose.target.xCm), cmToScene(pose.target.yCm), cmToScene(pose.target.zCm)] as [number, number, number],
    [pose],
  )
  const [hidden, setHidden] = useState('')
  const size = cmToScene(Math.max(shell.net.maxX - shell.net.minX, shell.net.maxZ - shell.net.minZ, shell.heightCm))
  const report = useRef<Vector3>(new Vector3())

  useLayoutEffect(() => {
    camera.position.set(cmToScene(pose.position.xCm), cmToScene(pose.position.yCm), cmToScene(pose.position.zCm))
    camera.lookAt(...target)
  }, [camera, pose, target])

  useFrame(() => {
    const x = sceneToCm(camera.position.x)
    const z = sceneToCm(camera.position.z)
    const next = shell.sides.filter((s) => isSideHidden(s, x, z)).map((s) => s.side).join(' ')
    if (next !== hidden) setHidden(next)
    if (import.meta.env.DEV) {
      // для браузерных тестов: где на холсте пороги дверей и сколько геометрий держит видеокарта
      const rect = gl.domElement.getBoundingClientRect()
      const doors = shell.sides.flatMap((s) =>
        s.openings.filter((o) => o.opening.type === 'door').map((o) => {
          const u = cmToScene((o.u0 + o.u1) / 2)
          const d = cmToScene(s.faceCm - s.outward * 7)
          const point: [number, number, number] = s.side === 'north' || s.side === 'south' ? [u, 0.02, d] : [d, 0.02, u]
          const p = report.current.set(...point).project(camera)
          return { id: o.opening.id, x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height }
        }),
      )
      dev().__room3d = { roomId, hidden: next, doors, geometries: gl.info.memory.geometries }
    }
  })

  return (
    <>
      <Walls
        shell={shell} hidden={hidden} onOpenDoor={openDoor} light={light} finishes={finishes} selectedWall={selectedWall}
        onSelectSurface={(wallId) => editorStore.getState().selectSurface(wallId)}
      />
      {/* камера не вращается во время переноса (FR-09, AC-08); под пол не заходит */}
      <OrbitControls
        enabled={!locked} enablePan={false} target={target} makeDefault
        minDistance={1} maxDistance={size * 4} maxPolarAngle={Math.PI / 2 - 0.05}
      />
    </>
  )
}

export function Room3D({ roomId }: { roomId: string }) {
  return (
    <Canvas
      data-testid="scene3d"
      shadows="percentage"
      style={{ background: 'linear-gradient(#e0f0ff, #f3e8ff 60%, #ffe9f1)' }}
      camera={{ fov: 45, near: 0.05, far: 200 }}
      onPointerLeave={leaveDrag}
    >
      <Scene roomId={roomId} />
    </Canvas>
  )
}
