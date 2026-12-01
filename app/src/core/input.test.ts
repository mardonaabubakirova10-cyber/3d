import { describe, expect, it } from 'vitest'
import { parseCmInput } from './input'

describe('ввод сантиметров', () => {
  it('принимает целые, запятую, точку, подпись «см» и округляет', () => {
    expect(parseCmInput('30', 0, 100)).toEqual({ ok: true, value: 30 })
    expect(parseCmInput(' 12,6 см', 0, 100)).toEqual({ ok: true, value: 13 })
    expect(parseCmInput('7.2', 0, 100)).toEqual({ ok: true, value: 7 })
  })
  it('отклоняет пустое, текст и выход за пределы с причиной', () => {
    for (const bad of ['', 'abc', '1e2', '--3', '4 x']) expect(parseCmInput(bad, 0, 100).ok, bad).toBe(false)
    const r = parseCmInput('500', 0, 100, 'Сдвиг')
    expect(r).toEqual({ ok: false, error: 'Сдвиг: от 0 до 100 см' })
  })
})
