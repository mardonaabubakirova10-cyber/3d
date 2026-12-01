// Время суток (этап 20, D-12): направление, цвет и сила солнца или луны, небо и заполняющий свет.
// Чистая функция часа; состояние часа не входит в проект и историю отмены.

type Rgb = [number, number, number]

export interface Daylight {
  /** Единичное направление НА светило: x — восток, y — вверх, z — юг. */
  direction: [number, number, number]
  body: 'sun' | 'moon'
  color: string
  intensity: number
  ambient: number
  skyTop: string
  skyHorizon: string
  ground: string
  /** 0 днём, 1 ночью: звёзды и огни в окнах домов. */
  night: number
}

const hex = ([r, g, b]: Rgb) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const smooth = (lo: number, hi: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

export function daylight(hours: number): Daylight {
  const h = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : 12
  const angle = ((h - 6) / 12) * Math.PI // 6 ч — восход, 18 ч — закат
  const height = Math.sin(angle) // высота солнца: −1…1
  const day = smooth(-0.1, 0.25, height)
  const warm = 1 - smooth(0.1, 0.6, height) // у горизонта свет теплее
  const body = height >= 0 ? 'sun' : 'moon'
  const turn = body === 'sun' ? angle : angle - Math.PI
  const x = Math.cos(turn)
  const y = Math.max(0.08, Math.abs(height) * 0.85)
  const z = 0.45
  const len = Math.hypot(x, y, z)
  const dusk = smooth(0, 0.35, Math.abs(height))
  return {
    direction: [x / len, y / len, z / len],
    body,
    color: hex(body === 'sun' ? mix([255, 250, 240], [255, 160, 90], warm) : [150, 180, 255]),
    // у горизонта оба светила гаснут, поэтому смена солнца на луну не даёт скачка
    intensity: (body === 'sun' ? 2.8 : 0.35) * dusk,
    ambient: 0.18 + 1.25 * day,
    skyTop: hex(mix([8, 12, 32], [98, 164, 232], day)),
    skyHorizon: hex(mix(mix([24, 32, 62], [206, 228, 248], day), [248, 170, 112], (1 - dusk) * 0.8)),
    ground: hex(mix([22, 32, 26], [128, 160, 104], day)),
    night: 1 - day,
  }
}

/** Подпись часа с шагом ползунка 15 минут; 24:00 показывается как 00:00. */
export function formatHour(hours: number): string {
  const minutes = Math.round(hours * 60) % (24 * 60)
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export const TIME_PRESETS = [
  { id: 'morning', name: 'Утро', hours: 7.5 },
  { id: 'day', name: 'День', hours: 13 },
  { id: 'evening', name: 'Вечер', hours: 17.5 },
  { id: 'night', name: 'Ночь', hours: 23.5 },
] as const
