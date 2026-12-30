// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The library at work for the panel at the top of the page: on the recording
// until somebody presses an exchange, then on that exchange, straight from the
// reader's browser. Nothing is contacted before that press.
import { useEffect, useState } from 'react'
import { factsOf } from './exchanges'
import { FILES } from './files'
import { createReplay } from './replay'
import { STILL } from './still'
import type { Recording, Replay } from './replay'
import type {
  Book,
  Exchange,
  ExchangeError,
  MarketLike,
} from '@pairlens/fast-exchange-connectors'

export interface Shown {
  /** Whose book it is. Of the one before while the next is on its way. */
  of: string
  bids: Book['bids']
  asks: Book['asks']
}

export interface Told {
  kind: ExchangeError['kind'] | null
  says: string
}

export interface Watching {
  book: Shown
  is: 'recording' | 'asking' | 'live' | 'refused'
  /** Books handed to us since the start, and in the last second. */
  count: number
  perSecond: number
  /** What it said when it could not. */
  told: Told | null
  /** Of a prediction market: what the book is about. */
  question: { event: string; answer: string } | null
}

/** Eight times a second is what an eye can follow, and a book of Kraken's
 * changes ninety times. */
const DRAW_MS = 120

const START: Watching = {
  book: { of: 'okx', ...STILL },
  is: 'recording',
  count: 0,
  perSecond: 0,
  told: null,
  question: null,
}

export const loadRecording = async (): Promise<Recording> =>
  (await import('./recording.json')).default as unknown as Recording

/** The question most people bet on right now, and its first answer. */
async function busiest(exchange: Exchange) {
  const events = await exchange.events({ busy: true }, 5)
  for (const event of events)
    for (const market of event.markets) {
      const [answer] = market.outcomes
      if (answer?.price && answer.price > 0.05 && answer.price < 0.95)
        return {
          market: { outcome: answer.id } satisfies MarketLike,
          question: { event: market.question, answer: answer.label },
        }
    }
  throw new Error('Nobody is betting on anything')
}

/** `who` is null for the recording. What was drawn stays when `running` ends,
 * and nothing is connected any more. */
export function useBook(who: string | null, running: boolean): Watching {
  const [shown, setShown] = useState<Watching>(START)

  useEffect(() => {
    if (!running) return
    let over = false
    let exchange: Exchange | null = null
    let replay: Replay | null = null
    let latest: Book | null = null
    let changed = false
    let count = 0
    let before = 0
    const seconds: Array<number> = []

    const put = (part: Partial<Watching>) =>
      setShown((old) => ({ ...old, ...part }))

    const of = who ?? 'okx'
    put({
      is: who ? 'asking' : 'recording',
      told: null,
      count: 0,
      perSecond: 0,
      question: null,
    })

    const draw = setInterval(() => {
      if (!latest || !changed) return
      changed = false
      const { bids, asks } = latest
      put({
        book: { of, bids: bids.slice(0, 12), asks: asks.slice(0, 12) },
        count,
      })
    }, DRAW_MS)
    const each = setInterval(() => {
      seconds.push(count - before)
      before = count
      if (seconds.length > 4) seconds.shift()
      put({
        perSecond: Math.round(
          seconds.reduce((sum, one) => sum + one, 0) / seconds.length,
        ),
      })
    }, 1000)

    const say = (error: unknown) => {
      if (over) return
      const { kind, message } = error as ExchangeError
      put({
        is: 'refused',
        told: { kind: kind ?? null, says: message || 'Nothing came back' },
      })
    }

    const start = async () => {
      const [{ createExchange }, file, recording] = await Promise.all([
        import('@pairlens/fast-exchange-connectors'),
        FILES[of](),
        who ? null : loadRecording(),
      ])
      if (over) return
      if (recording) replay = createReplay(recording)
      exchange = createExchange(file, replay ? { network: replay.network } : {})
      let market: MarketLike
      let question: Watching['question'] = null
      const { quote } = factsOf(of)
      if (quote) market = { base: 'BTC', quote }
      else ({ market, question } = await busiest(exchange))
      if (over) return
      exchange.watchBook(
        market,
        (book) => {
          if (!latest && who) put({ is: 'live', told: null, question })
          latest = book
          changed = true
          count += 1
        },
        (state) => {
          if (state.is === 'refused') say(state.error)
          // It goes on trying by itself, and says so until a book is there.
          if (state.is === 'waiting' && !latest && state.error) say(state.error)
        },
      )
    }
    start().catch(say)

    return () => {
      over = true
      clearInterval(draw)
      clearInterval(each)
      exchange?.close()
      replay?.stop()
    }
  }, [who, running])

  return shown
}
