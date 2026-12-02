import { describe, expect, it } from 'vitest'
import { makeTwoRoomApartment } from './fixtures'
import { buildLayout } from './layouts'
import { parseProject, serializeProject, type SavedUi } from './projectFile'
import { techItem } from './techCatalog'

const ui: SavedUi = { stage: 'interior', startRooms: 2, startAreaText: '50', loadedLayoutId: '2A', activeRoomId: null, timeOfDayHours: 18, planScope: 'all' }

describe('файл проекта', () => {
  it('сохранённая квартира читается без потерь', () => {
    const apt = buildLayout('2A')
    const res = parseProject(serializeProject(apt, { ...ui, activeRoomId: apt.rooms[1].id }), techItem)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.project.apartment).toEqual(apt)
    expect(res.project.ui).toMatchObject({ stage: 'interior', loadedLayoutId: '2A', timeOfDayHours: 18, planScope: 'all', activeRoomId: apt.rooms[1].id })
  })

  it('техническая квартира с мебелью проходит проверку', () => {
    expect(parseProject(serializeProject(makeTwoRoomApartment(), ui), techItem).ok).toBe(true)
  })

  it.each([
    ['не JSON', '{oops'],
    ['чужой JSON', '{"a":1}'],
    ['массив', '[]'],
    ['null', 'null'],
  ])('отклоняет: %s', (_n, text) => {
    expect(parseProject(text, techItem).ok).toBe(false)
  })

  it('отклоняет файл более новой версии', () => {
    const data = JSON.parse(serializeProject(buildLayout('1A'), ui))
    data.version = 99
    expect(parseProject(JSON.stringify(data), techItem)).toMatchObject({ ok: false })
  })

  it('отклоняет квартиру, нарушающую правила', () => {
    const data = JSON.parse(serializeProject(buildLayout('1A'), ui))
    data.apartment.walls[0].startVertexId = 'нет'
    expect(parseProject(JSON.stringify(data), techItem).ok).toBe(false)
  })

  it('чинит неверные настройки интерфейса, не отклоняя файл', () => {
    const data = JSON.parse(serializeProject(buildLayout('1A'), ui))
    data.ui = { stage: 'xx', startRooms: 9, loadedLayoutId: 'ZZ', activeRoomId: 'нет', timeOfDayHours: 99, planScope: '?' }
    const res = parseProject(JSON.stringify(data), techItem)
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.project.ui).toMatchObject({ stage: 'interior', startRooms: 2, loadedLayoutId: '1A', timeOfDayHours: 24, planScope: 'room' })
  })
})
