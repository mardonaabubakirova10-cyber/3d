import { describe, expect, it } from 'vitest'
import { makeTwoRoomApartment } from './fixtures'
import { areaSummary, formatM2, roomNetRect, rectWidthCm, rectDepthCm, unionAreaCm2 } from './geometry'
import { proposeChange } from './change'
import { commit, createHistory, redo, undo } from './history'
import { assetScaleFactor, cm2ToM2, cmToScene, m2ToCm2, parseCmInput, sceneToCm } from './units'
import { validateApartment } from './validate'
import { createProjectStore } from '../state/projectStore'
import { createEditorStore } from '../state/editorStore'

describe('3.1 модель квартиры', () => {
  it('две соседние комнаты делят одну общую стену без дублирования', () => {
    const apt = makeTwoRoomApartment()
    const refs = apt.rooms.flatMap((r) => r.boundary.filter((b) => b.wallId === 'w-shared'))
    expect(refs).toHaveLength(2)
    expect(refs[0].reversed).not.toBe(refs[1].reversed)
    expect(apt.walls.filter((w) => w.id === 'w-shared')).toHaveLength(1)
    expect(apt.walls).toHaveLength(7)
    expect(apt.vertices).toHaveLength(6)
    expect(validateApartment(apt)).toEqual({ valid: true, issues: [] })
  })

  it('чистовые размеры — между внутренними поверхностями стен', () => {
    const apt = makeTwoRoomApartment()
    const a = roomNetRect(apt, apt.rooms[0])!
    const b = roomNetRect(apt, apt.rooms[1])!
    expect([rectWidthCm(a), rectDepthCm(a)]).toEqual([380, 270])
    expect([rectWidthCm(b), rectDepthCm(b)]).toEqual([180, 270])
  })
})

describe('3.3 единицы', () => {
  it('см ↔ сцена и см² ↔ м²', () => {
    expect(cmToScene(100)).toBe(1)
    expect(sceneToCm(cmToScene(210))).toBeCloseTo(210)
    expect(cm2ToM2(100_000)).toBe(10)
    expect(m2ToCm2(cm2ToM2(123_456))).toBeCloseTo(123_456)
  })

  it('AC-02: предмет 100 см = 1 единица; масштаб не применяется дважды', () => {
    // Модель в метрическом GLB: измеренная ширина 1 ед. = 100 см.
    expect(assetScaleFactor(1, 100)).toBe(1)
    // Модель, импортированная в мм (1000 ед.): множитель 0,001.
    const k = assetScaleFactor(1000, 100)
    expect(k).toBeCloseTo(0.001)
    // После нормализации измеренный размер 1 → повторный расчёт даёт 1, а не 0,001.
    expect(assetScaleFactor(1000 * k, 100)).toBeCloseTo(1)
  })

  it('отклоняет нулевые размеры модели', () => {
    expect(() => assetScaleFactor(0, 100)).toThrow()
  })

  it('ввод: запятая и точка, округление, мусор отклоняется', () => {
    expect(parseCmInput('120,4')).toBe(120)
    expect(parseCmInput('120.6')).toBe(121)
    expect(parseCmInput(' 80 ')).toBe(80)
    for (const bad of ['', 'abc', 'NaN', 'Infinity', '1e3', '1,2,3']) expect(parseCmInput(bad)).toBeNull()
  })
})

describe('3.4 площади', () => {
  it('чистая сумма и внешний контур различаются и подписаны', () => {
    const s = areaSummary(makeTwoRoomApartment())
    expect(s.netTotalM2).toBeCloseTo(15.12, 6) // 380×270 + 180×270
    expect(s.grossM2).toBeCloseTo(20.79, 6) // 630×330 по наружным поверхностям
    expect(s.grossM2).toBeGreaterThan(s.netTotalM2)
    expect(formatM2(s.netTotalM2)).toBe('15,1 м²')
  })

  it('объединение прямоугольников не считает перекрытие дважды', () => {
    const a = { minX: 0, minZ: 0, maxX: 10, maxZ: 10 }
    const b = { minX: 5, minZ: 0, maxX: 15, maxZ: 10 }
    expect(unionAreaCm2([a, b])).toBe(150)
  })
})

describe('3.5 предложение, проверка, атомарное применение', () => {
  it('валидный кандидат применяется целиком и создаёт шаг истории', () => {
    const store = createProjectStore(makeTwoRoomApartment())
    const res = store.getState().tryApply((d) => {
      d.ceilingHeightCm = 300
    })
    expect(res.ok).toBe(true)
    expect(store.getState().history.present.ceilingHeightCm).toBe(300)
    expect(store.getState().history.past).toHaveLength(1)
  })

  it('невалидный кандидат не меняет квартиру и историю', () => {
    const store = createProjectStore(makeTwoRoomApartment())
    const before = store.getState().history
    const res = store.getState().tryApply((d) => {
      d.ceilingHeightCm = 300 // допустимая часть
      d.openings[0].offsetCm = 250 // проём выходит за стену (длина 300)
    })
    expect(res.ok).toBe(false)
    expect(res.issues.map((i) => i.code)).toContain('opening-bounds')
    expect(store.getState().history).toBe(before)
    expect(store.getState().history.present.ceilingHeightCm).toBe(270)
  })

  it('исключение в рецепте не ломает состояние', () => {
    const store = createProjectStore(makeTwoRoomApartment())
    const before = store.getState().history
    const res = store.getState().tryApply(() => {
      throw new Error('сбой')
    })
    expect(res.ok).toBe(false)
    expect(store.getState().history).toBe(before)
  })

  it('исходная квартира не мутируется при предложении', () => {
    const apt = makeTwoRoomApartment()
    const snapshot = structuredClone(apt)
    proposeChange(apt, (d) => {
      d.walls[0].thicknessCm = -5
    })
    expect(apt).toEqual(snapshot)
  })

  it('отклоняет NaN, нулевые и некорректные ссылки', () => {
    const apt = makeTwoRoomApartment()
    expect(proposeChange(apt, (d) => void (d.walls[0].thicknessCm = NaN)).ok).toBe(false)
    expect(proposeChange(apt, (d) => void (d.walls[0].thicknessCm = 0)).ok).toBe(false)
    expect(proposeChange(apt, (d) => void (d.rooms[0].boundary[1].wallId = 'нет')).ok).toBe(false)
    expect(proposeChange(apt, (d) => void (d.ceilingHeightCm = 100)).ok).toBe(false)
  })

  it('дополнительная проверка может отклонить изменение', () => {
    const store = createProjectStore(makeTwoRoomApartment())
    const res = store.getState().tryApply(
      (d) => void (d.ceilingHeightCm = 280),
      [() => [{ code: 'x', message: 'конфликт в скрытой комнате', objectIds: ['room-b'] }]],
    )
    expect(res.ok).toBe(false)
    expect(store.getState().history.present.ceilingHeightCm).toBe(270)
  })
})

describe('3.6 отмена и повтор', () => {
  it('чистая история: commit, undo, redo; новое действие обрезает повтор', () => {
    let h = createHistory(1)
    h = commit(commit(h, 2), 3)
    h = undo(undo(h))
    expect(h.present).toBe(1)
    h = redo(h)
    expect(h.present).toBe(2)
    h = commit(h, 9)
    expect(h.future).toEqual([])
    expect(undo(undo(undo(h))).present).toBe(1)
  })

  it('отмена и повтор восстанавливают квартиру целиком', () => {
    const store = createProjectStore(makeTwoRoomApartment())
    const original = structuredClone(store.getState().history.present)
    store.getState().tryApply((d) => void (d.ceilingHeightCm = 300))
    store.getState().tryApply((d) => {
      d.furniture.push({
        id: 'f1', catalogItemId: 'sofa', assetVersion: 1, roomId: 'room-a',
        xCm: 100, zCm: 100, elevationCm: 0, angleDeg: 0, variantId: null, lightOn: false,
      })
      d.rooms[0].floor = { kind: 'laminate', colorId: 'oak' }
    })
    const afterBoth = structuredClone(store.getState().history.present)
    store.getState().undo()
    store.getState().undo()
    expect(store.getState().history.present).toEqual(original)
    store.getState().redo()
    store.getState().redo()
    expect(store.getState().history.present).toEqual(afterBoth)
  })

  it('отказ применения не создаёт шаг истории', () => {
    const store = createProjectStore(makeTwoRoomApartment())
    store.getState().tryApply((d) => void (d.walls[0].thicknessCm = -1))
    expect(store.getState().history.past).toHaveLength(0)
  })

  it('загрузка новой квартиры очищает историю', () => {
    const store = createProjectStore(makeTwoRoomApartment())
    store.getState().tryApply((d) => void (d.ceilingHeightCm = 300))
    store.getState().load(makeTwoRoomApartment())
    expect(store.getState().history.past).toHaveLength(0)
  })
})

describe('3.7 заложенные поля и состояние вне истории', () => {
  it('покрытие пола и свет входят в проект и историю', () => {
    const store = createProjectStore(makeTwoRoomApartment())
    store.getState().tryApply((d) => {
      d.rooms[1].floor = { kind: 'carpet', colorId: 'grey' }
      d.rooms[1].ceilingLightOn = false
    })
    expect(store.getState().history.present.rooms[1].floor).toEqual({ kind: 'carpet', colorId: 'grey' })
    store.getState().undo()
    expect(store.getState().history.present.rooms[1].floor).toBeNull()
    expect(store.getState().history.present.rooms[1].ceilingLightOn).toBe(true)
  })

  it('время суток, выбор и камера не попадают в историю проекта', () => {
    const project = createProjectStore(makeTwoRoomApartment())
    const editor = createEditorStore()
    const before = project.getState().history
    editor.getState().setTimeOfDay(21)
    editor.getState().select(['room-a'])
    editor.getState().setActiveRoom('room-b')
    expect(editor.getState().timeOfDayHours).toBe(21)
    expect(editor.getState().selectedIds).toEqual([]) // смена комнаты сбросила выбор
    expect(project.getState().history).toBe(before)
    expect(JSON.stringify(project.getState().history.present)).not.toContain('timeOfDay')
  })

  it('время суток ограничено 0–24', () => {
    const editor = createEditorStore()
    editor.getState().setTimeOfDay(99)
    expect(editor.getState().timeOfDayHours).toBe(24)
  })
})
