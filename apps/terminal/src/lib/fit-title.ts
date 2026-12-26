// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The big titles are drawn for English. In a language that says the same with
 * longer words they get smaller until they fit the same place, instead of
 * running out of it.
 */

/** What the tight setting takes off every letter, in ems. */
const TIGHT = 0.07
/** Scripts that are not set tight (`writing-systems.css`): Cyrillic, Thai, CJK. */
const LOOSE =
  /[\u0400-\u04ff\u0e00-\u0e7f\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/
/** Vietnamese carries two marks on one letter, so its lines stand apart too. */
const STACKED = /[\u1ea0-\u1ef9]/
const THAI = /[\u0e00-\u0e7f]/
/** Advances of the display face, and of what stands in for its Cyrillic. */
const ADVANCES: Array<[RegExp, number]> = [
  // Scripts that are as wide as they are tall.
  [/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/, 1.06],
  // Thai vowels and tones stand above and below the letter before them.
  [/[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/, 0],
  [/[iljI.,:;!'’|іїì-ïÌ-Ï]/, 0.27],
  [/[rtf1г-]/, 0.43],
  [/[skvzEFLт]/, 0.53],
  [/[mwMWжмшщыюфЖДМШЩЮФ]/, 0.87],
  [/[A-ZÀ-ÞА-Я]/, 0.65],
]
const USUAL = 0.6
/** Scripts that break between letters, not only at a space. Not Korean. */
const BREAKS_ANYWHERE = /[\u0e00-\u0e7f\u2e80-\u9fff\uf900-\ufaff\uff00-\uff60]/
const SPACE = 0.24
const KANA = /[\u3040-\u30ff]/
/** Endings and marks: they never start a line, they stay with their word. */
const TAIL = /^[\u3040-\u309f\u3000-\u303f\uff00-\uff0f\uff1a-\uff1f]+$/
/** What such a script leaves empty at the end of a line, on average. */
const RAGGED = 0.8
const SMALLEST = 0.4

/** The line height these letters get, whatever the design asked for. */
const roomForLines = (text: string, leading: number): number => {
  if (THAI.test(text)) return Math.max(leading, 1.26)
  if (LOOSE.test(text) || STACKED.test(text)) return Math.max(leading, 1.14)
  return leading
}

const advance = (text: string): number => {
  const tight = LOOSE.test(text) ? 0 : TIGHT
  let ems = 0
  for (const letter of text) {
    const known = ADVANCES.find(([these]) => these.test(letter))?.[1] ?? USUAL
    ems += Math.max(0, known - tight)
  }
  return ems
}

/**
 * A Japanese heading breaks between phrases (`word-break: auto-phrase`), and
 * goes back to breaking anywhere when one of them is longer than the line.
 */
function phrases(text: string): Array<string> {
  const out: Array<string> = []
  const words = new Intl.Segmenter('ja', { granularity: 'word' })
  // A phrase is its words and the grammar behind them, so the next one starts
  // at the first word after some grammar.
  let ended = true
  let marked = true
  for (const { segment } of words.segment(text)) {
    // ご and お open the word they are polite about.
    const opens = segment === 'ご' || segment === 'お'
    const tail = !opens && TAIL.test(segment)
    const mark = /^[、。！？\s]+$/.test(segment)
    if (!mark && (marked || (ended && !tail))) out.push(segment)
    else out[Math.max(0, out.length - 1)] = (out.at(-1) ?? '') + segment
    ended = tail
    marked = mark
  }
  return out
}

/** How many lines it takes, or null when one word alone is too long. */
function lines(text: string, room: number): number | null {
  let count = 1
  let used = 0
  if (KANA.test(text)) {
    for (const phrase of phrases(text)) {
      const width = advance(phrase)
      if (width > room) return null
      if (used + width > room) {
        count += 1
        used = width
      } else {
        used += width
      }
    }
    return count
  }
  for (const word of text.split(/\s+/)) {
    const width = advance(word)
    if (BREAKS_ANYWHERE.test(word)) {
      const full = Math.max(1, room - RAGGED)
      used += width
      count += Math.floor(used / full)
      used %= full
      continue
    }
    if (width > room) return null
    const space = used > 0 ? SPACE : 0
    if (used + space + width > room) {
      count += 1
      used = width
    } else {
      used += space + width
    }
  }
  return count
}

/** The biggest size, up to `size`, at which the text fits `width` × `height`. */
export function fitTitle(
  text: string,
  {
    size,
    width,
    height,
    leading = 0.9,
  }: { size: number; width: number; height: number; leading?: number },
): number {
  const line = roomForLines(text, leading)
  for (let at = size; at > size * SMALLEST; at -= 1) {
    const count = lines(text, width / at)
    if (count === null) continue
    if (at * (leading + (count - 1) * line) <= height) return at
  }
  return Math.round(size * SMALLEST)
}

/**
 * For a title whose size follows the window: the share of that size, up to 1,
 * at which it takes no more than `most` lines of a column `ems` wide.
 */
export function titleShare(
  text: string,
  { ems, most }: { ems: number; most: number },
): number {
  for (let share = 1; share > SMALLEST; share -= 0.02) {
    const count = lines(text, ems / share)
    if (count !== null && count <= most) return Math.round(share * 100) / 100
  }
  return SMALLEST
}
