import { useRef, useState } from 'react'
import { applyProject, clearAutosave, downloadProject, openProjectText, readAutosave } from '../state/persist'
import { useEditor } from '../state/editorStore'

/** Кнопки «Сохранить» и «Открыть» в шапке: проект переносится файлом между браузерами и компьютерами. */
export function ProjectMenu() {
  const hasProject = useEditor((s) => s.loadedLayoutId !== null)
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)

  const onFile = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 5_000_000) { setError('Файл слишком большой для проекта.'); return }
    const res = openProjectText(await file.text())
    setError(res.ok ? null : res.error)
  }

  return (
    <div className="history project-menu">
      <button disabled={!hasProject} onClick={() => downloadProject()} title="Скачать проект файлом" data-testid="project-save">Сохранить</button>
      <button onClick={() => input.current?.click()} title="Открыть проект из файла" data-testid="project-open">Открыть</button>
      <input
        ref={input} type="file" accept=".json,application/json" hidden data-testid="project-file"
        onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = '' }}
      />
      {error && <span className="project-error" role="alert" data-testid="project-error">{error}</span>}
    </div>
  )
}

/** На первом шаге: предложение продолжить проект, сохранённый в этом браузере. */
export function RestoreBanner() {
  const [saved, setSaved] = useState(() => readAutosave())
  const stage = useEditor((s) => s.loadedLayoutId)
  if (!saved || stage !== null) return null
  const when = saved.savedAt ? new Date(saved.savedAt).toLocaleString('ru-RU') : ''
  return (
    <div className="restore-banner" role="status" data-testid="restore-banner">
      <span>Найден сохранённый проект{when ? ` от ${when}` : ''}.</span>
      <button className="primary" data-testid="restore-continue" onClick={() => applyProject(saved)}>Продолжить</button>
      <button data-testid="restore-discard" onClick={() => { clearAutosave(); setSaved(null) }}>Начать заново</button>
    </div>
  )
}
