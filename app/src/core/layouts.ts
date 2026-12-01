import { buildApartment, type DoorSpec, type LayoutSpec, type RoomSpec, type WindowSpec } from './layoutBuilder'
import { areaSummary } from './geometry'
import type { Apartment } from './types'

/**
 * Девять стартовых схем (SPEC §3.1, D-02) сразу в масштабе D-15: стороны комнат ×1,1,
 * толщина стен, проёмы и потолок не меняются. Диапазоны площадей пересчитаны (×1,21, округление к целым).
 * Прихожая или коридор есть во всех схемах; мебели нет.
 */
export type LayoutId = '1A' | '1B' | '1V' | '2A' | '2B' | '2V' | '3A' | '3B' | '3V'

export interface LayoutInfo {
  id: LayoutId
  rooms: 1 | 2 | 3
  title: string
  composition: string
  /** Ориентировочный диапазон суммы чистых площадей, м² (после D-15). */
  rangeM2: [number, number]
  spec: LayoutSpec
}

const room = (id: string, type: RoomSpec['type'], name: string, rect: RoomSpec['rect']): RoomSpec => ({ id, type, name, rect })
const door = (a: string, b: string, at: number, widthCm: number, opensInto: string): DoorSpec => ({ rooms: [a, b], at, widthCm, opensInto })
const entry = (r: string, at: number): DoorSpec => ({ rooms: [r, 'out'], side: 'S', at, widthCm: 90, opensInto: r })
const win = (r: string, side: WindowSpec['side'], at: number, widthCm = 150): WindowSpec => ({ room: r, side, at, widthCm })

export const LAYOUTS: LayoutInfo[] = [
  {
    id: '1A', rooms: 1, title: '1А · студия', composition: 'Кухня-гостиная, совмещённый санузел, прихожая', rangeM2: [34, 42],
    spec: {
      rooms: [
        room('kl', 'kitchenLiving', 'Кухня-гостиная', [0, 0, 640, 420]),
        room('hall', 'hall', 'Прихожая', [0, 420, 400, 620]),
        room('bath', 'bathToilet', 'Санузел', [400, 420, 640, 620]),
      ],
      doors: [entry('hall', 200), door('hall', 'kl', 200, 80, 'kl'), door('hall', 'bath', 520, 70, 'hall')],
      windows: [win('kl', 'N', 160), win('kl', 'N', 480)],
    },
  },
  {
    id: '1B', rooms: 1, title: '1Б', composition: 'Комната, отдельная кухня, совмещённый санузел, прихожая', rangeM2: [40, 48],
    spec: {
      rooms: [
        room('living', 'living', 'Комната', [0, 0, 440, 480]),
        room('kitchen', 'kitchen', 'Кухня', [440, 0, 720, 480]),
        room('bath', 'bathToilet', 'Санузел', [0, 480, 240, 660]),
        room('hall', 'hall', 'Прихожая', [240, 480, 720, 660]),
      ],
      doors: [entry('hall', 520), door('hall', 'living', 340, 80, 'living'), door('hall', 'kitchen', 580, 80, 'kitchen'), door('hall', 'bath', 570, 70, 'hall')],
      windows: [win('living', 'N', 220), win('kitchen', 'N', 580, 120)],
    },
  },
  {
    id: '1V', rooms: 1, title: '1В', composition: 'Комната, отдельная кухня, ванная и туалет раздельно, прихожая', rangeM2: [46, 56],
    spec: {
      rooms: [
        room('living', 'living', 'Комната', [0, 0, 460, 500]),
        room('kitchen', 'kitchen', 'Кухня', [460, 0, 760, 500]),
        room('bath', 'bathroom', 'Ванная', [0, 500, 200, 700]),
        room('hall', 'hall', 'Прихожая', [200, 500, 600, 700]),
        room('wc', 'toilet', 'Туалет', [600, 500, 760, 700]),
      ],
      doors: [
        entry('hall', 400), door('hall', 'living', 330, 80, 'living'), door('hall', 'kitchen', 530, 80, 'kitchen'),
        door('hall', 'bath', 600, 70, 'hall'), door('hall', 'wc', 600, 70, 'hall'),
      ],
      windows: [win('living', 'N', 230), win('kitchen', 'N', 610, 120)],
    },
  },
  {
    id: '2A', rooms: 2, title: '2А', composition: 'Кухня-гостиная, спальня, совмещённый санузел, прихожая', rangeM2: [48, 63],
    spec: {
      rooms: [
        room('kl', 'kitchenLiving', 'Кухня-гостиная', [0, 0, 520, 500]),
        room('bed', 'bedroom', 'Спальня', [520, 0, 800, 500]),
        room('bath', 'bathToilet', 'Санузел', [0, 500, 200, 700]),
        room('hall', 'hall', 'Прихожая', [200, 500, 800, 700]),
      ],
      doors: [entry('hall', 700), door('hall', 'kl', 360, 80, 'kl'), door('hall', 'bed', 660, 80, 'bed'), door('hall', 'bath', 600, 70, 'hall')],
      windows: [win('kl', 'N', 140), win('kl', 'N', 380), win('bed', 'N', 660)],
    },
  },
  {
    id: '2B', rooms: 2, title: '2Б', composition: 'Гостиная, спальня, отдельная кухня, совмещённый санузел, прихожая', rangeM2: [58, 73],
    spec: {
      rooms: [
        room('living', 'living', 'Гостиная', [0, 0, 480, 520]),
        room('kitchen', 'kitchen', 'Кухня', [480, 0, 800, 520]),
        room('bed', 'bedroom', 'Спальня', [0, 520, 380, 820]),
        room('hall', 'hall', 'Прихожая', [380, 520, 640, 820]),
        room('bath', 'bathToilet', 'Санузел', [640, 520, 800, 820]),
      ],
      doors: [
        entry('hall', 510), door('hall', 'living', 430, 80, 'living'), door('hall', 'kitchen', 560, 80, 'kitchen'),
        door('hall', 'bed', 660, 80, 'bed'), door('hall', 'bath', 660, 70, 'hall'),
      ],
      windows: [win('living', 'N', 240), win('kitchen', 'N', 640, 120), win('bed', 'W', 660)],
    },
  },
  {
    id: '2V', rooms: 2, title: '2В', composition: 'Гостиная, спальня, отдельная кухня, ванная и туалет раздельно, прихожая', rangeM2: [65, 82],
    spec: {
      rooms: [
        room('living', 'living', 'Гостиная', [0, 0, 500, 540]),
        room('kitchen', 'kitchen', 'Кухня', [500, 0, 840, 540]),
        room('bed', 'bedroom', 'Спальня', [0, 540, 400, 880]),
        room('hall', 'hall', 'Прихожая', [400, 540, 640, 880]),
        room('bath', 'bathroom', 'Ванная', [640, 540, 840, 700]),
        room('wc', 'toilet', 'Туалет', [640, 700, 840, 880]),
      ],
      doors: [
        entry('hall', 520), door('hall', 'living', 450, 80, 'living'), door('hall', 'kitchen', 570, 80, 'kitchen'),
        door('hall', 'bed', 700, 80, 'bed'), door('hall', 'bath', 620, 70, 'hall'), door('hall', 'wc', 780, 70, 'hall'),
      ],
      windows: [win('living', 'N', 250), win('kitchen', 'N', 670, 120), win('bed', 'W', 700)],
    },
  },
  {
    id: '3A', rooms: 3, title: '3А', composition: 'Кухня-гостиная, две спальни, совмещённый санузел, прихожая', rangeM2: [75, 94],
    spec: {
      rooms: [
        room('bed1', 'bedroom', 'Спальня 1', [0, 0, 420, 420]),
        room('bed2', 'bedroom', 'Спальня 2', [0, 420, 420, 840]),
        room('hall', 'hall', 'Прихожая', [420, 0, 600, 840]),
        room('kl', 'kitchenLiving', 'Кухня-гостиная', [600, 0, 1060, 580]),
        room('bath', 'bathToilet', 'Санузел', [600, 580, 1060, 840]),
      ],
      doors: [
        entry('hall', 510), door('hall', 'bed1', 200, 80, 'bed1'), door('hall', 'bed2', 640, 80, 'bed2'),
        door('hall', 'kl', 300, 80, 'kl'), door('hall', 'bath', 700, 70, 'hall'),
      ],
      windows: [win('bed1', 'N', 210), win('bed2', 'S', 210), win('kl', 'N', 800), win('kl', 'E', 290)],
    },
  },
  {
    id: '3B', rooms: 3, title: '3Б', composition: 'Гостиная, две спальни, отдельная кухня, совмещённый санузел, прихожая', rangeM2: [79, 97],
    spec: {
      rooms: [
        room('bed1', 'bedroom', 'Спальня 1', [0, 0, 420, 420]),
        room('bed2', 'bedroom', 'Спальня 2', [0, 420, 420, 840]),
        room('hall', 'hall', 'Прихожая', [420, 0, 600, 840]),
        room('living', 'living', 'Гостиная', [600, 0, 1060, 400]),
        room('kitchen', 'kitchen', 'Кухня', [600, 400, 1060, 640]),
        room('bath', 'bathToilet', 'Санузел', [600, 640, 1060, 840]),
      ],
      doors: [
        entry('hall', 510), door('hall', 'bed1', 200, 80, 'bed1'), door('hall', 'bed2', 640, 80, 'bed2'),
        door('hall', 'living', 200, 80, 'living'), door('hall', 'kitchen', 520, 80, 'kitchen'), door('hall', 'bath', 740, 70, 'hall'),
      ],
      windows: [win('bed1', 'N', 210), win('bed2', 'S', 210), win('living', 'N', 830), win('living', 'E', 200), win('kitchen', 'E', 520, 120)],
    },
  },
  {
    id: '3V', rooms: 3, title: '3В', composition: 'Гостиная, две спальни, отдельная кухня, ванная и туалет раздельно, прихожая', rangeM2: [87, 109],
    spec: {
      rooms: [
        room('bed1', 'bedroom', 'Спальня 1', [0, 0, 460, 500]),
        room('bed2', 'bedroom', 'Спальня 2', [0, 500, 460, 1000]),
        room('hall', 'hall', 'Прихожая', [460, 0, 640, 1000]),
        room('living', 'living', 'Гостиная', [640, 0, 1000, 420]),
        room('kitchen', 'kitchen', 'Кухня', [640, 420, 1000, 650]),
        room('bath', 'bathroom', 'Ванная', [640, 650, 1000, 830]),
        room('wc', 'toilet', 'Туалет', [640, 830, 1000, 1000]),
      ],
      doors: [
        entry('hall', 550), door('hall', 'bed1', 250, 80, 'bed1'), door('hall', 'bed2', 750, 80, 'bed2'),
        door('hall', 'living', 210, 80, 'living'), door('hall', 'kitchen', 535, 80, 'kitchen'), door('hall', 'bath', 740, 70, 'hall'),
        door('hall', 'wc', 915, 70, 'hall'),
      ],
      windows: [win('bed1', 'N', 230), win('bed2', 'S', 230), win('living', 'N', 820), win('living', 'E', 210), win('kitchen', 'E', 535, 120)],
    },
  },
]

export const layoutById = (id: string): LayoutInfo | undefined => LAYOUTS.find((l) => l.id === id)

/** Собирает квартиру схемы в общую модель (без мебели). */
export const buildLayout = (id: LayoutId): Apartment => buildApartment(`layout-${id}`, layoutById(id)!.spec)

/** Фактическая площадь схемы: сумма чистых площадей помещений, м². */
export const layoutNetAreaM2 = (id: LayoutId): number => areaSummary(buildLayout(id)).netTotalM2
