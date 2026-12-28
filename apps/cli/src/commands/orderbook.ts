// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { priceText } from '../price-text'
import { firstAnswer, untilStopped } from '../read-stream'
import type { PluginManager } from '@pairlens/plugin-system/manager'
import type {
  OrderbookLevel,
  OrderbookUpdate,
} from '@pairlens/market-engine/types'

type Ask = { market: string; pair: string; levels: number }

/** Best price first on both sides, as `[price, size]`. */
export type Book = {
  market: string
  pair: string
  bids: Array<OrderbookLevel>
  asks: Array<OrderbookLevel>
  ts: number
}

function readFrame(ask: Ask, data: unknown): Book | null {
  const update = data as Partial<OrderbookUpdate> | null
  if (!update?.bids?.length && !update?.asks?.length) return null
  return {
    market: ask.market,
    pair: ask.pair,
    bids: (update.bids ?? []).slice(0, ask.levels),
    asks: (update.asks ?? []).slice(0, ask.levels),
    ts: update.ts ?? Date.now(),
  }
}

const listen =
  (manager: PluginManager, { market, pair }: Ask) =>
  (tell: (data: unknown) => void) =>
    manager.subscribe('market-data:orderbook', { pair }, tell, { market, pair })

export function orderbook(manager: PluginManager, ask: Ask): Promise<Book> {
  return firstAnswer<Book>(listen(manager, ask), {
    what: `order book for ${ask.pair} on ${ask.market}`,
    add: (soFar, frame) => readFrame(ask, frame) ?? soFar,
    // One side alone is a book somebody bought out, or half a frame.
    complete: ({ bids, asks }) => bids.length > 0 && asks.length > 0,
  })
}

function draw(book: Book): void {
  const row = ([price, size]: OrderbookLevel, colour: number) =>
    `\x1b[${colour}m${priceText(price).padEnd(16)}\x1b[0m${priceText(size)}`
  const lines = [
    `${book.pair} on ${book.market}`,
    '',
    `${'Price'.padEnd(16)}Size`,
    ...[...book.asks].reverse().map((level) => row(level, 31)),
    '-'.repeat(32),
    ...book.bids.map((level) => row(level, 32)),
  ]
  process.stdout.write(`\x1b[2J\x1b[H${lines.join('\n')}\n`)
}

export async function watchOrderbook(
  manager: PluginManager,
  ask: Ask,
): Promise<never> {
  const show = (book: Book) =>
    process.stdout.isTTY === true
      ? draw(book)
      : console.log(JSON.stringify(book))
  show(await orderbook(manager, ask))
  return untilStopped(() =>
    listen(
      manager,
      ask,
    )((frame) => {
      const book = readFrame(ask, frame)
      if (book !== null) show(book)
    }),
  )
}
