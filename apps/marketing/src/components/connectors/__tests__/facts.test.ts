// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What /connectors shows of an order and of the size of the library is made
// again here with the package that is installed. When this fails after an
// update: `bun run connectors` in apps/marketing, and look at what changed.
import { describe, expect, test } from 'bun:test'
import { EXCHANGES } from '../exchanges'
import { FAQ } from '../faq'
import { FILES } from '../files'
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

describe('a code of your own', () => {
  const taken = Object.entries(facts.orders).filter(([, { broker }]) => broker)

  test('is shown where the library takes one, and nowhere else', async () => {
    for (const { id } of EXCHANGES) {
      const { account } = await FILES[id]()
      const fields = account?.broker ? [...account.broker.fields].sort() : null
      const { broker } = facts.orders[id]
      expect([id, broker ? Object.keys(broker.write).sort() : null]).toEqual([
        id,
        fields,
      ])
    }
  })

  test('is somewhere in the order, or the page would show nothing', () => {
    for (const [id, { broker }] of taken) {
      const code = Object.values(broker!.write)[0]
      const there = broker!.lines.some(({ value }) => value.includes(code))
      expect([id, there]).toEqual([id, true])
    }
  })

  test('is taken by as many as the questions say', () => {
    const answer = FAQ.find(({ answer: text }) =>
      text.includes('option broker'),
    )
    expect(answer?.answer).toContain(
      `${taken.length} of the ${EXCHANGES.length} let an order carry a code`,
    )
  })
})

test('it weighs what the page says', async () => {
  const sizes = await makeSizes()
  // Another version of Bun may pack a little better or worse.
  const isAbout = (now: number, then: number) =>
    expect(Math.abs(now / then - 1)).toBeLessThan(0.03)
  for (const what of ['prices', 'orders'] as const) {
    expect(sizes[what]).toHaveLength(EXCHANGES.length)
    sizes[what].forEach((size, at) => isAbout(size, facts.sizes[what][at]))
  }
}, 30_000)
