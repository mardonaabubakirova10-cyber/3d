import { useEffect, useRef, useState } from 'react'
import { makeTwoRoomApartment } from './core/fixtures'
import { CATEGORY_NAMES } from './core/catalog'
import { formatHour, TIME_PRESETS } from './core/daylight'
import { materialById, MATERIALS, setSurfaceMaterial, surfaceMaterialId, surfaceTitle } from './core/finishes'
import { FLOOR_KINDS, floorTitle, setFloorCovering } from './core/floors'
import { byId } from './core/geometry'
import { MAX_LIGHTS, roomLights } from './core/lights'
import { TECH_CATALOG, techItem, USER_ITEMS } from './core/techCatalog'
import type { CatalogItem, FloorCovering } from './core/types'
import { editorStore, useEditor, type Stage } from './state/editorStore'
import { parseAreaInput } from './core/layoutSelect'
import {
  addAtFreeSpot, beginCatalogDrag, cancelDrag, deleteSelected, endDrag, nudgeSelected, rotateSelected, toggleLamp, toggleRoomLight,
} from './state/placementActions'
import { projectStore, selectApartment, selectCanRedo, selectCanUndo, useProject } from './state/projectStore'
import { PlanSvg } from './view/PlanSvg'
import { QualityShot } from './view/QualityShot'
import { retryModels } from './view/live'
import { Room3D } from './view/Room3D'
import { LayoutScreen, ParamsScreen } from './view/StartScreens'
import { SetupScreen } from './view/SetupScreen'

// Техническая сцена этапов 4–6 (тестовая квартира) доступна по адресу /?tech и нужна для автотестов;
// обычный запуск начинается со стартового сценария (этап 7).
const TECH = new URLSearchParams(window.location.search).has('tech')
if (TECH) {
  projectStore.getState().load(makeTwoRoomApartment())
  editorStore.getState().setActiveRoom('room-a')
  editorStore.getState().setStage('interior')
}

const STEPS: { stage: Stage; label: string }[] = [
  { stage: 'params', label: 'Параметры' },
  { stage: 'layout', label: 'Планировка' },
  { stage: 'setup', label: 'Настройка' },
  { stage: 'interior', label: 'Интерьер' },
]

const dims = (i: CatalogItem) => `${i.widthCm} × ${i.depthCm} × ${i.heightCm} см`

function Stepper() {
  const stage = useEditor((s) => s.stage)
  const areaText = useEditor((s) => s.startAreaText)
  const loaded = useEditor((s) => s.loadedLayoutId)
  const reachable = (st: Stage) =>
    st === 'params' || (st === 'layout' && parseAreaInput(areaText).ok) || ((st === 'setup' || st === 'interior') && (loaded !== null || TECH))
  return (
    <nav className="stepper" aria-label="Шаги">
      {STEPS.map((st, i) => (
        <button
          key={st.stage} disabled={!reachable(st.stage)} aria-current={stage === st.stage ? 'step' : undefined}
          className={stage === st.stage ? 'step active' : 'step'}
          onClick={() => editorStore.getState().setStage(st.stage)}
        ><span className="num">{i + 1}</span>{st.label}</button>
      ))}
    </nav>
  )
}

/** Поле ввода: горячие клавиши редактора в нём не действуют (AC-16). */
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && ((t instanceof HTMLInputElement && t.type !== 'range') || t.tagName === 'TEXTAREA' || t.isContentEditable)

function undo() {
  cancelDrag()
  projectStore.getState().undo()
}

function redo() {
  cancelDrag()
  projectStore.getState().redo()
}

export default function App() {
  const stage = useEditor((s) => s.stage)
  const editable = stage === 'setup' || stage === 'interior'

  // Сравнивается код физической клавиши, а не буква: в русской раскладке Z даёт «я», а R — «к».
  useEffect(() => {
    if (!editable) return
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || !(e.ctrlKey || e.metaKey)) return
      if (e.code !== 'KeyZ' && e.code !== 'KeyY') return
      e.preventDefault()
      if (e.code === 'KeyY' || e.shiftKey) redo()
      else undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editable])

  return (
    <div className={stage === 'interior' ? 'app' : 'app flow'}>
      <header className="topbar">
        <span className="brand">Планировщик квартиры</span>
        <Stepper />
        <span className="spacer" />
        {editable && <HistoryButtons />}
      </header>
      {stage === 'params' && <ParamsScreen />}
      {stage === 'layout' && <LayoutScreen />}
      {stage === 'setup' && <SetupScreen />}
      {stage === 'interior' && <Interior />}
    </div>
  )
}

function HistoryButtons() {
  const canUndo = useProject(selectCanUndo)
  const canRedo = useProject(selectCanRedo)
  return (
    <div className="history">
      <button disabled={!canUndo} onClick={undo} title="Ctrl+Z">Отмена</button>
      <button disabled={!canRedo} onClick={redo} title="Ctrl+Y">Повтор</button>
    </div>
  )
}

const HAS_WEBGL = (() => {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'))
  } catch {
    return false
  }
})()

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

/** Карточка каталога: нажатие ставит в свободное место, перетаскивание — в точку плана или 3D. */
function CatalogCard({ item, roomId }: { item: CatalogItem; roomId: string }) {
  const dragged = useRef(false)
  return (
    <button
      className="card" aria-label={`Добавить: ${item.name}`}
      onClick={() => { if (!dragged.current) addAtFreeSpot(item.id, roomId) }}
      onPointerDown={(down) => {
        dragged.current = false
        if (down.button !== 0) return
        const stop = () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', stop)
        }
        const move = (e: PointerEvent) => {
          if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 6) return
          dragged.current = true
          stop()
          beginCatalogDrag(item.id, roomId)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', stop)
      }}
    >
      {item.previewUrl
        ? <img className="card-preview" src={item.previewUrl} alt="" draggable={false} loading="lazy" />
        : <span className="card-preview" aria-hidden="true">{item.light ? '💡' : '▭'}</span>}
      <span className="card-text">
        <span className="card-title">{item.name}</span>
        <span className="card-dims">{dims(item)}</span>
      </span>
    </button>
  )
}

function Catalog({ roomId }: { roomId: string }) {
  const apt = useProject(selectApartment)
  const [all, setAll] = useState(false)
  const type = byId(apt.rooms, roomId)?.type
  const mine = USER_ITEMS.filter((i) => type && i.roomTypes.includes(type))
  const items = all ? USER_ITEMS : mine
  const categories = [...new Set(items.map((i) => i.category))]
  return (
    <>
      <div className="room-chips filter" role="group" aria-label="Фильтр каталога">
        <button className={all ? 'chip-btn' : 'chip-btn active'} aria-pressed={!all} onClick={() => setAll(false)}>Для комнаты ({mine.length})</button>
        <button className={all ? 'chip-btn active' : 'chip-btn'} aria-pressed={all} onClick={() => setAll(true)}>Все ({USER_ITEMS.length})</button>
      </div>
      {items.length === 0 && <p className="muted">Для этой комнаты предметов нет. Откройте весь каталог.</p>}
      {categories.map((c) => (
        <section key={c}>
          <h2>{CATEGORY_NAMES[c] ?? c}</h2>
          {items.filter((i) => i.category === c).map((i) => <CatalogCard key={i.id} item={i} roomId={roomId} />)}
        </section>
      ))}
      {TECH && (
        <section>
          <h2>{CATEGORY_NAMES.tech}</h2>
          {TECH_CATALOG.map((i) => <CatalogCard key={i.id} item={i} roomId={roomId} />)}
        </section>
      )}
    </>
  )
}

function SurfacePanel({ roomId, wallId }: { roomId: string; wallId: string }) {
  const apt = useProject(selectApartment)
  const current = surfaceMaterialId(apt, wallId, roomId)
  const apply = (id: string | null) => {
    if (id !== current) projectStore.getState().tryApply(setSurfaceMaterial(wallId, roomId, id))
  }
  return (
    <section className="panel surface" data-testid="surface-panel" aria-label="Отделка стены">
      <h2>{surfaceTitle(apt, roomId, wallId)}</h2>
      <p className="muted">Сейчас: <b data-testid="surface-current">{materialById(current)?.name ?? 'Без отделки'}</b></p>
      {([['paint', 'Краска'], ['wallpaper', 'Обои']] as const).map(([kind, title]) => (
        <div key={kind}>
          <h3>{title}</h3>
          <div className="swatches">
            {MATERIALS.filter((m) => m.kind === kind).map((m) => (
              <button
                key={m.id} className={m.id === current ? 'swatch active' : 'swatch'} aria-label={`${title}: ${m.name}`} title={m.name}
                aria-pressed={m.id === current} onClick={() => apply(m.id)}
                style={{ background: m.accentHex ? `repeating-linear-gradient(45deg, ${m.colorHex} 0 6px, ${m.accentHex} 6px 10px)` : m.colorHex }}
              />
            ))}
          </div>
        </div>
      ))}
      <div className="actions">
        <button disabled={!current} onClick={() => apply(null)}>Убрать отделку</button>
        <button onClick={() => editorStore.getState().selectSurface(null)}>Закрыть</button>
      </div>
    </section>
  )
}

function FloorPanel({ roomId }: { roomId: string }) {
  const apt = useProject(selectApartment)
  const room = byId(apt.rooms, roomId)
  const current = room?.floor ?? null
  const apply = (floor: FloorCovering | null) => {
    if (floor?.kind !== current?.kind || floor?.colorId !== current?.colorId) {
      projectStore.getState().tryApply(setFloorCovering(roomId, floor))
    }
  }
  return (
    <section className="panel surface" data-testid="floor-panel" aria-label="Покрытие пола">
      <h2>Пол: {room?.name}</h2>
      <p className="muted">Сейчас: <b data-testid="floor-current">{floorTitle(current)}</b></p>
      {FLOOR_KINDS.map((kind) => (
        <div key={kind.id}>
          <h3>{kind.name}</h3>
          <div className="swatches">
            {kind.colors.map((c) => {
              const active = current?.kind === kind.id && current.colorId === c.id
              return (
                <button
                  key={c.id} className={active ? 'swatch active' : 'swatch'} aria-label={`${kind.name}: ${c.name}`} title={c.name}
                  aria-pressed={active} onClick={() => apply({ kind: kind.id, colorId: c.id })} style={{ background: c.colorHex }}
                />
              )
            })}
          </div>
        </div>
      ))}
      <div className="actions">
        <button disabled={!current} onClick={() => apply(null)}>Убрать покрытие</button>
        <button onClick={() => editorStore.getState().setFloorPanel(false)}>Закрыть</button>
      </div>
    </section>
  )
}

function Toolbar({ roomId, onShot }: { roomId: string; onShot: () => void }) {
  const apt = useProject(selectApartment)
  const hours = useEditor((s) => s.timeOfDayHours)
  const scope = useEditor((s) => s.planScope)
  const room = byId(apt.rooms, roomId)
  const lights = roomLights(apt, roomId, techItem)
  return (
    <div className="toolbar" role="toolbar" aria-label="Вид и освещение">
      <button data-testid="back-to-setup" onClick={() => editorStore.getState().setStage('setup')}>← Размеры квартиры</button>
      <button data-testid="plan-scope" onClick={() => editorStore.getState().setPlanScope(scope === 'room' ? 'all' : 'room')}>
        {scope === 'room' ? 'Вся квартира' : 'Только комната'}
      </button>
      <button
        data-testid="room-switch" aria-pressed={!!room?.ceilingLightOn} className={room?.ceilingLightOn ? 'on' : undefined}
        title={lights.hasChandelier ? 'Выключатель комнаты: управляет люстрой' : 'Выключатель потолочного светильника'}
        onClick={() => toggleRoomLight(roomId)}
      >Свет: {room?.ceilingLightOn ? 'включён' : 'выключен'}</button>
      <div className="time">
        <input
          type="range" min={0} max={24} step={0.25} value={hours} aria-label="Время суток" data-testid="time-slider"
          onChange={(e) => editorStore.getState().setTimeOfDay(Number(e.target.value))}
        />
        <output data-testid="time-label">{formatHour(hours)}</output>
        {TIME_PRESETS.map((p) => (
          <button
            key={p.id} data-testid={`time-${p.id}`} aria-pressed={hours === p.hours} className={hours === p.hours ? 'on' : undefined}
            onClick={() => editorStore.getState().setTimeOfDay(p.hours)}
          >{p.name}</button>
        ))}
      </div>
      <span className="spacer" />
      {HAS_WEBGL && <button className="primary" data-testid="shot-open" onClick={onShot}>Качественный снимок</button>}
      {lights.overflow > 0 && (
        <p className="error wide" role="status" data-testid="light-overflow">
          Одновременно светят не больше {MAX_LIGHTS} источников: ещё {lights.overflow} включённых не горит.
        </p>
      )}
    </div>
  )
}

function Interior() {
  const message = useEditor((s) => s.message)
  const selected = useEditor((s) => s.selectedIds)
  const wallId = useEditor((s) => s.selectedWallSurface)
  const floorPanel = useEditor((s) => s.floorPanel)
  const modelErrors = useEditor((s) => s.modelErrors)
  const apt = useProject(selectApartment)
  const roomId = useEditor((s) => s.activeRoomId)
  const [shot, setShot] = useState(false)
  const inst = selected[0] ? byId(apt.furniture, selected[0]) : undefined
  const selectedItem = inst ? techItem(inst.catalogItemId) : undefined

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const arrow = ARROWS[e.key]
      if (e.key === 'Escape') cancelDrag()
      else if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && !e.altKey) rotateSelected(e.shiftKey ? -15 : 15)
      else if (e.key === 'Delete') deleteSelected()
      else if (arrow && !(e.target instanceof HTMLInputElement) && editorStore.getState().selectedIds.length) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        nudgeSelected(arrow[0] * step, arrow[1] * step)
      }
    }
    // потеря указателя или фокуса окна отменяет перенос (SPEC §11.1, п. 7)
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', cancelDrag)
    window.addEventListener('blur', cancelDrag)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerup', endDrag)
      window.removeEventListener('pointercancel', cancelDrag)
      window.removeEventListener('blur', cancelDrag)
      cancelDrag() // уход со шага не оставляет незавершённый перенос
    }
  }, [])

  if (!roomId) return null

  return (
    <>
      <div className="workspace">
        <aside className="catalog" aria-label="Каталог">
          <h2>Комната</h2>
          <div className="room-chips" role="group" aria-label="Активная комната">
            {apt.rooms.map((r) => (
              <button
                key={r.id} className={r.id === roomId ? 'chip-btn active' : 'chip-btn'} aria-pressed={r.id === roomId}
                onClick={() => { cancelDrag(); editorStore.getState().setActiveRoom(r.id); editorStore.getState().setMessage(null) }}
              >{r.name}</button>
            ))}
          </div>
          {wallId ? <SurfacePanel roomId={roomId} wallId={wallId} /> : <p className="muted">Отделка: нажмите на стену на плане или в 3D.</p>}
          {floorPanel
            ? <FloorPanel roomId={roomId} />
            : <button data-testid="floor-open" onClick={() => editorStore.getState().setFloorPanel(true)}>Покрытие пола</button>}
          <Catalog roomId={roomId} />
        </aside>
        <div className="stage">
          <Toolbar roomId={roomId} onShot={() => setShot(true)} />
          <main className="views">
            <section className="pane"><span className="pane-title">План</span><PlanSvg roomId={roomId} /></section>
            <section className="pane">
              <span className="pane-title">3D</span>
              {HAS_WEBGL ? <Room3D roomId={roomId} /> : (
                <p className="no-webgl" data-testid="no-webgl">
                  3D недоступно: браузер не поддерживает WebGL или аппаратное ускорение выключено. План и расстановка работают.
                </p>
              )}
              {shot && <QualityShot onClose={() => setShot(false)} />}
              {modelErrors.length > 0 && (
                <div className="model-error" data-testid="model-error" role="alert">
                  <span>Не загрузились модели: {modelErrors.map((id) => techItem(id)?.name ?? id).join(', ')}.</span>
                  <button onClick={retryModels}>Повторить загрузку</button>
                </div>
              )}
            </section>
          </main>
        </div>
      </div>

      <footer className="footer">
        <div className="inspector">
          {inst && selectedItem ? (
            <>
              <span className="inspector-name">{selectedItem.name}</span>
              <span className="inspector-dims">{dims(selectedItem)}</span>
              {selectedItem.mount !== 'wall' && (
                <>
                  <button onClick={() => rotateSelected(-15)}>Повернуть −15°</button>
                  <button onClick={() => rotateSelected(15)}>Повернуть +15°</button>
                </>
              )}
              {selectedItem.light === 'lamp' && (
                <button data-testid="lamp-toggle" onClick={toggleLamp}>{inst.lightOn ? 'Выключить светильник' : 'Включить светильник'}</button>
              )}
              {selectedItem.light === 'chandelier' && <span className="hints">Люстру включает выключатель комнаты</span>}
              <button className="danger" onClick={deleteSelected}>Удалить</button>
            </>
          ) : (
            <span className="hints">Нажмите на предмет в каталоге или перетащите его на план или в 3D.</span>
          )}
          <span className="spacer" />
          <span data-testid="message" role="status" className={message ? 'message' : undefined}>{message}</span>
        </div>
        <div className="hints">
          <kbd>R</kbd> поворот на 15° · <kbd>Shift</kbd>+<kbd>R</kbd> в другую сторону · <kbd>←↑↓→</kbd> на 1 см, с <kbd>Shift</kbd> на 10 см · <kbd>Alt</kbd> без сетки · <kbd>Esc</kbd> отмена переноса · <kbd>Delete</kbd> удалить · нажатие на дверь в 3D — переход
        </div>
      </footer>
    </>
  )
}
