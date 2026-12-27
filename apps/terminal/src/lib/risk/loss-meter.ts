// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Counts closed trades towards the daily loss limit.
 *
 * Knowing what share of the portfolio a trade was takes a question to the
 * exchange, so it takes a moment. Orders wait for it (`settled`), or the one
 * right after a bad loss would slip out before the limit had seen the loss.
 */
import { shareOfPortfolio } from './portfolio-share'
import type { ClosedTrade, PortfolioReading } from './portfolio-share'

export type AccountMode = 'paper' | 'live'

export type MeteredTrade = ClosedTrade & {
  /** The same in every window that hears of this trade. */
  id: string
  market: string
  pair: string
  mode: AccountMode
  credentialId: string
  /** Where the balances of the account that traded are kept. */
  scope: string
  /** When it closed, by the exchange's clock. */
  at: number
}

/** One order often fills in several pieces: they are measured together. */
const GATHER_MS = 200
/** After this, the exchange is taken not to have answered. */
export const READ_LIMIT_MS = 4000

export function createLossMeter({
  read,
  count,
  gatherMs = GATHER_MS,
  readLimitMs = READ_LIMIT_MS,
}: {
  read: (trade: MeteredTrade) => Promise<PortfolioReading>
  count: (percent: number, trade: MeteredTrade) => void
  gatherMs?: number
  readLimitMs?: number
}) {
  let waiting: Array<MeteredTrade> = []
  let running: Promise<void> | null = null

  async function measure(trades: Array<MeteredTrade>): Promise<void> {
    const reading = await inTime(read(trades[0]), readLimitMs)
    for (const trade of trades) {
      count(shareOfPortfolio(trade, reading), trade)
    }
  }

  async function run(): Promise<void> {
    try {
      while (waiting.length > 0) {
        await new Promise((resolve) => setTimeout(resolve, gatherMs))
        const byInstrument = new Map<string, Array<MeteredTrade>>()
        for (const trade of waiting) {
          const key = `${trade.scope}|${trade.pair}`
          byInstrument.set(key, [...(byInstrument.get(key) ?? []), trade])
        }
        waiting = []
        await Promise.all([...byInstrument.values()].map(measure))
      }
    } catch (err) {
      // Every order waits for this, so it must never be what stops them.
      console.warn('[risk] A closed trade was not counted:', err)
    } finally {
      running = null
    }
  }

  return {
    add(trade: MeteredTrade): void {
      waiting.push(trade)
      running ??= run()
    },
    /** Resolves once every trade so far has been counted. */
    settled: (): Promise<void> => running ?? Promise.resolve(),
  }
}

/** The answer, or null when it fails or takes too long. */
export function inTime<T>(answer: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms)
    answer.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        clearTimeout(timer)
        resolve(null)
      },
    )
  })
}
