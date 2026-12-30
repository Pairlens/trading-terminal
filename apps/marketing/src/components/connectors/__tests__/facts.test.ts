// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What /connectors shows of an order and of the size of the library is made
// again here with the package that is installed. When this fails after an
// update: `bun run connectors` in apps/marketing, and look at what changed.
import { describe, expect, test } from 'bun:test'
import { EXCHANGES } from '../exchanges'
import written from '../facts.json'
import { makeOrders, makeSizes } from '../../../../scripts/connector-facts'
import type { ConnectorFacts } from '../facts'

const facts = written as unknown as ConnectorFacts

/** Bitfinex reads the side from the sign of the size, Polymarket takes no id and
 * Kalshi has limit orders only. The page says each of them. */
const MISSING: Record<string, string> = {
  bitfinex: 'side',
  polymarket: 'id',
  kalshi: 'type',
}

describe('one order', () => {
  test('leaves for each exchange the way the page says', async () => {
    const orders = await makeOrders()
    expect(Object.keys(orders)).toHaveLength(EXCHANGES.length)
    expect(orders).toEqual(facts.orders)
  })

  test('has every word of yours in it, or the page says why not', () => {
    for (const [id, { lines }] of Object.entries(facts.orders)) {
      const there = new Set(lines.flatMap(({ of, also }) => [of, also]))
      const missing = ['market', 'side', 'type', 'size', 'price', 'id'].filter(
        (word) => !there.has(word as 'id'),
      )
      expect([id, ...missing]).toEqual([id, MISSING[id] ?? []].flat())
    }
  })
})

test('it weighs what the page says', async () => {
  const { core, upTo } = await makeSizes()
  // Another version of Bun may pack a little better or worse.
  const isAbout = (now: number, then: number) =>
    expect(Math.abs(now / then - 1)).toBeLessThan(0.03)
  isAbout(core, facts.sizes.core)
  expect(upTo).toHaveLength(EXCHANGES.length)
  upTo.forEach((size, at) => isAbout(size, facts.sizes.upTo[at]))
}, 30_000)
