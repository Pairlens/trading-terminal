// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The search over a page under /charts.

/** "Bollinger Bands %B" and "bollinger-bands %b" are the same words. */
export const plain = (text: string) =>
  text
    // The library's own names are one word: BollingerBands.
    .replace(/([a-z])([A-Z])/g, '$1$2 $1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim()

/** Whether every word somebody typed begins a word of the text. Two letters
 * inside of a word are no reason to show something. */
export const finds = (typed: string, text: string) =>
  plain(typed)
    .split(' ')
    .every((word) => ` ${text}`.includes(` ${word}`))
