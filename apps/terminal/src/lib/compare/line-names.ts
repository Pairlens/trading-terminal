// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a line is called at its end, where there is room for a word: "ETH".
 *
 * Two that would read the same get what tells them apart, and no more: that one
 * is a perpetual, then what it is priced in, then where it trades.
 */
export type LineSubject = {
  pairKey: string
  market: string
  /** What people call it, where its key does not say: a token, an outcome. */
  label?: string
  perp: boolean
}

export type LineWords = {
  perp: string
  venueOf: (market: string) => string
}

export function nameLines(
  lines: ReadonlyArray<LineSubject>,
  words: LineWords,
): Array<string> {
  const forms = lines.map(({ pairKey, market, label, perp }) => {
    const [base, quote] = pairKey.split('-')
    const short = label ?? base
    const long = label ?? (quote ? `${base}-${quote}` : base)
    const mark = perp ? ` ${words.perp}` : ''
    return [
      short,
      `${short}${mark}`,
      `${long}${mark}`,
      `${short}${mark} ${words.venueOf(market)}`,
      `${long}${mark} ${words.venueOf(market)}`,
    ]
  })
  return forms.map((mine, index) => {
    const level = mine.findIndex((name, at) =>
      forms.every((other, i) => i === index || other[at] !== name),
    )
    return mine[level === -1 ? mine.length - 1 : level]
  })
}
