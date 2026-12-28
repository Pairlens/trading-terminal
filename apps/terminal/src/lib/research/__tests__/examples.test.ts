// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A model copies what it is shown. So every example in the instructions has to
 * be a block that the terminal itself would keep, word for word.
 */
import { describe, expect, test } from 'bun:test'

import { buildBlock } from '../build-report'
import { readBlock } from '../draft'
import { reportText } from '../report-text'
import { IN_AN_ANSWER } from '../shapes'
import { inAnAnswer } from '../write-prompt'
import {
  PAGE,
  QUOTE,
  alone,
  context,
  draftedOf,
  kinds,
  shownFor,
} from './every-block'
import { reportOf } from './fixtures'
import type { BlockKind } from '../report'

const OF_ONE = new Set<BlockKind>([
  ...['chart', 'line', 'months', 'falls', 'after'],
  ...['swings', 'profile', 'flow', 'odds'],
] as Array<BlockKind>)

/** Every value of the example that is not in what was read from it. */
function lost(shown: unknown, kept: unknown, at = ''): Array<string> {
  if (typeof shown !== 'object' || shown === null) {
    // A day is written as words and read as a time, and an address alone is
    // read as a source.
    const same =
      typeof kept === 'number' && typeof shown === 'string'
        ? kept === Date.parse(shown)
        : (kept as { from?: string } | undefined)?.from === shown
    return shown === kept || same ? [] : [at]
  }
  return Object.entries(shown).flatMap(([key, value]) =>
    lost(
      value,
      (kept as Record<string, unknown> | undefined)?.[key],
      `${at}.${key}`,
    ),
  )
}

describe('the examples the writer is shown', () => {
  test.each(kinds)('%s is kept as it is written', async (kind) => {
    const kept = await draftedOf(kind)
    expect(kept?.kind).toBe(kind)
    const shown = JSON.parse(shownFor(kind))
    expect(lost(shown, kept)).toEqual([])
  })
})

describe('the examples an answer is shown', () => {
  test.each([...IN_AN_ANSWER])('%s is kept as it is written', async (kind) => {
    const shown = inAnAnswer(kind)[0]
    const kept = await readBlock(shown)
    expect(kept?.kind).toBe(kind)
    expect(lost(JSON.parse(shown), kept)).toEqual([])
    // What the terminal draws of one thing says of which. A report is told
    // nothing about that: there it is always the same one.
    expect(shown.includes('"of":')).toBe(OF_ONE.has(kind))
    expect(shownFor(kind)).not.toContain('"of":')
  })
})

describe('what they turn into', () => {
  test.each(alone)('%s is drawn, and can be read as text', async (kind) => {
    const block = buildBlock((await draftedOf(kind))!, context)
    expect(block?.kind).toBe(kind)
    const text = reportText(reportOf({ blocks: [block!] }))
    expect(text.length).toBeGreaterThan(reportText(reportOf()).length + 20)
    expect(text).not.toMatch(/undefined|NaN|\[object/)
  })

  test('a quote that is not on its page is not a quote', async () => {
    const block = (await draftedOf('quotes'))!
    if (block.kind !== 'quotes') throw new Error('not quotes')
    const said = [{ ...block.said[0], quote: 'He never said any of this.' }]
    expect(buildBlock({ ...block, said }, context)).toBeNull()
    expect(
      buildBlock({ ...block, said: [...said, ...block.said] }, context),
    ).toMatchObject({ said: [{ quote: QUOTE, from: PAGE }] })
  })
})
