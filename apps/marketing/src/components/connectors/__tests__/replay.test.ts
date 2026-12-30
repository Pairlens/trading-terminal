// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The recording, played to the real library: what is on the page is what OKX
// had, and after a broken line it is that again.
import { afterEach, expect, test } from 'bun:test'
import { createExchange } from '@pairlens/fast-exchange-connectors'
import { okx } from '@pairlens/fast-exchange-connectors/okx'
import recorded from '../recording.json'
import { createReplay } from '../replay'
import { runHour } from '../runHour'
import { STILL } from '../still'
import type { Happening, Recording, Replay } from '../replay'
import type { Book, Exchange } from '@pairlens/fast-exchange-connectors'

const recording = recorded as unknown as Recording
const MARKET = { base: 'BTC', quote: 'USDT' }

let open: Array<{ replay: Replay; exchange: Exchange }> = []
afterEach(() => {
  for (const { replay, exchange } of open) {
    exchange.close()
    replay.stop()
  }
  open = []
})

function listen() {
  const happened: Array<Happening> = []
  const books: Array<Book> = []
  const replay = createReplay(recording, (what) => happened.push(what))
  const exchange = createExchange(okx, { network: replay.network })
  open.push({ replay, exchange })
  exchange.watchBook(MARKET, (book) => books.push(book))
  return { replay, happened, books }
}

async function until(is: () => boolean) {
  const end = performance.now() + 8000
  while (!is()) {
    if (performance.now() > end) throw new Error('It never happened')
    await Bun.sleep(10)
  }
}

test('the page opens on the first book of the recording', () => {
  const first = (flat: ReadonlyArray<string>) =>
    Array.from({ length: 10 }, (_, at) => [
      Number(flat[2 * at]),
      Number(flat[2 * at + 1]),
    ])
  expect(first(recording.bids)).toEqual(STILL.bids.map((level) => [...level]))
  expect(first(recording.asks)).toEqual(STILL.asks.map((level) => [...level]))
})

test('a cut line is opened again, and the whole book asked for', async () => {
  const { replay, happened, books } = listen()
  await until(() => books.length > 0)
  replay.cut()
  const before = books.length
  await until(() => happened.filter((what) => what === 'whole').length === 2)
  await until(() => books.length > before)
  const [bid] = books[books.length - 1].bids
  const [ask] = books[books.length - 1].asks
  expect(bid[0]).toBeLessThan(ask[0])
}, 12_000)

test('a message that got lost is noticed', async () => {
  const { replay, happened, books } = listen()
  await until(() => books.length > 0)
  replay.lose()
  await until(() => happened.includes('lost'))
  await until(() => happened.filter((what) => what === 'whole').length === 2)
}, 12_000)

test('an hour of messages is heard to the end', async () => {
  let done = 0
  const { messages, ms } = await runHour(
    recording,
    (network) => createExchange(okx, { network }),
    (share) => (done = share),
  )
  expect(done).toBe(1)
  expect(ms).toBeGreaterThan(0)
  // The first book came before the clock.
  const { frames } = recording
  const rounds = Math.round(3_600_000 / frames[frames.length - 1][0])
  expect(messages).toBeGreaterThan(rounds * frames.length)
}, 30_000)
