// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Forty seconds of OKX, played to the real library through a network of our own.
//
// The library never goes online by itself: an app hands in a `Network`. This one
// answers with frames that OKX sent on 30 December 2026, spelled the way OKX
// spells them, so what is on the page is the published package at work and
// nobody's browser has contacted an exchange for it. It can also do to the line
// what happens to lines: cut it, lose a message, sleep.
import type { Network, SocketEvents } from '@pairlens/fast-exchange-connectors'

/** Prices and sizes by turns, as the exchange wrote them. "0" is a level that
 * is gone. */
type Flat = ReadonlyArray<string>

export interface Recording {
  bids: Flat
  asks: Flat
  /** Milliseconds from the start, then what changed on either side. */
  frames: ReadonlyArray<readonly [number, Flat, Flat]>
}

export type Happening =
  /** One message with what changed. */
  | 'change'
  /** One with the whole book. */
  | 'whole'
  | 'opened'
  | 'asked'
  | 'left'
  /** What we do to it. */
  | 'cut'
  | 'lost'
  | 'asleep'
  | 'awake'

export interface Replay {
  network: Network
  /** The connection is gone, the way a lift or a tunnel takes it. */
  cut: () => void
  /** The next message never arrives. */
  lose: () => void
  /** Nothing moves until `wake`. */
  sleep: () => void
  wake: (gapMs: number) => void
  /** Stands still, for whoever pressed pause or scrolled on. */
  hold: (on: boolean) => void
  /** The next messages, written and not yet sent. For one that is not `timed`. */
  feed: (count: number) => Array<() => void>
  stop: () => void
}

/** About what it takes to reach OKX from Europe and to come back. */
const TRIP_MS = 45
const PAIR = 'BTC-USDT'

const pairs = (flat: Flat) => {
  const levels: Array<[string, string]> = []
  for (let i = 0; i < flat.length; i += 2) levels.push([flat[i], flat[i + 1]])
  return levels
}
/** OKX puts four things in a level: price, size, a zero and how many orders. */
const spell = (levels: Iterable<[string, string]>) =>
  Array.from(levels, ([price, size]) => [price, size, '0', '1'])

const MARKET = {
  instId: PAIR,
  instType: 'SPOT',
  baseCcy: 'BTC',
  quoteCcy: 'USDT',
  settleCcy: '',
  instFamily: '',
  ctType: '',
  ctVal: '',
  ctMult: '',
  tickSz: '0.1',
  lotSz: '0.00000001',
  minSz: '0.00001',
  maxLmtSz: '9999999999',
  lever: '10',
  state: 'live',
}

/** What turns one side into another, level by level. */
function between(from: Map<string, string>, to: Map<string, string>) {
  const changes: Array<[string, string]> = []
  for (const [price] of from) if (!to.has(price)) changes.push([price, '0'])
  for (const [price, size] of to)
    if (from.get(price) !== size) changes.push([price, size])
  return changes
}

export function createReplay(
  recording: Recording,
  hear: (what: Happening, levels: number) => void = () => {},
  /** Off, it sends nothing by itself, only what `feed` was asked for. */
  isTimed = true,
): Replay {
  const start = {
    bids: new Map(pairs(recording.bids)),
    asks: new Map(pairs(recording.asks)),
  }
  const { frames } = recording
  /** The book at the exchange, whoever is listening. */
  const book = { bids: new Map(start.bids), asks: new Map(start.asks) }
  let next = 0
  let seq = 1000

  let line: SocketEvents | null = null
  let joined = false
  let losing = false
  let sleeping = false
  let held = !isTimed
  let timer: ReturnType<typeof setTimeout> | undefined
  const waiting = new Set<ReturnType<typeof setTimeout>>()
  const wakers = new Set<(event: WakeCall) => void>()

  const later = (work: () => void, ms = TRIP_MS) => {
    const id = setTimeout(() => {
      waiting.delete(id)
      work()
    }, ms)
    waiting.add(id)
  }

  const write = (
    action: 'snapshot' | 'update',
    bids: Iterable<[string, string]>,
    asks: Iterable<[string, string]>,
    before: number,
  ) => {
    const data = [
      {
        bids: spell(bids),
        asks: spell(asks),
        ts: String(Date.now()),
        checksum: 0,
        seqId: seq,
        prevSeqId: before,
      },
    ]
    const arg = { channel: 'books', instId: PAIR }
    const text = JSON.stringify({ arg, action, data })
    const size = data[0].bids.length + data[0].asks.length
    return { text, size }
  }

  /** The book at the exchange moves, whether anybody is told or not. */
  const move = (
    bids: Array<[string, string]>,
    asks: Array<[string, string]>,
  ) => {
    for (const [side, changes] of [
      [book.bids, bids],
      [book.asks, asks],
    ] as const)
      for (const [price, size] of changes)
        if (size === '0') side.delete(price)
        else side.set(price, size)
    seq += 1
    return write('update', bids, asks, seq - 1)
  }

  const change = (
    bids: Array<[string, string]>,
    asks: Array<[string, string]>,
  ) => {
    const { text, size } = move(bids, asks)
    if (!joined || sleeping) return
    if (losing) {
      losing = false
      hear('lost', size)
      return
    }
    line?.onMessage(text)
    hear('change', size)
  }

  /** What the next moment of the recording changes. After the end it begins
   * again, and the step back to its start is one more change. */
  const step = () => {
    if (next === frames.length) {
      next = 0
      return [
        between(book.bids, start.bids),
        between(book.asks, start.asks),
      ] as const
    }
    const [, bids, asks] = frames[next]
    next += 1
    return [pairs(bids), pairs(asks)] as const
  }

  /** Lets the recording go on from here. */
  const play = () => {
    clearTimeout(timer)
    if (held) return
    const from = next === 0 ? 0 : frames[next - 1][0]
    timer = setTimeout(
      () => {
        change(...step())
        play()
      },
      next === frames.length ? 100 : frames[next][0] - from,
    )
  }

  const network: Network = {
    isWebPage: true,
    fetch: (url) =>
      new Promise((resolve) =>
        later(() => {
          const isList = url.includes('/public/instruments')
          resolve(Response.json({ code: '0', data: isList ? [MARKET] : [] }))
        }),
      ),
    connect: (_url, events) =>
      new Promise((resolve) =>
        later(() => {
          line = events
          joined = false
          events.onOpen?.()
          hear('opened', 0)
          resolve({
            send: (text) => {
              if (line !== events) return
              if (text === 'ping') {
                later(() => events.onMessage('pong'))
                return
              }
              const { op } = JSON.parse(text) as { op: string }
              if (op === 'unsubscribe') {
                joined = false
                hear('left', 0)
              }
              if (op !== 'subscribe') return
              hear('asked', 0)
              later(() => {
                if (line !== events) return
                joined = true
                const { text, size } = write(
                  'snapshot',
                  book.bids,
                  book.asks,
                  -1,
                )
                events.onMessage(text)
                hear('whole', size)
              })
            },
            close: () => {
              if (line === events) line = null
            },
          })
        }),
      ),
    wake: {
      subscribe: (listener) => {
        wakers.add(listener)
        return () => wakers.delete(listener)
      },
    },
  }

  play()
  return {
    network,
    cut: () => {
      const gone = line
      line = null
      joined = false
      hear('cut', 0)
      gone?.onClose?.(1006, '')
    },
    lose: () => {
      losing = true
    },
    sleep: () => {
      sleeping = true
      hear('asleep', 0)
    },
    wake: (gapMs) => {
      sleeping = false
      hear('awake', 0)
      for (const listener of [...wakers]) listener({ reason: 'resume', gapMs })
    },
    hold: (on) => {
      held = on
      if (on) clearTimeout(timer)
      else play()
    },
    feed: (count) =>
      Array.from({ length: count }, () => {
        const { text } = move(...step())
        return () => line?.onMessage(text)
      }),
    stop: () => {
      clearTimeout(timer)
      for (const id of waiting) clearTimeout(id)
      wakers.clear()
    },
  }
}

type WakeCall = { reason: 'resume' | 'online'; gapMs: number }
