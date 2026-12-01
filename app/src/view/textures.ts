import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import type { Daylight } from '../core/daylight'
import type { FinishMaterial } from '../core/finishes'
import type { FloorKind } from '../core/floors'

// Процедурные текстуры без загрузки файлов: обои (этап 12) и вид за окном (этап 20).

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!]
}

const finishCache = new Map<string, CanvasTexture>()

/** Один раппорт обоев; повтор по стене задают UV в сантиметрах (SPEC §13). */
export function finishTexture(m: FinishMaterial): CanvasTexture {
  const cached = finishCache.get(m.id)
  if (cached) return cached
  const s = 256
  const [c, g] = canvas(s, s)
  g.fillStyle = m.colorHex
  g.fillRect(0, 0, s, s)
  g.fillStyle = g.strokeStyle = m.accentHex ?? m.colorHex
  const circle = (x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill() }
  if (m.pattern === 'stripes') g.fillRect(0, 0, s * 0.4, s)
  if (m.pattern === 'dots') { circle(s * 0.25, s * 0.25, s * 0.12); circle(s * 0.75, s * 0.75, s * 0.12) }
  if (m.pattern === 'check') { g.globalAlpha = 0.5; g.fillRect(0, 0, s / 2, s); g.fillRect(0, 0, s, s / 2) }
  if (m.pattern === 'diamonds') {
    g.beginPath()
    g.moveTo(s / 2, s * 0.08); g.lineTo(s * 0.92, s / 2); g.lineTo(s / 2, s * 0.92); g.lineTo(s * 0.08, s / 2)
    g.fill()
  }
  if (m.pattern === 'leaves') {
    for (const [x, y, a] of [[0.28, 0.28, 0.7], [0.72, 0.62, -0.7], [0.35, 0.82, 1.9]]) {
      g.beginPath(); g.ellipse(x * s, y * s, s * 0.15, s * 0.065, a, 0, Math.PI * 2); g.fill()
    }
  }
  const t = new CanvasTexture(c)
  t.wrapS = t.wrapT = RepeatWrapping
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  finishCache.set(m.id, t)
  return t
}

const floorCache = new Map<string, CanvasTexture>()

/** Один повтор покрытия пола; физический размер задают UV пола (задача 23.2). */
export function floorTexture(kind: FloorKind, colorHex: string): CanvasTexture {
  const key = kind.id + colorHex
  const cached = floorCache.get(key)
  if (cached) return cached
  const w = 512
  const h = Math.round((w * kind.repeatDepthCm) / kind.repeatWidthCm)
  const [c, g] = canvas(w, h)
  let state = 7919
  const rnd = () => (state = (state * 16807) % 2147483647) / 2147483647
  // светлее или темнее основного цвета на долю k
  const speck = (k: number, x: number, y: number, sw: number, sh: number) => {
    g.fillStyle = k > 0 ? `rgba(255,255,255,${k})` : `rgba(0,0,0,${-k})`
    g.fillRect(x, y, sw, sh)
  }
  g.fillStyle = colorHex
  g.fillRect(0, 0, w, h)
  if (kind.id === 'laminate') {
    const row = h / 4
    for (let i = 0; i < 4; i++) {
      // стыки соседних рядов смещены; доска переходит через край повтора без шва
      const joint = ((i * 0.37) % 1) * w
      speck((rnd() - 0.5) * 0.16, 0, i * row, w, row)
      for (let n = 0; n < 26; n++) speck((rnd() - 0.55) * 0.18, rnd() * w, i * row + rnd() * row, 40 + rnd() * 180, 1 + rnd() * 2)
      speck(-0.35, 0, i * row, w, 2)
      speck(-0.35, joint, i * row, 2, row)
    }
  } else if (kind.id === 'linoleum') {
    for (let n = 0; n < 2600; n++) speck((rnd() - 0.5) * 0.28, rnd() * w, rnd() * h, 2 + rnd() * 5, 2 + rnd() * 5)
  } else {
    for (let n = 0; n < 24000; n++) speck((rnd() - 0.5) * 0.4, rnd() * w, rnd() * h, 3, 3)
  }
  const t = new CanvasTexture(c)
  t.wrapS = t.wrapT = RepeatWrapping
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  floorCache.set(key, t)
  return t
}

/** Вид за окном: небо, солнце или луна, звёзды, дома, деревья и земля. seed различает окна. */
export function outsideTexture(light: Daylight, seed: number): CanvasTexture {
  const w = 512
  const h = 512
  const [c, g] = canvas(w, h)
  let state = seed * 2654435761 + 12345
  const rnd = () => ((state = (state * 16807) % 2147483647) / 2147483647)
  const horizon = h * 0.66
  const sky = g.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, light.skyTop)
  sky.addColorStop(1, light.skyHorizon)
  g.fillStyle = sky
  g.fillRect(0, 0, w, horizon)
  const circle = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill()
  }
  g.globalAlpha = light.night
  for (let i = 0; i < 90; i++) circle(rnd() * w, rnd() * horizon * 0.8, rnd() * 1.4 + 0.4, '#ffffff')
  g.globalAlpha = 1
  const bx = w * (0.5 - light.direction[0] * 0.4)
  const by = horizon * (1 - light.direction[1] * 0.85)
  circle(bx, by, light.body === 'sun' ? 30 : 22, light.body === 'sun' ? '#fff2b8' : '#e8edf8')
  if (light.body === 'moon') circle(bx + 9, by - 6, 18, light.skyTop)
  const shade = 1 - light.night * 0.75
  const tone = (r: number, gr: number, b: number) => `rgb(${r * shade} ${gr * shade} ${b * shade})`
  for (let x = -20; x < w; x += 70 + rnd() * 60) {
    const bw = 55 + rnd() * 45
    const bh = 60 + rnd() * 120
    g.fillStyle = [tone(196, 160, 140), tone(170, 182, 196), tone(205, 196, 168)][Math.floor(rnd() * 3)]
    g.fillRect(x, horizon - bh, bw, bh)
    for (let wy = horizon - bh + 12; wy < horizon - 14; wy += 24) {
      for (let wx = x + 9; wx < x + bw - 12; wx += 20) {
        const lit = rnd() < 0.4 && light.night > 0.5
        g.fillStyle = lit ? '#ffd37a' : tone(90, 112, 138)
        g.fillRect(wx, wy, 10, 13)
      }
    }
  }
  g.fillStyle = light.ground
  g.fillRect(0, horizon, w, h - horizon)
  for (let i = 0; i < 6; i++) {
    const x = rnd() * w
    const y = horizon + 14 + rnd() * 60
    g.fillStyle = tone(110, 80, 56)
    g.fillRect(x - 4, y - 30, 8, 34)
    circle(x, y - 48, 22 + rnd() * 14, tone(72, 128, 70))
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}
