// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What goes into a tool and what comes out, short enough to read next to the
// chart. An answer can be a thousand candles or a picture.

const PICTURE = /^data:image\//

const kilobytes = (picture: string) =>
  // Four letters for every three bytes, after the part that says what it is.
  Math.round(((picture.length - picture.indexOf(',') - 1) * 3) / 4 / 1000)

const isPlain = (value: unknown): value is object =>
  typeof value === 'object' && value !== null

/** As you would type it, with "…" for the rest. */
export function brief(value: unknown, depth = 0): string {
  if (typeof value === 'number') return String(Math.round(value * 100) / 100)
  if (typeof value === 'string')
    return PICTURE.test(value)
      ? `a ${kilobytes(value)} KB picture`
      : `'${value}'`
  if (Array.isArray(value)) {
    const short = value.every((one) => !isPlain(one)) ? 6 : 2
    const all = value.slice(0, short).map((one) => brief(one, depth + 1))
    if (depth > 2 && value.length > 0) return `[${value.length} of them]`
    if (value.length > short) all.push(`… ${value.length} in all`)
    return `[${all.join(', ')}]`
  }
  if (isPlain(value)) {
    const entries = Object.entries(value).filter(([, one]) => one !== undefined)
    if (depth > 2 && entries.length > 0) return '{…}'
    const all = entries
      .slice(0, 7)
      .map(([key, one]) => `${key}: ${brief(one, depth + 1)}`)
    if (entries.length > 7) all.push('…')
    return all.length > 0 ? `{ ${all.join(', ')} }` : '{}'
  }
  return String(value)
}

/** The picture in an answer, if there is one. */
export function pictureIn(value: unknown): string | undefined {
  if (typeof value === 'string') return PICTURE.test(value) ? value : undefined
  if (!isPlain(value)) return undefined
  return Object.values(value).find(
    (one): one is string => typeof one === 'string' && PICTURE.test(one),
  )
}
