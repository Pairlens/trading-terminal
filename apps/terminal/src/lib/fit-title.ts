// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The big titles are drawn for English. In a language that says the same with
 * longer words they get smaller until they fit the same place, instead of
 * running out of it.
 */

/** What the tight setting takes off every letter, in ems. */
const TIGHT = 0.07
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
/** Scripts that break between letters, not only at a space. */
const BREAKS_ANYWHERE =
  /[\u0e00-\u0e7f\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/
const SPACE = 0.24
/** What such a script leaves empty at the end of a line, on average. */
const RAGGED = 0.8
const SMALLEST = 0.4

const advance = (text: string): number => {
  let ems = 0
  for (const letter of text) {
    const known = ADVANCES.find(([these]) => these.test(letter))?.[1] ?? USUAL
    ems += Math.max(0, known - TIGHT)
  }
  return ems
}

/** How many lines it takes, or null when one word alone is too long. */
function lines(text: string, room: number): number | null {
  let count = 1
  let used = 0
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
  for (let at = size; at > size * SMALLEST; at -= 1) {
    const count = lines(text, width / at)
    if (count !== null && count * at * leading <= height) return at
  }
  return Math.round(size * SMALLEST)
}
