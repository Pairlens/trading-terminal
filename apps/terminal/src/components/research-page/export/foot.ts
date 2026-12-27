// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What stands under every page: our logo, which report the page is from, and
 * its number. A page gets lost, and is found on a desk a month later.
 */
import { LOGO_DRAWING, LOGO_PICTURE, LOGO_SHAPE } from './logo'
import { cutTo } from './tables'
import type { Picture } from '@/lib/office/xml'
import type { ResearchReport } from '@/lib/research/report'
import type { ResearchEntry } from '@/stores/research-store'

import { INK, QUIET, RULE } from '@/lib/office/table'
import { lettersWide } from '@/lib/office/xlsx'

/** So that the logo, this and the number of the page fit on one line. */
const MOST = 72

/** A day that is still clear next year. */
export const wholeDay = (at: number, language: string): string =>
  new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(at)

/** Which report it is, and of which day. */
export function footText(
  entry: ResearchEntry,
  { headline }: ResearchReport,
  language: string,
): string {
  const title = headline.replace(/\s+/g, ' ').trim()
  // One letter of Chinese takes the room of almost three of ours.
  const double = lettersWide(title) / Math.max(1, [...title].length) - 1
  return [
    cutTo(title, Math.floor(MOST / (1 + 1.7 * Math.max(0, double)))),
    wholeDay(entry.finishedAt ?? entry.askedAt, language),
  ]
    .filter(Boolean)
    .join('  ·  ')
}

export const logoOf = (high: number): Picture => ({
  png: Uint8Array.from(atob(LOGO_PICTURE), (byte) => byte.charCodeAt(0)),
  wide: high * LOGO_SHAPE,
  high,
  says: 'Pairlens',
})

// ── For the printer ──────────────────────────────────────────────────

const HIGH = 8.6

/** The logo as an address, in ink on paper. */
export const LOGO_ADDRESS = `data:image/svg+xml,${encodeURIComponent(
  LOGO_DRAWING.replace(
    '<svg',
    `<svg width="${(HIGH * LOGO_SHAPE).toFixed(2)}pt" height="${HIGH}pt"`,
  ),
)}`

/** A headline is a model's, and here it stands in a style sheet. */
const quoted = (text: string): string =>
  `"${text.replace(
    /[^\p{L}\p{M}\p{N} .,]/gu,
    (letter) => `\\${letter.codePointAt(0)!.toString(16)} `,
  )}"`

/**
 * Safari, Firefox and the terminal on a Mac know no margin of a page, and
 * none of them says so.
 */
export const marginsTakeWords = (): boolean => 'CSSMarginRule' in window

/** The margin of a page, for a browser that can write in it. */
export function footStyle(text: string): string {
  const box = `margin-top: 5mm; border-top: 0.75pt solid #${RULE}; padding-top: 2mm; vertical-align: top; font: 400 8.5pt/14pt var(--font-text); white-space: pre;`
  return `@page {
  @bottom-left { ${box} color: #${QUIET}; text-align: left; content: url("${LOGO_ADDRESS}") ${quoted(`    ${text}`)}; }
  @bottom-right { ${box} color: #${INK}; content: counter(page) " / " counter(pages); }
}`
}
