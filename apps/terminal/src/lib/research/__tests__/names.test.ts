// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { companyName } from '../companies'
import { bitsOf, nameReader, namedThings, thingsIn, thingsSaid } from '../names'
import type { AskAbout } from '../ask'
import type { NamedThing, ReportBlock, ResearchReport } from '../report'

const TOPIC: AskAbout = { kind: 'topic', words: 'Who wins if the US attacks?' }
const NVIDIA: AskAbout = {
  kind: 'one',
  ref: { cls: 'stocks', market: 'alpaca', id: 'NVDA' },
  name: 'NVIDIA',
}
const BITCOIN: AskAbout = {
  kind: 'one',
  ref: { cls: 'spot', market: 'okx', id: 'BTC-USDT' },
  name: 'Bitcoin',
}

const say = (...texts: Array<string>): Array<ReportBlock> =>
  texts.map((text) => ({ kind: 'text', title: 'A title', text, cited: [] }))

const things = (
  about: AskAbout,
  blocks: Array<ReportBlock>,
  {
    finished = true,
    ...more
  }: Partial<ResearchReport> & {
    finished?: boolean
  } = {},
) => thingsIn({ blocks, members: [], ...more }, about, finished)

/** A sentence with what can be pressed in square brackets. */
const read = (
  text: string,
  {
    about = TOPIC,
    named,
    others = [],
    finished,
  }: {
    about?: AskAbout
    named?: Array<NamedThing>
    others?: Array<string>
    finished?: boolean
  } = {},
): string =>
  nameReader(things(about, say(text, ...others), { named, finished }))(text)
    .map((piece) =>
      typeof piece === 'string'
        ? piece
        : `[${[piece.name, piece.symbol].filter(Boolean).join('|')}]`,
    )
    .join('')

const CCL: NamedThing = { symbol: 'CCL', name: 'Carnival', is: 'stock' }

describe('a report from before the writer said what it names', () => {
  test('a company with its ticker behind it', () => {
    expect(
      read(
        'Carnival (CCL), Norwegian Cruise Line (NCLH) and Royal Caribbean (RCL) could face itinerary changes.',
      ),
    ).toBe(
      '[Carnival|CCL], [Norwegian Cruise Line|NCLH] and [Royal Caribbean|RCL] could face itinerary changes.',
    )
    expect(
      read(
        'Lockheed Martin (LMT) and General Dynamics (GD) are the clearest historical examples.',
      ),
    ).toBe(
      '[Lockheed Martin|LMT] and [General Dynamics|GD] are the clearest historical examples.',
    )
    expect(
      read('Exxon Mobil (XOM) and Chevron (NYSE: CVX) could benefit.'),
    ).toBe('[Exxon Mobil|XOM] and [Chevron|CVX] could benefit.')
    expect(read('Both Delta (DAL) and United (UAL) fell.')).toBe(
      'Both [Delta|DAL] and [United|UAL] fell.',
    )
  })

  test('in bold, or behind a quote', () => {
    expect(read('Then **Carnival (CCL)** fell.')).toBe(
      'Then **[Carnival|CCL]** fell.',
    )
    expect(read('They call “Royal Caribbean (RCL)” cheap.')).toBe(
      'They call “[Royal Caribbean|RCL]” cheap.',
    )
  })

  test('a fund by its letters, also without brackets', () => {
    expect(read('Gold and the GLD gold fund could attract investors.')).toBe(
      'Gold and the [GLD] gold fund could attract investors.',
    )
  })

  test('a coin everybody knows, with its letters behind it', () => {
    expect(read('Bitcoin (BTC) and Solana (SOL) could fall.')).toBe(
      '[Bitcoin|BTC] and [Solana|SOL] could fall.',
    )
  })

  test('the rows of a table that are called like companies', () => {
    const table = (name: string): Array<ReportBlock> => [
      {
        kind: 'table',
        title: 'Against its rivals',
        columns: ['Sales'],
        rows: [{ name, cells: ['+38%'] }],
        cited: [],
      },
    ]
    const found = (about: AskAbout, name: string) =>
      things(about, table(name)).find(({ symbol }) => symbol === name)?.name
    expect(found(NVIDIA, 'AMD')).toBe('Advanced Micro Devices')
    // What it is about, and what is no company.
    expect(found(NVIDIA, 'NVDA')).toBeUndefined()
    expect(found(NVIDIA, 'GDP')).toBeUndefined()
    expect(found(TOPIC, 'AMD')).toBeUndefined()
  })

  test('letters in brackets that are no company, or another one', () => {
    for (const text of [
      'Immigration and Customs Enforcement (ICE) said so.',
      'The Federal Reserve (FED) meets in January.',
      'Artificial Intelligence (AI) needs power.',
      'Airbus (AIR) and Rheinmetall (RHM) trade in Europe.',
      'Consumer prices (CPI) rose, and the economy (GDP) grew.',
      'West Texas oil (WTI) rose to 70 dollars.',
      'The Organization of the Petroleum Exporting Countries (OPEC) met.',
    ])
      expect(read(text)).toBe(text)
  })

  test('what was said once with its ticker counts everywhere', () => {
    expect(
      read('Shares of Carnival fell 7.6%, and CCL fell again.', {
        others: ['Carnival (CCL) is a cruise line.'],
      }),
    ).toBe('Shares of [Carnival] fell 7.6%, and CCL fell again.')
    // Another United, and a delta that is none.
    expect(
      read('The United States and Delta Force said nothing.', {
        others: ['Delta (DAL) and United (UAL) fell.'],
      }),
    ).toBe('The United States and Delta Force said nothing.')
  })
})

describe('a report with the list of its writer', () => {
  test('the list is what counts, in any language', () => {
    expect(
      read('嘉年华（CCL）和其他公司', { named: [{ ...CCL, name: '嘉年华' }] }),
    ).toBe('[嘉年华|CCL]和其他公司')
    expect(
      read('카니발은 하락했다', { named: [{ ...CCL, name: '카니발' }] }),
    ).toBe('[카니발]은 하락했다')
    expect(read('Die Carnival-Aktie fiel.', { named: [CCL] })).toBe(
      'Die [Carnival]-Aktie fiel.',
    )
  })

  test('its symbol behind another word for it', () => {
    expect(read('The cruise line (CCL) fell.', { named: [CCL] })).toBe(
      'The cruise line ([CCL]) fell.',
    )
  })

  test('a company called like a word', () => {
    const named: Array<NamedThing> = [
      { symbol: 'TGT', name: 'Target', is: 'stock' },
      { symbol: 'ONON', name: 'On', is: 'stock' },
    ]
    expect(read('Target prices fell. On March 2 it rose.', { named })).toBe(
      'Target prices fell. On March 2 it rose.',
    )
    expect(
      read('Target (TGT) sells less, and so does On (ONON).', { named }),
    ).toBe('[Target|TGT] sells less, and so does [On|ONON].')
    expect(read('Shares of Target fell.', { named })).toBe(
      'Shares of [Target] fell.',
    )
  })

  test('while it is written, only the list counts for a name alone', () => {
    const others = ['Chevron (CVX) is an oil company.']
    expect(
      read('Shares of Chevron rose.', {
        named: [CCL],
        others,
        finished: false,
      }),
    ).toBe('Shares of Chevron rose.')
    expect(
      read('Shares of Carnival rose.', { named: [CCL], finished: false }),
    ).toBe('Shares of [Carnival] rose.')
  })

  test('nothing that no exchange could have', () => {
    expect(
      namedThings([
        { symbol: 'RHM.DE', name: 'Rheinmetall', is: 'stock' },
        { symbol: '005930', name: 'Samsung', is: 'stock' },
        { symbol: '$brk.b', name: 'Berkshire', is: 'stock' },
        { symbol: 'GLD', name: 'SPDR Gold Shares', is: 'fund' },
        { symbol: '1INCH', name: '1inch', is: 'coin' },
        { symbol: 'none', name: 'Gold', is: 'commodity' },
      ]).map(({ symbol, is }) => `${symbol} ${is}`),
    ).toEqual(['BRK.B stock', 'GLD stock', '1INCH coin'])
  })
})

describe('coins', () => {
  test('the ones that are nothing else', () => {
    expect(read('Bitcoin fell with ether, SOL and XRP.')).toBe(
      '[Bitcoin] fell with ether, [SOL] and [XRP].',
    )
    expect(read('Bitcoin Cash is another coin.')).toBe(
      'Bitcoin Cash is another coin.',
    )
  })

  test('a pair is not half of it', () => {
    expect(read('ETH-USDT rose, and SOL/USDC too.')).toBe(
      'ETH-USDT rose, and SOL/USDC too.',
    )
    expect(read('Then $ETH rose.')).toBe('Then [ETH] rose.')
  })
})

describe('what a report is about', () => {
  test('has the page, and is not pressed in its own report', () => {
    expect(read('NVIDIA (NVDA) buys from TSMC (TSM).', { about: NVIDIA })).toBe(
      'NVIDIA (NVDA) buys from [TSMC|TSM].',
    )
    expect(read('Bitcoin and Ethereum fell.', { about: BITCOIN })).toBe(
      'Bitcoin and [Ethereum] fell.',
    )
  })

  test('the ones it was made with come with their exchange', () => {
    const member = {
      ref: { cls: 'stocks' as const, market: 'alpaca', id: 'AMD' },
      name: 'AMD',
    }
    const [amd] = things(NVIDIA, say('AMD is a rival.'), { members: [member] })
    expect(amd.member).toBe(member)
  })

  test('a drawing that pairs a symbol with a name counts as saying it', () => {
    const flow: ReportBlock = {
      kind: 'flow',
      title: 'Follow the money',
      note: '',
      centre: { name: 'It', note: '' },
      payers: [{ name: 'Microsoft', symbol: 'MSFT', note: '', weight: 3 }],
      suppliers: [{ name: 'SK Hynix', symbol: '', note: '', weight: 1 }],
      cited: [],
    }
    expect(
      things(TOPIC, [flow]).flatMap(({ symbol, is }) =>
        is === 'stock' ? [symbol] : [],
      ),
    ).toEqual(['MSFT'])
  })
})

test('the list of companies has one name for each ticker', () => {
  expect(companyName('CCL')).toBe('Carnival')
  expect(companyName('GOOGL')).toBe('Alphabet')
  expect(companyName('brk.b')).toBe('Berkshire Hathaway')
  expect(companyName('AIR')).toBeNull()
})

test('the ones it says, and not all that could be said', () => {
  const blocks = say('Carnival (CCL) fell with Bitcoin.')
  const all = things(TOPIC, blocks)
  const report = { blocks, members: [] }
  expect(
    [...thingsSaid(report, nameReader(all))].map(({ symbol }) => symbol),
  ).toEqual(['CCL', 'BTC'])
})

test('a name is one of the words that stand up one after the other', () => {
  const text = 'Both Royal Caribbean (RCL), Delta (DAL) and SOL fell.'
  const words = text.match(/\s*\S+/g) ?? []
  const read = nameReader(
    things(TOPIC, say(text), {
      named: [
        { symbol: 'RCL', name: 'Royal Caribbean', is: 'stock' },
        { symbol: 'DAL', name: 'Delta', is: 'stock' },
      ],
    }),
  )
  const bits = bitsOf(words, read(text))
  expect(
    bits.map(({ at, pieces }) => [
      at,
      ...pieces.map((piece) =>
        typeof piece === 'string' ? piece : `[${piece.text}]`,
      ),
    ]),
  ).toEqual([
    [0, 'Both'],
    [1, ' ', '[Royal Caribbean (RCL)]', ','],
    [4, ' ', '[Delta (DAL)]'],
    [6, ' and'],
    [7, ' ', '[SOL]'],
    [8, ' fell.'],
  ])
  expect(bitsOf(words, [text]).map(({ at }) => at)).toEqual(
    words.map((_, at) => at),
  )
  // Japanese has no spaces, and a word is a piece of a name there too.
  expect(bitsOf(['カーニ', 'バル', 'は'], ['カーニバルは'])).toHaveLength(3)
})
