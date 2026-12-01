/** Ввод целых сантиметров (D-10): принимает запятую и точку, пробелы; дробные значения округляются. */
export type CmParse = { ok: true; value: number } | { ok: false; error: string }

export function parseCmInput(text: string, min: number, max: number, what = 'Значение'): CmParse {
  const cleaned = text.trim().replace(/\s*см\s*$/i, '').replace(/\s+/g, '').replace(',', '.')
  if (cleaned === '') return { ok: false, error: `${what}: введите число сантиметров` }
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return { ok: false, error: `${what}: нужно число, например 30` }
  const value = Math.round(Number(cleaned))
  if (value < min || value > max) return { ok: false, error: `${what}: от ${min} до ${max} см` }
  return { ok: true, value }
}
