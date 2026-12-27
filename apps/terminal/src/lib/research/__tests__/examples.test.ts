// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A model copies what it is shown. So every example in the instructions has to
 * be a block that the terminal itself would keep, word for word.
 */
import { describe, expect, test } from 'bun:test'

import { buildBlock } from '../build-report'
import { readDraft } from '../draft'
import { reportText } from '../report-text'
import { Library } from '../web'
import { HOW } from '../write-prompt'
import { DAY, TODAY, askOf, company, daily, reportOf, wave } from './fixtures'
import type { Around } from '../figures'
import type { BlockKind } from '../report'

const PAGE = 'https://sec.example/filing'
const QUOTE = 'A sentence of that page, word for word'
const kinds = Object.keys(HOW) as Array<BlockKind>
const read = async (kind: BlockKind) => {
  const draft = await readDraft(
    JSON.stringify({
      headline: 'x',
      summary: 'x',
      blocks: [JSON.parse(HOW[kind][0].replaceAll('https://…', PAGE))],
    }),
  )
  return draft!.blocks.at(0)
}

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
    const kept = await read(kind)
    expect(kept?.kind).toBe(kind)
    const shown = JSON.parse(HOW[kind][0].replaceAll('https://…', PAGE))
    expect(lost(shown, kept)).toEqual([])
  })
})

describe('what they turn into', () => {
  const library = new Library()
  library.add([{ url: PAGE, title: 'It', excerpt: `It says: ${QUOTE}.` }])
  const steps = (times: number, days = 400) =>
    daily(
      Array.from(
        { length: days },
        (_, i) => 100 + times * 10 * Math.sin(i / 9) + i / 20,
      ),
    )
  const around: Array<Around> = ['NVDA', 'AMD', 'AVGO', 'TSM', 'MSFT'].map(
    (symbol, i) => ({
      instrument: company(symbol),
      symbol,
      candles: steps(i + 1),
      side: i === 0 ? ('own' as const) : undefined,
    }),
  )
  const context = {
    ask: askOf({ about: { kind: 'one', ...company('NVDA') } }),
    evidence: {
      name: 'NVDA',
      facts: [],
      news: [],
      charts: [
        { pair: 'NVDA', frame: '1d' as const, candles: wave(365, 60, 80) },
      ],
      years: steps(3, 1_200),
    },
    library,
    around,
    now: TODAY + DAY / 2,
  }

  // The others are drawn from a group, a market or a list of coins.
  const alone = kinds.filter(
    (kind) => !['rank', 'finds', 'odds'].includes(kind),
  )

  test.each(alone)('%s is drawn, and can be read as text', async (kind) => {
    const block = buildBlock((await read(kind))!, context)
    expect(block?.kind).toBe(kind)
    const text = reportText(reportOf({ blocks: [block!] }))
    expect(text.length).toBeGreaterThan(reportText(reportOf()).length + 20)
    expect(text).not.toMatch(/undefined|NaN|\[object/)
  })

  test('a quote that is not on its page is not a quote', async () => {
    const block = (await read('quotes'))!
    if (block.kind !== 'quotes') throw new Error('not quotes')
    const said = [{ ...block.said[0], quote: 'He never said any of this.' }]
    expect(buildBlock({ ...block, said }, context)).toBeNull()
    expect(
      buildBlock({ ...block, said: [...said, ...block.said] }, context),
    ).toMatchObject({ said: [{ quote: QUOTE, from: PAGE }] })
  })
})
