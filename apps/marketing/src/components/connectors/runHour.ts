// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// An hour of OKX's order book, as fast as this browser can take it. The hour is
// the recording over and over. Only the library is on the clock: the messages
// are written before it starts.
import { createReplay } from './replay'
import type { Recording } from './replay'
import type { Exchange, Network } from '@pairlens/fast-exchange-connectors'

export interface Hour {
  messages: number
  /** What the library needed for all of them. */
  ms: number
}

const HOUR_MS = 3_600_000
/** The page gets a turn after this many. */
const BATCH = 600

export async function runHour(
  recording: Recording,
  open: (network: Network) => Exchange,
  hear: (done: number, ms: number) => void,
): Promise<Hour> {
  const { feed, network, stop } = createReplay(recording, undefined, false)
  const exchange = open(network)
  let books = 0
  await new Promise<void>((resolve) => {
    exchange.watchBook({ base: 'BTC', quote: 'USDT' }, () => {
      books += 1
      resolve()
    })
  })
  const { frames } = recording
  const rounds = Math.round(HOUR_MS / frames[frames.length - 1][0])
  const messages = rounds * (frames.length + 1)
  let ms = 0
  for (let done = 0; done < messages; done += BATCH) {
    const texts = feed(Math.min(BATCH, messages - done))
    const from = performance.now()
    for (const say of texts) say()
    ms += performance.now() - from
    hear(Math.min(done + BATCH, messages) / messages, ms)
    await new Promise((resolve) => setTimeout(resolve))
  }
  exchange.close()
  stop()
  return { messages: books, ms }
}
