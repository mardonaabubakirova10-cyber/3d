import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { CATEGORY_NAMES } from '../core/catalog'
import { materialById, MATERIALS, setRoomMaterial, setSurfaceMaterial, surfaceMaterialId, surfaceTitle } from '../core/finishes'
import { FLOOR_KINDS, floorTitle } from '../core/floors'
import { byId } from '../core/geometry'
import { USER_ITEMS } from '../core/techCatalog'
import type { CatalogItem, FloorCovering } from '../core/types'
import { applyFloor } from '../state/finishActions'
import { cancelDrag } from '../state/placementActions'
import { editorStore, useEditor } from '../state/editorStore'
import { projectStore, selectApartment, useProject } from '../state/projectStore'
import { finishTexture, floorTexture } from './textures'

// Быстрый выбор сверху: помещение, стены, пол и мебель в выпадающих панелях.

const previews = new Map<unknown, string>()

/** Образец с настоящим рисунком: та же текстура, что и в 3D. */
function picture(texture: { image: unknown }): string {
  let url = previews.get(texture)
  if (!url) previews.set(texture, (url = `url(${(texture.image as HTMLCanvasElement).toDataURL()})`))
  return url
}

/** Образцы красок и обоев; общие для верхней панели и боковой «Отделки стены». */
export function MaterialSwatches({ current, apply }: { current: string | null; apply: (id: string) => void }) {
  return (
    <>
      {([['paint', 'Краска'], ['wallpaper', 'Обои']] as const).map(([kind, title]) => (
        <div key={kind}>
          <h3>{title}</h3>
          <div className="swatches">
            {MATERIALS.filter((m) => m.kind === kind).map((m) => (
              <button
                key={m.id} className={m.id === current ? 'swatch active' : 'swatch'} aria-label={`${title}: ${m.name}`} title={m.name}
                aria-pressed={m.id === current} onClick={() => apply(m.id)}
                style={{ background: m.pattern ? `${picture(finishTexture(m))} center / 24px 24px` : m.colorHex }}
              />
            ))}
          </div>
        </div>
      ))}
    </>
  )
}

export function FloorSwatches({ current, apply }: { current: FloorCovering | null; apply: (floor: FloorCovering) => void }) {
  return (
    <>
      {FLOOR_KINDS.map((kind) => (
        <div key={kind.id}>
          <h3>{kind.name}</h3>
          <div className="swatches">
            {kind.colors.map((c) => {
              const active = current?.kind === kind.id && current.colorId === c.id
              return (
                <button
                  key={c.id} className={active ? 'swatch active' : 'swatch'} aria-label={`${kind.name}: ${c.name}`} title={c.name}
                  aria-pressed={active} onClick={() => apply({ kind: kind.id, colorId: c.id })}
                  style={{ background: `${picture(floorTexture(kind, c.colorHex))} center / ${kind.id === 'laminate' ? '110px' : '70px'}` }}
                />
              )
            })}
          </div>
        </div>
      ))}
    </>
  )
}

type Menu = 'room' | 'walls' | 'floor' | 'furniture'

export function TopPicker({ roomId, Card, children }: {
  roomId: string
  Card: ComponentType<{ item: CatalogItem; roomId: string }>
  /** Действия справа в том же ряду. */
  children?: ReactNode
}) {
  const apt = useProject(selectApartment)
  const wallId = useEditor((s) => s.selectedWallSurface)
  const dragging = useEditor((s) => !!s.draft)
  const [open, setOpen] = useState<Menu | null>(null)
  const [category, setCategory] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const room = byId(apt.rooms, roomId)
  const categories = [...new Set(USER_ITEMS.map((i) => i.category))]
  const shownCategory = category ?? categories[0]
  // перенос из панели на план: панель убирается с дороги
  if (dragging && open) setOpen(null)

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(null)
    }
    const escape = (e: KeyboardEvent) => { if (e.code === 'Escape') setOpen(null) }
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('keydown', escape)
    }
  }, [open])

  const paint = (materialId: string | null) => {
    if (wallId) {
      if (materialId !== surfaceMaterialId(apt, wallId, roomId)) projectStore.getState().tryApply(setSurfaceMaterial(wallId, roomId, materialId))
    } else if (room?.boundary.some((b) => surfaceMaterialId(apt, b.wallId, roomId) !== materialId)) {
      projectStore.getState().tryApply(setRoomMaterial(roomId, materialId))
    }
  }
  const walls = room?.boundary.map((b) => surfaceMaterialId(apt, b.wallId, roomId)) ?? []
  const wallCurrent = wallId ? surfaceMaterialId(apt, wallId, roomId) : walls.every((m) => m === walls[0]) ? walls[0] ?? null : null

  const trigger = (menu: Menu, icon: string, title: string, value: ReactNode, label: string) => (
    <button
      className={`pick pick-${menu}`} data-testid={`pick-${menu}`} aria-label={label} aria-expanded={open === menu}
      onClick={() => setOpen(open === menu ? null : menu)}
    >
      <span className="pick-icon" aria-hidden="true">{icon}</span>
      <span className="pick-text"><small>{title}</small><b>{value}</b></span>
      <span aria-hidden="true">▾</span>
    </button>
  )

  return (
    <div className="picker" ref={root}>
      {trigger('room', '🏠', 'Помещение', room?.name, 'Выбрать помещение')}
      {trigger('walls', '🎨', wallId ? 'Выбранная стена' : 'Все стены', materialById(wallCurrent)?.name ?? 'Выбрать', 'Выбрать отделку стен')}
      {trigger('floor', '🟫', 'Пол', floorTitle(room?.floor ?? null), 'Выбрать пол сверху')}
      {trigger('furniture', '🛋️', 'Мебель', `${USER_ITEMS.length} предметов`, 'Выбрать мебель сверху')}
      <span className="spacer" />
      {children}

      {open && (
        <div className={`pick-panel pick-panel-${open}`} data-testid="pick-panel" role="group" aria-label="Быстрый выбор">
          {open === 'room' && (
            <div className="room-chips">
              {apt.rooms.map((r) => (
                <button
                  key={r.id} className={r.id === roomId ? 'chip-btn active' : 'chip-btn'} aria-pressed={r.id === roomId}
                  onClick={() => { cancelDrag(); editorStore.getState().setActiveRoom(r.id); editorStore.getState().setMessage(null); setOpen(null) }}
                >{r.name}</button>
              ))}
            </div>
          )}
          {open === 'walls' && (
            <>
              <p className="muted">{wallId ? surfaceTitle(apt, roomId, wallId) : 'Красим все стены комнаты. Чтобы изменить одну, нажмите на неё на плане.'}</p>
              <MaterialSwatches current={wallCurrent} apply={paint} />
              <div className="actions"><button onClick={() => paint(null)}>Без отделки</button></div>
            </>
          )}
          {open === 'floor' && (
            <>
              <FloorSwatches current={room?.floor ?? null} apply={(f) => applyFloor(roomId, f)} />
              <div className="actions"><button disabled={!room?.floor} onClick={() => applyFloor(roomId, null)}>Без покрытия</button></div>
            </>
          )}
          {open === 'furniture' && (
            <>
              <div className="room-chips" role="group" aria-label="Вид мебели">
                {categories.map((c) => (
                  <button
                    key={c} className={c === shownCategory ? 'chip-btn active' : 'chip-btn'} aria-pressed={c === shownCategory}
                    onClick={() => setCategory(c)}
                  >{CATEGORY_NAMES[c] ?? c}</button>
                ))}
              </div>
              <div className="pick-cards">
                {USER_ITEMS.filter((i) => i.category === shownCategory).map((i) => <Card key={i.id} item={i} roomId={roomId} />)}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
