// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The big titles are drawn for English. In a language that says the same with
 * longer words they get smaller until they fit the same place, instead of
 * running out of it.
 */

/** Average advance of a letter of the display face, in ems, set this tight. */
const LETTER = 0.47
/** Scripts that are as wide as they are tall. */
const WIDE =
  /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/
const SMALLEST = 0.4

const advance = (text: string): number => {
  let ems = 0
  for (const letter of text) ems += WIDE.test(letter) ? 0.96 : LETTER
  return ems
}

/** How many lines it takes, or null when one word alone is too long. */
function lines(text: string, room: number): number | null {
  let count = 1
  let used = 0
  for (const word of text.split(/\s+/)) {
    let width = advance(word)
    if (WIDE.test(word)) {
      // These scripts break anywhere.
      used += width
      count += Math.floor(used / room)
      used %= room
      continue
    }
    if (width > room) return null
    if (used > 0) width += LETTER * 0.5
    if (used + width > room) {
      count += 1
      used = advance(word)
    } else {
      used += width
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
