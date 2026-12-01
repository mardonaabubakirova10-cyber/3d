import { useEffect, useRef, useState } from 'react'
import {
  ACESFilmicToneMapping, Color, DirectionalLight, DoubleSide, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Object3D, PointLight, Scene, WebGLRenderer,
} from 'three'
import { GradientEquirectTexture, WebGLPathTracer } from 'three-gpu-pathtracer'
import { daylight } from '../core/daylight'
import { editorStore } from '../state/editorStore'
import { projectStore } from '../state/projectStore'
import { liveScene } from './live'

// «Качественный снимок» (этапы 16–17, D-09): path tracing той же сцены и камеры в браузере.
// Без сервера и без выгрузки файла. Изменение проекта, комнаты или времени делает снимок устаревшим.

const TARGET_SAMPLES = 100

type Status = 'preparing' | 'rendering' | 'done' | 'stale' | 'error'

const shown = (o: Object3D): boolean => o.visible && (o.parent ? shown(o.parent) : true)

/** Копия видимой сцены без вспомогательных объектов: рамок выбора, колец, плоскости переноса. */
function snapshotScene(source: Scene): Scene {
  const scene = new Scene()
  source.updateMatrixWorld(true)
  source.traverse((o) => {
    if (!shown(o)) return
    let helper = false
    for (let p: Object3D | null = o; p; p = p.parent) helper ||= p.userData.noTrace === true
    if (helper) return
    if (o instanceof Mesh) {
      let material = o.material
      if (material instanceof MeshBasicMaterial) {
        // вид за окном светится сам: это источник дневного света снаружи
        if (!o.userData.outside) return
        material = new MeshStandardMaterial({ color: '#000000', emissive: '#ffffff', emissiveMap: material.map, side: DoubleSide })
      }
      const mesh = new Mesh(o.geometry, material)
      o.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale)
      scene.add(mesh)
    } else if (o instanceof PointLight) {
      const light = new PointLight(o.color, o.intensity, o.distance, o.decay)
      o.getWorldPosition(light.position)
      scene.add(light)
    } else if (o instanceof DirectionalLight) {
      const light = new DirectionalLight(o.color, o.intensity)
      o.getWorldPosition(light.position)
      o.target.getWorldPosition(light.target.position)
      scene.add(light, light.target)
    } else if (o instanceof HemisphereLight) {
      // заполняющий свет неба задаётся окружением трассировщика
      const sky = new GradientEquirectTexture()
      const time = daylight(editorStore.getState().timeOfDayHours)
      sky.topColor.set(new Color(time.skyTop))
      sky.bottomColor.set(new Color(time.skyHorizon))
      sky.update()
      scene.environment = scene.background = sky
      scene.environmentIntensity = 0.25 + time.ambient * 0.55
    }
  })
  return scene
}

export function QualityShot({ onClose }: { onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [status, setStatus] = useState<Status>('preparing')
  const [samples, setSamples] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [box, setBox] = useState<HTMLCanvasElement | null>(null)

  useEffect(() => {
    let frame = 0
    let renderer: WebGLRenderer | null = null
    let tracer: WebGLPathTracer | null = null
    let stopped = false
    const stop = (next: Status) => {
      stopped = true
      cancelAnimationFrame(frame)
      setStatus(next)
    }
    // любое изменение проекта или условий съёмки делает снимок неактуальным
    const stale = () => stop('stale')
    const unsubscribe = [
      projectStore.subscribe(stale),
      editorStore.subscribe((s, p) => {
        if (s.activeRoomId !== p.activeRoomId || s.timeOfDayHours !== p.timeOfDayHours || (s.draft && !p.draft)) stale()
      }),
    ]
    // даём показать «Подготовка…» до тяжёлого построения ускоряющей структуры
    const timer = setTimeout(() => {
      try {
        const live = liveScene.get?.()
        if (!live || !box) throw new Error('3D-сцена не готова')
        const { width, height } = live.size
        renderer = new WebGLRenderer({ canvas: box, preserveDrawingBuffer: true })
        renderer.setPixelRatio(1)
        renderer.setSize(width, height, false)
        renderer.toneMapping = ACESFilmicToneMapping
        tracer = new WebGLPathTracer(renderer)
        tracer.bounces = 4
        tracer.tiles.set(2, 2)
        tracer.renderDelay = 0
        tracer.fadeDuration = 0
        tracer.minSamples = 1
        tracer.setScene(snapshotScene(live.scene), live.camera.clone())
        const started = performance.now()
        setStatus('rendering')
        const step = () => {
          if (stopped) return
          try {
            tracer!.renderSample()
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e))
            stop('error')
            return
          }
          setSamples(Math.floor(tracer!.samples))
          setSeconds(Math.round((performance.now() - started) / 1000))
          if (tracer!.samples >= TARGET_SAMPLES) stop('done')
          else frame = requestAnimationFrame(step)
        }
        frame = requestAnimationFrame(step)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
        stop('error')
      }
    }, 50)
    return () => {
      stopped = true
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      unsubscribe.forEach((u) => u())
      tracer?.dispose()
      renderer?.dispose()
    }
  }, [attempt, box])

  const restart = () => {
    setStatus('preparing')
    setSamples(0)
    setError('')
    setAttempt((a) => a + 1)
  }
  const label: Record<Status, string> = {
    preparing: 'Подготовка сцены…',
    rendering: `Выборки ${samples} из ${TARGET_SAMPLES} · ${seconds} с`,
    done: `Снимок готов: ${samples} выборок за ${seconds} с`,
    stale: 'Снимок устарел: проект или освещение изменились',
    error: `Не удалось сделать снимок: ${error}`,
  }
  return (
    <div className="shot" data-testid="quality-shot">
      <canvas key={attempt} ref={(c) => { canvasRef.current = c; setBox(c) }} data-testid="shot-canvas" />
      <div className="shot-bar">
        <span data-testid="shot-status" data-status={status} role="status">{label[status]}</span>
        <progress max={TARGET_SAMPLES} value={samples} />
        {(status === 'stale' || status === 'done' || status === 'error') && <button onClick={restart}>Снять заново</button>}
        <button data-testid="shot-close" onClick={onClose}>{status === 'rendering' || status === 'preparing' ? 'Прервать' : 'Закрыть'}</button>
      </div>
    </div>
  )
}
