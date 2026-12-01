import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { proposeChange } from '../core/change'
import { AREA_LABEL_GROSS, AREA_LABEL_NET, formatM2 } from '../core/geometry'
import {
  describeIssue, moveWallLine, setCeilingHeight, summarizeChange, wallInfo, type WallInfo,
} from '../core/geometryEdit'
import { parseCmInput } from '../core/input'
import { layoutById } from '../core/layouts'
import { OPENING_LIMITS, openingInfo, setDoorSwing, updateOpening, type OpeningInfo } from '../core/openingEdit'
import { techItem } from '../core/techCatalog'
import type { Apartment, Room } from '../core/types'
import { editorStore, useEditor } from '../state/editorStore'
import { projectStore, selectApartment, useProject } from '../state/projectStore'
import { PlanSvg, type PlanSetup } from './PlanSvg'

const MAX_SHIFT_CM = 1000
const SNAP_CM = 5
const MAX_ISSUES_SHOWN = 3
const REVERT = 'Изменение не применено. Квартира осталась прежней.'

const names = (rooms: Room[]) => rooms.map((r) => `«${r.name}»`).join(', ')
const cm = (v: number) => Math.round(v)

/** Подпись направления сдвига: куда уходит стена и какие комнаты при этом сжимаются (§9). */
function directionLabel(info: WallInfo, sign: -1 | 1): { arrow: string; text: string } {
  const toward = sign === -1 ? info.negativeRooms : info.positiveRooms
  const other = sign === -1 ? info.positiveRooms : info.negativeRooms
  const arrow = info.horizontal ? (sign === -1 ? '↑ Вверх' : '↓ Вниз') : sign === -1 ? '← Влево' : '→ Вправо'
  if (toward.length && other.length) return { arrow, text: `в сторону ${names(toward)}` }
  return { arrow, text: toward.length ? 'внутрь' : 'наружу' }
}

type Notice = { kind: 'ok' | 'error'; text: string } | null
type DragState =
  | { kind: 'wall'; wallId: string; horizontal: boolean; xCm: number; zCm: number }
  | { kind: 'opening'; openingId: string; ax: number; az: number; ux: number; uz: number; along0: number; from0: number }

interface OpeningDraft { from: string; width: string; height: string }

/** Шаг «Настройка»: вся квартира, размеры в см, стены, проёмы, высота потолка (этапы 8–9). */
export function SetupScreen() {
  const apt = useProject(selectApartment)
  const loaded = useEditor((s) => s.loadedLayoutId)
  const activeRoomId = useEditor((s) => s.activeRoomId)
  const [wallId, setWallId] = useState<string | null>(null)
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [dir, setDir] = useState<-1 | 1>(1)
  const [amountText, setAmountText] = useState('')
  const [oDraft, setODraft] = useState<OpeningDraft>({ from: '', width: '', height: '' })
  const [dragging, setDragging] = useState(false)
  const [notice, setNotice] = useState<Notice>(null)
  const [ceilingText, setCeilingText] = useState(String(apt.ceilingHeightCm))
  const drag = useRef<DragState | null>(null)

  // ---- стена (этап 8)
  const info = useMemo(() => (wallId ? wallInfo(apt, wallId) : null), [apt, wallId])
  const amount = parseCmInput(amountText, 0, MAX_SHIFT_CM, 'Сдвиг')
  const delta = amount.ok ? dir * amount.value : 0
  const wallProposal = useMemo(
    () => (info && amount.ok && amount.value > 0 ? proposeChange(apt, moveWallLine(info.wallId, dir * amount.value), techItem) : null),
    [apt, info, amount.ok, amount.ok ? amount.value : 0, dir], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const summary = useMemo(() => (wallProposal ? summarizeChange(apt, wallProposal.candidate) : null), [apt, wallProposal])
  const wallIssues = wallProposal && !wallProposal.ok ? wallProposal.issues.map((i) => describeIssue(wallProposal.candidate, i)) : []

  // ---- проём (этап 9)
  const oInfo: OpeningInfo | null = useMemo(() => (openingId ? openingInfo(apt, openingId) : null), [apt, openingId])
  const limits = oInfo ? OPENING_LIMITS[oInfo.opening.type] : null
  const oFrom = parseCmInput(oDraft.from, -1000, 5000, 'Расстояние до угла')
  const oWidth = limits ? parseCmInput(oDraft.width, limits.width[0], limits.width[1], 'Ширина') : null
  const oHeight = limits ? parseCmInput(oDraft.height, limits.height[0], limits.height[1], 'Высота') : null
  const openingPatch = useMemo(() => {
    if (!oInfo || !oFrom.ok || !oWidth?.ok || !oHeight?.ok) return null
    const patch: { fromStartCm?: number; widthCm?: number; heightCm?: number } = {}
    if (oFrom.value !== cm(oInfo.fromStartCm)) patch.fromStartCm = oFrom.value
    if (oWidth.value !== oInfo.opening.widthCm) patch.widthCm = oWidth.value
    if (oHeight.value !== oInfo.opening.heightCm) patch.heightCm = oHeight.value
    return Object.keys(patch).length ? patch : null
  }, [oInfo, oFrom, oWidth, oHeight])
  const openingProposal = useMemo(
    () => (oInfo && openingPatch ? proposeChange(apt, updateOpening(oInfo.opening.id, openingPatch), techItem) : null),
    [apt, oInfo, openingPatch],
  )
  const openingIssues = openingProposal && !openingProposal.ok ? openingProposal.issues.map((i) => describeIssue(openingProposal.candidate, i)) : []
  const fieldErrors = [oFrom, oWidth, oHeight].flatMap((r) => (r && !r.ok ? [r.error] : []))

  // поля проёма заполняются текущими значениями при выборе и после каждого изменения проекта
  const oSig = oInfo ? `${oInfo.opening.id}|${oInfo.opening.offsetCm}|${oInfo.opening.widthCm}|${oInfo.opening.heightCm}|${oInfo.clearStartCm}` : ''
  const [filledSig, setFilledSig] = useState('')
  if (filledSig !== oSig) {
    setFilledSig(oSig)
    if (oInfo) setODraft({ from: String(cm(oInfo.fromStartCm)), width: String(oInfo.opening.widthCm), height: String(oInfo.opening.heightCm) })
  }

  const [filledCeiling, setFilledCeiling] = useState(apt.ceilingHeightCm)
  if (filledCeiling !== apt.ceilingHeightCm) {
    setFilledCeiling(apt.ceilingHeightCm)
    setCeilingText(String(apt.ceilingHeightCm))
  }

  const previewApt = (wallProposal ?? openingProposal)?.candidate ?? null
  const resetShift = () => { setAmountText(''); setDir(1) }
  const resetOpening = () => {
    if (oInfo) setODraft({ from: String(cm(oInfo.fromStartCm)), width: String(oInfo.opening.widthCm), height: String(oInfo.opening.heightCm) })
  }
  const clearSelection = () => { setWallId(null); setOpeningId(null); resetShift() }

  const applyShift = (p = wallProposal, d = delta) => {
    if (!info || !p) return
    if (!p.ok) { setNotice({ kind: 'error', text: REVERT }); return }
    const res = projectStore.getState().tryApply(moveWallLine(info.wallId, d), [])
    if (res.ok) {
      setNotice({ kind: 'ok', text: `Стена сдвинута на ${Math.abs(d)} см` })
      resetShift()
    } else setNotice({ kind: 'error', text: REVERT })
  }

  const applyOpening = (p = openingProposal, patch = openingPatch) => {
    if (!oInfo || !p || !patch) return
    if (!p.ok) { setNotice({ kind: 'error', text: REVERT }); return }
    const res = projectStore.getState().tryApply(updateOpening(oInfo.opening.id, patch))
    setNotice(res.ok ? { kind: 'ok', text: oInfo.shared ? 'Проём обновлён: общая дверь изменилась в обеих комнатах' : 'Проём обновлён' } : { kind: 'error', text: REVERT })
  }

  const applySwing = (patch: { hinge?: 'start' | 'end'; swing?: 'left' | 'right' }) => {
    if (!oInfo) return
    const p = proposeChange(apt, setDoorSwing(oInfo.opening.id, patch), techItem)
    if (!p.ok) {
      const reasons = p.issues.slice(0, MAX_ISSUES_SHOWN).map((i) => describeIssue(p.candidate, i)).join('. ')
      setNotice({ kind: 'error', text: `${reasons}. Створка осталась прежней.` })
      return
    }
    projectStore.getState().tryApply(setDoorSwing(oInfo.opening.id, patch))
    setNotice({ kind: 'ok', text: 'Створка переключена' })
  }

  // перетаскивание: предпросмотр во время движения, применение при отпускании (§9)
  const latest = useRef({ wallProposal, delta, applyShift, openingProposal, openingPatch, applyOpening })
  useLayoutEffect(() => { latest.current = { wallProposal, delta, applyShift, openingProposal, openingPatch, applyOpening } })
  const plan: PlanSetup = {
    previewApt,
    highlightIds: [wallProposal, openingProposal].flatMap((p) => (p && !p.ok ? p.issues.flatMap((i) => i.objectIds) : [])),
    selectedWallId: wallId,
    selectedOpeningId: openingId,
    dragging,
    onSelectWall: (id) => { setWallId(id); setOpeningId(null); setNotice(null) },
    onSelectOpening: (id) => { setOpeningId(id); setWallId(null); resetShift(); setNotice(null) },
    onWallDragStart: (id, p) => {
      const w = wallInfo(projectStore.getState().history.present, id)
      if (!w) return
      drag.current = { kind: 'wall', wallId: id, horizontal: w.horizontal, xCm: p.xCm, zCm: p.zCm }
      setDragging(true)
    },
    onOpeningDragStart: (id, p) => {
      const cur = projectStore.getState().history.present
      const o = openingInfo(cur, id)
      const wall = o && cur.walls.find((w) => w.id === o.opening.wallId)
      const a = wall && cur.vertices.find((v) => v.id === wall.startVertexId)
      const b = wall && cur.vertices.find((v) => v.id === wall.endVertexId)
      if (!o || !a || !b) return
      const len = Math.hypot(b.xCm - a.xCm, b.zCm - a.zCm)
      const ux = (b.xCm - a.xCm) / len
      const uz = (b.zCm - a.zCm) / len
      drag.current = { kind: 'opening', openingId: id, ax: a.xCm, az: a.zCm, ux, uz, along0: (p.xCm - a.xCm) * ux + (p.zCm - a.zCm) * uz, from0: cm(o.fromStartCm) }
      setDragging(true)
    },
    onDrag: (p, snap) => {
      const d = drag.current
      if (!d) return
      if (d.kind === 'wall') {
        let shift = d.horizontal ? p.zCm - d.zCm : p.xCm - d.xCm
        if (snap) shift = Math.round(shift / SNAP_CM) * SNAP_CM
        shift = Math.round(shift)
        if (Math.abs(shift) < SNAP_CM) { setAmountText(''); return }
        setDir(shift < 0 ? -1 : 1)
        setAmountText(String(Math.min(MAX_SHIFT_CM, Math.abs(shift))))
      } else {
        let shift = (p.xCm - d.ax) * d.ux + (p.zCm - d.az) * d.uz - d.along0
        if (snap) shift = Math.round(shift / SNAP_CM) * SNAP_CM
        setODraft((cur) => ({ ...cur, from: String(d.from0 + Math.round(shift)) }))
      }
    },
    onDragEnd: () => {
      const d = drag.current
      if (!d) return
      drag.current = null
      setDragging(false)
      const l = latest.current
      if (d.kind === 'wall') {
        if (!l.wallProposal) return
        if (l.wallProposal.ok) l.applyShift(l.wallProposal, l.delta)
        else { setNotice({ kind: 'error', text: REVERT }); resetShift() }
      } else {
        if (!l.openingProposal) return
        if (l.openingProposal.ok) l.applyOpening(l.openingProposal, l.openingPatch)
        else { setNotice({ kind: 'error', text: REVERT }); resetOpening() }
      }
    },
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) return
      if (e.key === 'Escape') { setWallId(null); setOpeningId(null); resetShift(); drag.current = null; setDragging(false) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const applyCeiling = () => {
    const parsed = parseCmInput(ceilingText, 0, 100000, 'Высота потолка')
    if (!parsed.ok) { setNotice({ kind: 'error', text: parsed.error }); return }
    const p = proposeChange(apt, setCeilingHeight(parsed.value, techItem), techItem)
    if (!p.ok) {
      setNotice({ kind: 'error', text: `${p.issues.slice(0, MAX_ISSUES_SHOWN).map((i) => describeIssue(p.candidate, i)).join('. ')}. Высота не изменена.` })
      return
    }
    projectStore.getState().tryApply(setCeilingHeight(parsed.value, techItem))
    setNotice({ kind: 'ok', text: `Высота потолка: ${parsed.value} см` })
  }

  if (!loaded || !activeRoomId) return null
  const layout = layoutById(loaded)
  const previewing = wallProposal ?? openingProposal

  return (
    <main className="setup" data-testid="screen-setup">
      <section className="setup-plan" aria-label="План квартиры">
        <PlanSvg roomId={activeRoomId} setup={plan} />
        {previewing && <span className="pane-title preview-chip" data-testid="preview-chip">Предпросмотр{previewing.ok ? '' : ' · нельзя применить'}</span>}
      </section>

      <aside className="setup-side">
        <div>
          <h1>Настройка квартиры</h1>
          <p className="muted">Схема {layout?.title}: {layout?.composition}. Мебели пока нет. Выберите стену, окно или дверь на плане и измените числом или мышью.</p>
        </div>

        <TotalAreas apt={apt} area={summary} />

        {oInfo && limits ? (
          <section className="panel" data-testid="opening-panel" aria-label="Выбранный проём">
            <h2>{oInfo.opening.type === 'door' ? 'Дверь' : 'Окно'}{oInfo.shared ? ' (общая)' : ''}</h2>
            <p className="muted" data-testid="opening-desc">
              {oInfo.shared
                ? `Между ${oInfo.rooms.map((r) => `«${r.name}»`).join(" и ")}: один проём, он виден в обеих комнатах.`
                : `Во внешней стене комнаты ${names(oInfo.rooms)}.`}
              {' '}Расстояния чистые, между поверхностями стен. Перенос на другую стену не поддерживается.
            </p>
            <div className="field">
              <label htmlFor="o-from">От {oInfo.horizontal ? 'левого' : 'верхнего'} угла, см</label>
              <div className="input-unit">
                <input id="o-from" data-testid="opening-from" inputMode="decimal" autoComplete="off" value={oDraft.from}
                  aria-invalid={oFrom.ok ? undefined : true}
                  onChange={(e) => { setODraft({ ...oDraft, from: e.target.value }); setNotice(null) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') applyOpening() }} />
                <span className="unit">см</span>
              </div>
              <p className="help" data-testid="opening-to-end">До {oInfo.horizontal ? 'правого' : 'нижнего'} угла: {cm(oInfo.toEndCm)} см</p>
            </div>
            <div className="two-cols">
              <div className="field">
                <label htmlFor="o-width">Ширина, см</label>
                <div className="input-unit">
                  <input id="o-width" data-testid="opening-width" inputMode="decimal" autoComplete="off" value={oDraft.width}
                    aria-invalid={oWidth?.ok === false ? true : undefined}
                    onChange={(e) => { setODraft({ ...oDraft, width: e.target.value }); setNotice(null) }}
                    onKeyDown={(e) => { if (e.key === 'Enter') applyOpening() }} />
                  <span className="unit">см</span>
                </div>
                <p className="help">{limits.width[0]}–{limits.width[1]}</p>
              </div>
              <div className="field">
                <label htmlFor="o-height">Высота, см</label>
                <div className="input-unit">
                  <input id="o-height" data-testid="opening-height" inputMode="decimal" autoComplete="off" value={oDraft.height}
                    aria-invalid={oHeight?.ok === false ? true : undefined}
                    onChange={(e) => { setODraft({ ...oDraft, height: e.target.value }); setNotice(null) }}
                    onKeyDown={(e) => { if (e.key === 'Enter') applyOpening() }} />
                  <span className="unit">см</span>
                </div>
                <p className="help">{limits.height[0]}–{limits.height[1]}</p>
              </div>
            </div>
            {fieldErrors.length > 0 && <div className="error" role="alert" data-testid="opening-field-error">{fieldErrors.map((t, i) => <div key={i}>{t}</div>)}</div>}
            {openingIssues.length > 0 && (
              <div className="error" role="alert" data-testid="opening-error">
                <b>Нельзя применить:</b>
                <ul>{openingIssues.slice(0, MAX_ISSUES_SHOWN).map((t, i) => <li key={i}>{t}</li>)}</ul>
              </div>
            )}
            {oInfo.opening.type === 'door' && <SwingControls info={oInfo} onChange={applySwing} />}
            <div className="actions">
              <button className="primary" data-testid="apply-opening" disabled={!openingProposal || !openingProposal.ok} onClick={() => applyOpening()}>Применить</button>
              <button onClick={() => { resetOpening(); setNotice(null) }} disabled={!openingPatch}>Сбросить</button>
              <button onClick={clearSelection}>Снять выбор</button>
            </div>
          </section>
        ) : (
          <section className="panel" data-testid="wall-panel" aria-label="Выбранная стена">
            {!info ? (
              <p className="muted">Ничего не выбрано. Нажмите на стену, окно или дверь на плане: выбранное подсветится.</p>
            ) : (
              <>
                <h2>{info.exterior ? 'Внешняя стена' : 'Общая стена'}</h2>
                <p className="muted" data-testid="wall-desc">
                  {info.exterior
                    ? `Граничит с комнатой ${names([...info.negativeRooms, ...info.positiveRooms])}`
                    : `Между ${names(info.negativeRooms)} и ${names(info.positiveRooms)}`}
                  . Длина куска {cm(info.lengthCm)} см, толщина {info.thicknessCm} см.
                  {info.chainSize > 1 && ` Стена идёт вдоль нескольких комнат (кусков: ${info.chainSize}) и сдвигается целиком.`}
                  {info.exterior && ' Сдвиг внешней стены меняет площадь квартиры.'}
                </p>
                <div className="segmented" role="radiogroup" aria-label="Направление сдвига">
                  {([-1, 1] as const).map((s) => {
                    const l = directionLabel(info, s)
                    return (
                      <button
                        key={s} role="radio" aria-checked={dir === s} data-testid={`shift-dir-${s === -1 ? 'neg' : 'pos'}`}
                        className={dir === s ? 'seg active' : 'seg'} onClick={() => setDir(s)}
                      ><span>{l.arrow}</span><small>{l.text}</small></button>
                    )
                  })}
                </div>
                <div className="field">
                  <label htmlFor="shift">Сдвинуть на, см</label>
                  <div className="input-unit">
                    <input
                      id="shift" data-testid="shift-amount" inputMode="decimal" autoComplete="off" placeholder="например, 30"
                      value={amountText} aria-invalid={amountText && !amount.ok ? true : undefined}
                      onChange={(e) => { setAmountText(e.target.value); setNotice(null) }}
                      onKeyDown={(e) => { if (e.key === 'Enter') applyShift() }}
                    />
                    <span className="unit">см</span>
                  </div>
                  {amountText && !amount.ok && <p className="error" role="alert">{amount.error}</p>}
                </div>

                {wallProposal && summary && (
                  <div className="preview" data-testid="shift-preview" aria-live="polite">
                    <h3>Что изменится</h3>
                    <ul>
                      {summary.rooms.map((r) => (
                        <li key={r.roomId}>
                          <b>{r.name}</b>: {cm(r.beforeWidthCm)} × {cm(r.beforeDepthCm)} → {r.afterWidthCm === null ? '—' : `${cm(r.afterWidthCm)} × ${cm(r.afterDepthCm!)}`} см
                        </li>
                      ))}
                      {summary.rooms.length === 0 && <li>Размеры комнат не меняются</li>}
                    </ul>
                    <p className="muted" data-testid="preview-areas">
                      Сумма чистых площадей: {formatM2(summary.netBeforeM2)} → {formatM2(summary.netAfterM2)}
                      {Math.abs(summary.grossAfterM2 - summary.grossBeforeM2) > 0.0001 && <><br />{AREA_LABEL_GROSS}: {formatM2(summary.grossBeforeM2)} → {formatM2(summary.grossAfterM2)}</>}
                    </p>
                    {wallIssues.length > 0 && (
                      <div className="error" role="alert" data-testid="shift-error">
                        <b>Нельзя применить:</b>
                        <ul>{wallIssues.slice(0, MAX_ISSUES_SHOWN).map((t, i) => <li key={i}>{t}</li>)}</ul>
                        {wallIssues.length > MAX_ISSUES_SHOWN && <span>и ещё {wallIssues.length - MAX_ISSUES_SHOWN}</span>}
                      </div>
                    )}
                  </div>
                )}
                <div className="actions">
                  <button className="primary" data-testid="apply-shift" disabled={!wallProposal || !wallProposal.ok} onClick={() => applyShift()}>Применить</button>
                  <button onClick={() => { resetShift(); setNotice(null) }} disabled={!amountText}>Сбросить</button>
                  <button onClick={clearSelection}>Снять выбор</button>
                </div>
              </>
            )}
          </section>
        )}

        <section className="panel" aria-label="Высота потолка">
          <h2>Высота потолка</h2>
          <div className="field">
            <label htmlFor="ceiling">Для всей квартиры, см</label>
            <div className="input-unit">
              <input
                id="ceiling" data-testid="ceiling-input" inputMode="decimal" autoComplete="off" value={ceilingText}
                onChange={(e) => { setCeilingText(e.target.value); setNotice(null) }}
                onKeyDown={(e) => { if (e.key === 'Enter') applyCeiling() }}
              />
              <span className="unit">см</span>
            </div>
            <p className="help">От 220 до 400 см. Окна и двери не должны оказаться выше потолка.</p>
          </div>
          <div className="actions"><button data-testid="apply-ceiling" onClick={applyCeiling}>Применить высоту</button></div>
        </section>

        {notice && <p className={notice.kind === 'ok' ? 'notice ok' : 'error'} role="status" data-testid="setup-notice">{notice.text}</p>}

        <div className="actions">
          <button onClick={() => editorStore.getState().setStage('layout')}>Назад к схемам</button>
          <button className="primary" onClick={() => editorStore.getState().setStage('interior')}>Далее: интерьер</button>
        </div>
      </aside>
    </main>
  )
}

/** Сторона петель и направление открывания створки (9.5): применяются сразу, с проверкой мебели. */
function SwingControls({ info, onChange }: { info: OpeningInfo; onChange: (p: { hinge?: 'start' | 'end'; swing?: 'left' | 'right' }) => void }) {
  const o = info.opening
  const swing = o.swing ?? 'left'
  const hinge = o.hinge ?? 'start'
  const roomsFor = (side: 'left' | 'right') => {
    const rooms = side === 'left' ? info.leftRooms : info.rightRooms
    return rooms.length ? `в ${names(rooms)}` : 'наружу'
  }
  const startWord = info.horizontal ? 'слева' : 'сверху'
  const endWord = info.horizontal ? 'справа' : 'снизу'
  return (
    <div className="field" data-testid="swing-controls">
      <span className="label-like">Открывание</span>
      <div className="segmented" role="radiogroup" aria-label="Куда открывается дверь">
        {(['left', 'right'] as const).map((s) => (
          <button key={s} role="radio" aria-checked={swing === s} data-testid={`swing-${s}`} className={swing === s ? 'seg active' : 'seg'} onClick={() => swing !== s && onChange({ swing: s })}>
            {roomsFor(s)}
          </button>
        ))}
      </div>
      <span className="label-like">Петли</span>
      <div className="segmented" role="radiogroup" aria-label="Сторона петель">
        {(['start', 'end'] as const).map((h) => (
          <button key={h} role="radio" aria-checked={hinge === h} data-testid={`hinge-${h}`} className={hinge === h ? 'seg active' : 'seg'} onClick={() => hinge !== h && onChange({ hinge: h })}>
            {h === 'start' ? startWord : endWord}
          </button>
        ))}
      </div>
    </div>
  )
}

function TotalAreas({ apt, area }: { apt: Apartment; area: ReturnType<typeof summarizeChange> | null }) {
  const base = useMemo(() => summarizeChange(apt, apt), [apt])
  return (
    <dl className="areas">
      <dt>{AREA_LABEL_NET}</dt><dd data-testid="area-net">{formatM2(base.netBeforeM2)}</dd>
      <dt>{AREA_LABEL_GROSS}</dt><dd data-testid="area-gross">{formatM2(base.grossBeforeM2)}</dd>
      {area && <dt className="preview-note">С учётом предпросмотра: {formatM2(area.netAfterM2)} · {formatM2(area.grossAfterM2)}</dt>}
    </dl>
  )
}
