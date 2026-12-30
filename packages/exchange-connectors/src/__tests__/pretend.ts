// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * A pretend internet and a pretend exchange. The exchange's messages are as
 * plain as can be (`{on, trades}` and so on), so a test reads like what
 * happened and not like some exchange's manual.
 */

import type {
  AccountFile,
  Asks,
  ExchangeFile,
  News,
  SocketRule,
  Topic,
  Where,
} from '../format'
import type { KeptMarkets } from '../core/exchange'
import type { Network, SocketEvents } from '../network'
import type { Market } from '../types'

export const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Waits for something to be so, or lets the expectation after it fail. */
export async function until(is: () => boolean, ms = 2000): Promise<void> {
  const end = Date.now() + ms
  while (!is() && Date.now() < end) await wait(2)
}

export class FakeSocket {
  sent: Array<string> = []
  closed = false
  constructor(
    readonly url: string,
    readonly events: SocketEvents,
  ) {}
  /** The exchange says something. */
  says(...frames: Array<unknown>): void {
    for (const frame of frames) {
      const isAsItIs = typeof frame === 'string' || frame instanceof ArrayBuffer
      this.events.onMessage(isAsItIs ? frame : JSON.stringify(frame))
    }
  }
  drops(): void {
    this.closed = true
    this.events.onClose?.(1006, 'gone')
  }
  /** What was asked for on it, in order: '+name' and '-name'. */
  get asked(): Array<string> {
    return this.sent.flatMap((frame) => {
      const { join, leave } = JSON.parse(frame) as {
        join?: Array<string>
        leave?: Array<string>
      }
      return [
        ...(join ?? []).map((name) => `+${name}`),
        ...(leave ?? []).map((name) => `-${name}`),
      ]
    })
  }
}

type Answer = unknown | Response | (() => unknown)

export class FakeNet {
  sockets: Array<FakeSocket> = []
  asked: Array<string> = []
  sent: Array<{
    method: string
    url: string
    body: string
    headers: Record<string, string>
  }> = []
  /** By a part of `GET address body`. The last answer stays. */
  answers = new Map<string, Array<Answer>>()
  refuseSockets = false

  answer(part: string, ...answers: Array<Answer>): this {
    this.answers.set(part, answers)
    return this
  }

  get socket(): FakeSocket {
    const last = this.sockets.at(-1)
    if (!last) throw new Error('Nobody connected')
    return last
  }

  network: Network = {
    wake: null,
    fetch: async (url, { method = 'GET', body, headers }) => {
      const sent = {
        method,
        url,
        body: (body ?? '') as string,
        headers: (headers ?? {}) as Record<string, string>,
      }
      this.asked.push(url)
      this.sent.push(sent)
      const found = [...this.answers].find(([part]) =>
        `${method} ${url} ${sent.body}`.includes(part),
      )
      if (!found) throw new TypeError(`fetch failed: ${url}`)
      const [, answers] = found
      const next = answers.length > 1 ? answers.shift() : answers[0]
      const answer = typeof next === 'function' ? await next() : next
      return answer instanceof Response
        ? answer.clone()
        : new Response(JSON.stringify(answer))
    },
    connect: async (url, events) => {
      if (this.refuseSockets) throw new Error('no route')
      const socket = new FakeSocket(url, events)
      this.sockets.push(socket)
      return {
        send: (frame) => void socket.sent.push(frame),
        close: () => {
          if (socket.closed) return
          socket.closed = true
          setTimeout(() => events.onClose?.(1000, ''), 0)
        },
      }
    },
  }
}

export const topic = (name: string, socket?: string): Topic => ({
  name,
  ask: name,
  socket,
})

const asIs = (to: string): Asks<any> => ({
  asks: [{ to, read: (answer) => answer }],
  read: ([answer]) => answer,
})

export const plainSocket: SocketRule = {
  url: () => 'wss://pretend.test',
  join: (names) => [JSON.stringify({ join: names })],
  leave: (names) => [JSON.stringify({ leave: names })],
  read: (frame) => (Array.isArray(frame) ? frame : [frame]) as Array<News>,
}

export const market = (base: string, more: Partial<Market> = {}): Market => ({
  id: `${base}USD`,
  kind: 'spot',
  base,
  quote: 'USD',
  open: true,
  price: { step: '0.1' },
  size: { step: '0.001' },
  contractSize: 1,
  ...more,
})

/** A list as it would come out of a storage, from where this exchange is. */
export const keptList = (
  file: ExchangeFile,
  list: Array<Market>,
  more: Partial<KeptMarkets & Where> = {},
): KeptMarkets => ({
  list,
  at: more.at ?? Date.now(),
  from: file.rest({ region: null, paper: false, ...more }) ?? '',
})

/** Takes everything, and signs with a word. */
export const pretendAccount = (
  more: Partial<AccountFile> = {},
): AccountFile => ({
  keyFields: ['word'],
  sign: ({ to, body }, { word }, at) => ({
    to,
    body,
    headers: { Signed: `${word} at ${at}` },
  }),
  ownId: (id) => `own-${id}`,
  takesExits: () => true,
  place: ({ market: of, ...order }) => ({
    to: '/place',
    method: 'POST',
    body: JSON.stringify({ ...order, market: of.id }),
    signed: true,
    urgent: true,
    read: (answer) => {
      if (!answer.id) throw new Error('What is this')
      return answer
    },
  }),
  cancel: (of, id) => [
    {
      to: `/cancel?${of.id}&${id}`,
      method: 'POST',
      signed: true,
      read: () => {},
    },
  ],
  order: (of, which) => [
    {
      to: `/order?${of.id}&${'id' in which ? which.id : which.ownId}`,
      read: (answer: any) => answer.order,
    },
  ],
  openOrders: () => asIs('/open'),
  streamsOpenOrders: true,
  pastOrders: () => asIs('/past'),
  watch: () => [topic('orders'), topic('list')],
  balances: () => asIs('/money'),
  ...more,
})

export const pretend = (more: Partial<ExchangeFile> = {}): ExchangeFile => ({
  id: 'pretend',
  name: 'Pretend',
  kinds: ['spot', 'perp'],
  rest: ({ paper }) => (paper ? null : 'https://pretend.test'),
  budget: { weight: 1000, perMs: 1000 },
  sockets: { public: plainSocket },
  markets: () => [{ to: '/markets', read: (answer) => answer }],
  timeframes: { '1m': '1' },
  candlesPerAsk: 300,
  candles: (of, _, { limit, before }) => ({
    to: `/candles?${of.id}&${limit}${before === null ? '' : `&before=${before}`}`,
    read: (answer) => answer,
  }),
  watchCandles: (of) => ({ topics: [topic(`candles:${of.id}`)] }),
  watchTicker: (of) => ({ topics: [topic(`ticker:${of.id}`)] }),
  watchTrades: (of) => ({ topics: [topic(`trades:${of.id}`)] }),
  book: (of) => ({ to: `/book?${of.id}`, read: (answer) => answer }),
  watchBook: (of) => ({ topics: [topic(`book:${of.id}`)] }),
  ...more,
})
