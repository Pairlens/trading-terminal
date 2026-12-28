// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterAll, describe, expect, it } from 'bun:test'
import { addQuote, toQuote } from '../commands/ticker'
import { listenForComplaints } from '../complaints'
import { firstAnswer } from '../read-stream'
import type { Quote } from '../commands/ticker'
import type { TickerSnapshot } from '@pairlens/market-engine/types'

const realWarn = console.warn
listenForComplaints()
afterAll(() => {
  console.warn = realWarn
})

const WHERE = { market: 'mexc', pair: 'BTC-USDT' }
const NOTHING: TickerSnapshot = {
  last: 0,
  bid: 0,
  ask: 0,
  high24h: 0,
  low24h: 0,
  volume24h: 0,
  change24h: 0,
  ts: 1,
}

/** A stream that says these things, one after the other, and then nothing. */
function streamOf(...frames: Array<Partial<TickerSnapshot>>) {
  let stopped = false
  return {
    wasStopped: () => stopped,
    subscribe: (tell: (data: unknown) => void) => {
      frames.forEach((frame, i) => setTimeout(() => tell(frame), i * 5))
      return () => {
        stopped = true
      }
    },
  }
}

const read = (stream: ReturnType<typeof streamOf>) =>
  firstAnswer<Quote>(stream.subscribe, {
    what: 'price for BTC-USDT on mexc',
    add: (soFar, frame) =>
      addQuote(
        soFar,
        toQuote(WHERE, { ...NOTHING, ...(frame as TickerSnapshot) }),
      ),
    complete: (quote) => Object.values(quote).every((v) => v !== null),
    settleMs: 40,
    giveUpMs: 80,
  })

const DAY = { high24h: 120, low24h: 90, volume24h: 7, change24h: -2 }

describe('firstAnswer', () => {
  it('waits for the frame that fills the holes', async () => {
    const stream = streamOf(
      { last: 100, bid: 99, ask: 101 },
      { last: 102, ...DAY },
    )
    expect(await read(stream)).toEqual({
      ...WHERE,
      last: 102,
      bid: 99,
      ask: 101,
      ...DAY,
      ts: 1,
    })
    expect(stream.wasStopped()).toBe(true)
  })

  it('leaves a hole that nobody fills at null, never at 0', async () => {
    const quote = await read(streamOf({ last: 100, ...DAY }))
    expect(quote).toMatchObject({ last: 100, bid: null, ask: null, ...DAY })
  })

  it('gives up, and says what the connector said', async () => {
    const stream = streamOf()
    const answer = read(stream)
    console.warn('[ccxt:mexc] ticker: the socket closed')
    const error = await answer.catch((thrown: unknown) => thrown)
    expect(error).toMatchObject({
      status: 'error',
      message: 'No price for BTC-USDT on mexc after 0.08 seconds.',
      details: { reason: '[ccxt:mexc] ticker: the socket closed' },
    })
    expect(stream.wasStopped()).toBe(true)
  })
})

describe('toQuote', () => {
  it('knows a day that did not move from a day it was not told', () => {
    expect(toQuote(WHERE, { ...NOTHING, last: 1 }).change24h).toBeNull()
    expect(
      toQuote(WHERE, { ...NOTHING, last: 1, high24h: 1, low24h: 1 }),
    ).toMatchObject({ change24h: 0, volume24h: 0 })
  })
})
