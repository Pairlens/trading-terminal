// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { knownNames, mentionsIn } from '../coins'
import { postBeingRead, readPage } from '../reading'
import { flagPlace, writtenAt } from '../written'

const NOW = Date.UTC(2026, 11, 27, 12)
const said = (page: object) =>
  JSON.stringify({ href: 'https://x.com/', ...page })

describe('reading a page', () => {
  test('a page that is not a website, or not even JSON, says nothing', () => {
    expect(readPage(null, NOW)).toBeNull()
    expect(readPage('<html>', NOW)).toBeNull()
    expect(readPage('null', NOW)).toBeNull()
    expect(readPage(JSON.stringify({ href: 'tauri://x' }), NOW)).toBeNull()
  })

  test('nothing in it is trusted to be what it should be', () => {
    const reading = readPage(
      said({
        title: { toString: 'no' },
        icon: 'javascript:alert(1)',
        text: 'a'.repeat(50_000),
        posts: [{ at: 'yesterday' }, null, 7, { at: '1999-01-01T00:00:00Z' }],
        video: { width: -4, height: 'x', playing: 'yes' },
      }),
      NOW,
    )
    expect(reading).toMatchObject({ title: '', icon: '', posts: [] })
    expect(reading?.text.length).toBe(14_000)
    expect(reading?.video).toEqual({
      playing: false,
      muted: false,
      shape: 16 / 9,
    })
  })

  test('the post being read is the one a third of the way down', () => {
    const at = '2026-12-27T10:00:00Z'
    const reading = readPage(
      said({
        height: 1000,
        posts: [
          { at, top: 0, bottom: 200, text: 'one' },
          { at, top: 210, bottom: 600, text: 'two' },
          { at, top: 610, bottom: 900, text: 'three' },
        ],
      }),
      NOW,
    )
    expect(reading && postBeingRead(reading)?.text).toBe('two')
  })

  test('a post from the future is a mistake, not news', () => {
    const reading = readPage(
      said({ posts: [{ at: '2027-06-01T00:00:00Z', top: 0, bottom: 9 }] }),
      NOW,
    )
    expect(reading?.posts).toEqual([])
  })
})

describe('the coins on a page', () => {
  const known = knownNames([
    { symbol: 'DOGE', name: 'Dogecoin' },
    { symbol: 'LINK', name: 'Chainlink' },
    { symbol: 'NEAR', name: 'NEAR Protocol' },
  ])
  const tickers = (text: string) =>
    mentionsIn(text, known).map((mention) =>
      mention.kind === 'contract' ? mention.address : mention.ticker,
    )

  test('a cashtag is one, and so is the name of a coin', () => {
    expect(tickers('$WIF looks ready. Dogecoin too.')).toEqual(
      expect.arrayContaining(['WIF', 'DOGE']),
    )
  })

  test('ordinary words are not, whatever a coin is called', () => {
    expect(tickers('Use this link, it is near the top')).toEqual([])
  })

  test('an amount of money is not a coin', () => {
    expect(tickers('It costs $5 or $100K today')).toEqual([])
  })
})

describe('when a post was written, on the chart', () => {
  const minute = 60_000
  const bars = [
    { ts: 0, open: 10, close: 11 },
    { ts: 15 * minute, open: 11, close: 12 },
    { ts: 30 * minute, open: 12, close: 9 },
  ]

  test('is in the candle that was open then', () => {
    expect(writtenAt(bars, 16 * minute, 40 * minute)?.index).toBe(1)
    expect(writtenAt(bars, 30 * minute, 40 * minute)?.index).toBe(2)
  })

  test('counts from the nearer end of that candle to the price now', () => {
    const early = writtenAt(bars, 16 * minute, 40 * minute)
    expect(early?.price).toBe(11)
    expect(early?.since).toBeCloseTo((9 / 11 - 1) * 100)
    expect(writtenAt(bars, 29 * minute, 40 * minute)?.price).toBe(12)
  })

  test('is nowhere before the first candle, or long after the last', () => {
    expect(writtenAt(bars, -1, 40 * minute)).toBeNull()
    expect(writtenAt(bars, 300 * minute, 300 * minute)).toBeNull()
    expect(writtenAt([], 0, 0)).toBeNull()
  })

  test('says no percentage on candles too long to know the price', () => {
    const day = 86_400_000
    const days = bars.map((bar, i) => ({ ...bar, ts: i * day }))
    expect(writtenAt(days, day + 5, 3 * day)).toMatchObject({
      index: 1,
      since: null,
    })
  })
})

describe('the flag on that line', () => {
  test('flies towards the middle of the chart', () => {
    expect(flagPlace(100, 800, 180)).toMatchObject({ side: 'right' })
    expect(flagPlace(700, 800, 180)).toEqual({ side: 'left', shift: 0 })
  })

  test('slides back over the line in a narrow chart, and keeps its end', () => {
    for (const x of [0, 90, 150, 151, 220, 300]) {
      const { side, shift } = flagPlace(x, 300, 180)
      const left = (side === 'right' ? x : x - 180) + shift
      expect(left).toBeGreaterThanOrEqual(0)
      expect(left + 180).toBeLessThanOrEqual(300)
    }
    expect(flagPlace(150, 300, 180)).toEqual({ side: 'right', shift: -30 })
  })

  test('keeps its beginning in a chart that is narrower than it is', () => {
    expect(flagPlace(40, 120, 180)).toEqual({ side: 'right', shift: -40 })
  })
})
