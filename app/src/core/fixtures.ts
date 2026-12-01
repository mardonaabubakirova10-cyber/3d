import { SCHEMA_VERSION, type Apartment } from './types'

/**
 * Техническая тестовая квартира (не стартовая схема и не пользовательские размеры):
 * две соседние комнаты A и B с одной общей стеной w-shared. Оси стен: A x 0–400, B x 400–600, z 0–300.
 * Внешние стены 30 см, общая 10 см.
 */
export function makeTwoRoomApartment(): Apartment {
  const v = (id: string, xCm: number, zCm: number) => ({ id, xCm, zCm })
  const w = (id: string, startVertexId: string, endVertexId: string, thicknessCm: number) => ({
    id,
    startVertexId,
    endVertexId,
    thicknessCm,
  })
  return {
    id: 'apt-test',
    schemaVersion: SCHEMA_VERSION,
    ceilingHeightCm: 270,
    vertices: [v('v1', 0, 0), v('v2', 400, 0), v('v3', 600, 0), v('v4', 600, 300), v('v5', 400, 300), v('v6', 0, 300)],
    walls: [
      w('w-a-top', 'v1', 'v2', 30),
      w('w-b-top', 'v2', 'v3', 30),
      w('w-b-right', 'v3', 'v4', 30),
      w('w-b-bottom', 'v4', 'v5', 30),
      w('w-a-bottom', 'v5', 'v6', 30),
      w('w-a-left', 'v6', 'v1', 30),
      w('w-shared', 'v2', 'v5', 10),
    ],
    rooms: [
      {
        id: 'room-a',
        type: 'living',
        name: 'Комната A',
        boundary: [
          { wallId: 'w-a-top', reversed: false },
          { wallId: 'w-shared', reversed: false },
          { wallId: 'w-a-bottom', reversed: false },
          { wallId: 'w-a-left', reversed: false },
        ],
        floor: null,
        ceilingLightOn: true,
      },
      {
        id: 'room-b',
        type: 'hall',
        name: 'Коридор B',
        boundary: [
          { wallId: 'w-b-top', reversed: false },
          { wallId: 'w-b-right', reversed: false },
          { wallId: 'w-b-bottom', reversed: false },
          { wallId: 'w-shared', reversed: true },
        ],
        floor: null,
        ceilingLightOn: true,
      },
    ],
    openings: [
      { id: 'door-ab', type: 'door', wallId: 'w-shared', offsetCm: 100, widthCm: 80, heightCm: 210, sillCm: 0, hinge: 'start', swing: 'left' },
    ],
    surfaces: [
      { wallId: 'w-shared', roomId: 'room-a', materialId: null },
      { wallId: 'w-shared', roomId: 'room-b', materialId: null },
    ],
    furniture: [],
  }
}
