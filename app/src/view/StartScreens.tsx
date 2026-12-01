import { useMemo, useState } from 'react'
import { formatM2 } from '../core/geometry'
import { AREA_INPUT_MAX_M2, AREA_INPUT_MIN_M2, parseAreaInput, rankLayouts } from '../core/layoutSelect'
import { buildLayout, layoutById } from '../core/layouts'
import { editorStore, useEditor } from '../state/editorStore'
import { cancelReplace, chooseLayout, confirmReplace, goToLayouts } from '../state/startFlow'
import { ApartmentThumb } from './ApartmentThumb'

const ROOM_OPTIONS: { n: 1 | 2 | 3; label: string }[] = [
  { n: 1, label: '1 комната' },
  { n: 2, label: '2 комнаты' },
  { n: 3, label: '3 комнаты' },
]

/** Шаг 1: число жилых комнат и примерная площадь (7.1). */
export function ParamsScreen() {
  const rooms = useEditor((s) => s.startRooms)
  const areaText = useEditor((s) => s.startAreaText)
  const [error, setError] = useState<string | null>(null)

  return (
    <main className="start" data-testid="screen-params">
      <section className="start-card">
        <h1>Какая у вас квартира?</h1>
        <p className="lead">Выберите число жилых комнат и укажите примерную площадь. Затем подберём похожие планировки — пустые, без мебели.</p>

        <fieldset className="field" aria-label="Число жилых комнат">
          <legend>Жилые комнаты</legend>
          <div className="segmented" role="radiogroup">
            {ROOM_OPTIONS.map((o) => (
              <button
                key={o.n} role="radio" aria-checked={rooms === o.n}
                className={rooms === o.n ? 'seg active' : 'seg'}
                onClick={() => editorStore.getState().setStartRooms(o.n)}
              >{o.label}</button>
            ))}
          </div>
          <p className="help">Кухня-гостиная считается одной жилой комнатой; кухня, санузел и прихожая — не считаются.</p>
        </fieldset>

        <div className="field">
          <label htmlFor="area">Примерная площадь, м²</label>
          <div className="input-unit">
            <input
              id="area" inputMode="decimal" autoComplete="off" placeholder="например, 45"
              value={areaText} aria-invalid={error ? true : undefined} aria-describedby="area-help"
              onChange={(e) => { editorStore.getState().setStartAreaText(e.target.value); setError(null) }}
              onKeyDown={(e) => { if (e.key === 'Enter') setError(goToLayouts()) }}
            />
            <span className="unit">м²</span>
          </div>
          <p id="area-help" className="help">От {AREA_INPUT_MIN_M2} до {AREA_INPUT_MAX_M2} м². Это ориентир для подбора: точные размеры вы зададите на следующем шаге.</p>
          {error && <p className="error" role="alert" data-testid="area-error">{error}</p>}
        </div>

        <div className="actions">
          <button className="primary" onClick={() => setError(goToLayouts())}>Подобрать планировки</button>
        </div>
      </section>
    </main>
  )
}

/** Шаг 2: превью и выбор схемы (7.3, 7.5). */
export function LayoutScreen() {
  const rooms = useEditor((s) => s.startRooms)
  const areaText = useEditor((s) => s.startAreaText)
  const loaded = useEditor((s) => s.loadedLayoutId)
  const pending = useEditor((s) => s.pendingLayoutId)
  const parsed = parseAreaInput(areaText)
  const ranked = useMemo(() => (parsed.ok ? rankLayouts(rooms, parsed.value) : []), [rooms, parsed.ok, parsed.ok ? parsed.value : 0]) // eslint-disable-line react-hooks/exhaustive-deps
  const thumbs = useMemo(() => new Map(ranked.map((r) => [r.layout.id, buildLayout(r.layout.id)])), [ranked])

  if (!parsed.ok) {
    return (
      <main className="start" data-testid="screen-layout">
        <section className="start-card">
          <p className="error" role="alert">{parsed.error}</p>
          <div className="actions"><button onClick={() => editorStore.getState().setStage('params')}>Назад к параметрам</button></div>
        </section>
      </main>
    )
  }

  return (
    <main className="start wide" data-testid="screen-layout">
      <section className="start-head">
        <div>
          <h1>Выберите планировку</h1>
          <p className="lead">
            {ROOM_OPTIONS.find((o) => o.n === rooms)!.label}, около {formatM2(parsed.value)}. Это приблизительные варианты: их площадь не совпадает с введённой точно,
            и они не воспроизводят вашу квартиру. Размеры и проёмы уточните на следующем шаге.
          </p>
        </div>
        <button onClick={() => editorStore.getState().setStage('params')}>Назад к параметрам</button>
      </section>

      {pending && (
        <div className="confirm" role="alertdialog" aria-label="Замена планировки" data-testid="replace-confirm">
          <span>
            В квартире уже есть правки. Заменить её на «{layoutById(pending)?.title}»? Правки будут потеряны, отмена и повтор очистятся.
          </span>
          <button className="primary" onClick={confirmReplace}>Заменить</button>
          <button onClick={cancelReplace}>Оставить текущую</button>
        </div>
      )}

      <div className="layout-grid">
        {ranked.map(({ layout, actualM2, inRange, diffM2 }) => (
          <article key={layout.id} className={loaded === layout.id ? 'layout-card current' : 'layout-card'} data-testid={`layout-${layout.id}`}>
            <div className="thumb">{thumbs.get(layout.id) && <ApartmentThumb apt={thumbs.get(layout.id)!} />}</div>
            <div className="layout-info">
              <h2>{layout.title}{loaded === layout.id && <span className="chip">выбрана</span>}</h2>
              <p className="composition">{layout.composition}</p>
              <p className="facts" data-testid={`layout-area-${layout.id}`}>
                Площадь схемы: <b>{formatM2(actualM2)}</b>
                <span className="muted"> (вы указали {formatM2(parsed.value)}, {diffM2 >= 0 ? '+' : '−'}{Math.abs(diffM2).toFixed(1).replace('.', ',')} м²)</span>
              </p>
              <p className="muted">{inRange ? 'Подходит по площади' : 'Ближайший вариант по площади'} · обычно {layout.rangeM2[0]}–{layout.rangeM2[1]} м²</p>
              <button className="primary" onClick={() => chooseLayout(layout.id)}>
                {loaded === layout.id ? 'Продолжить с этой схемой' : 'Выбрать эту схему'}
              </button>
            </div>
          </article>
        ))}
      </div>
    </main>
  )
}
