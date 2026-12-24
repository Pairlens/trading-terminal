// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Typing a phrase to say "I mean it", in any of the app's languages.
 *
 * Accents, capitals and spaces never get in the way: "argent reel" is ARGENT
 * RÉEL. The point is that somebody read the words, not that they own the right
 * keyboard. A tile is what a person reads as one letter, so a Thai vowel stays
 * on its consonant.
 */

/** What two spellings of the same words have in common. */
export function foldPhrase(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/Đ/g, 'D')
    .replace(/\s/g, '')
}

/** One entry per letter a person sees, spaces included. */
export function phraseTiles(phrase: string): Array<string> {
  return Array.from(
    new Intl.Segmenter('und', { granularity: 'grapheme' }).segment(phrase),
    (part) => part.segment,
  )
}

/** How many letters what was typed fills, or -1 when it is something else. */
export function phraseFit(typed: string, phrase: string): number {
  const said = foldPhrase(typed)
  if (!foldPhrase(phrase).startsWith(said)) return -1
  let filled = 0
  let length = 0
  for (const tile of phraseTiles(phrase)) {
    if (tile.trim() === '') continue
    length += foldPhrase(tile).length
    if (length > said.length) break
    filled += 1
  }
  return filled
}

/** Letters to fill, spaces left out. */
export const phraseLength = (phrase: string): number =>
  phraseTiles(phrase).filter((tile) => tile.trim() !== '').length
