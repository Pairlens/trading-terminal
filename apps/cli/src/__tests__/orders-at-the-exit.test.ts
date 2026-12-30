// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * `order` on every exchange it can trade on, paper and live, read from the
 * request that leaves. The app's own places to order from are in
 * `apps/terminal/src/lib/orders/__tests__/orders-at-the-exit.test.ts`.
 */
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from 'bun:test'
import * as all from '@pairlens/plugins/all'
import { fakeInternet } from '@pairlens/plugins/test-utils/fake-internet'
import { readArrived } from '@pairlens/plugins/test-utils/order-reader'
import { openCountryFor } from '@pairlens/plugins/test-utils/open-country'
import {
  READ_NOT_SENT,
  WIRE_CREDENTIALS,
  WIRE_PRICE,
} from '@pairlens/plugins/test-utils/order-wire'
import {
  NO_PAPER,
  tapConnectors,
} from '@pairlens/plugins/test-utils/tapped-connectors'
import { LEGAL_VERSION } from '@pairlens/shared/legal-acknowledgments'
import { CLI_CONFIG_ENV, readCliSetup, writeCliSetup } from '../cli-config'
import { spentToday, tallyPath } from '../live-tally'
import { CliError } from '../output'
import type { CliSetup } from '../cli-config'

const connectors = await tapConnectors()

// The command picks its connectors by name from this module. Each exchange
// keeps its name and its manifest, and hands its requests to us.
const exported = { ...all } as Record<string, unknown>
for (const { manifest, create } of connectors) {
  const [name] = Object.entries(all).find(
    ([, value]) => (value as { id?: string } | null)?.id === manifest.id,
  )!
  const factory = `create${name[0].toUpperCase()}${name.slice(1)}`
  exported[factory.replace(/Manifest$/, 'Plugin')] = create
}
void mock.module('@pairlens/plugins/all', () => exported)

const { order } = await import('../commands/order')
const { factsOf, getAvailableMarkets } = await import('../connector')

const internet = fakeInternet()
const realFetch = globalThis.fetch
const realConfig = process.env[CLI_CONFIG_ENV]
const dir = mkdtempSync(join(tmpdir(), 'pairlens-cli-exit-'))

const ready: CliSetup = {
  country: 'CL',
  legal: { version: LEGAL_VERSION, at: new Date().toISOString() },
}
const allowed = { ...ready, live: { maxOrderUsd: 1e3, maxDayUsd: 1e6 } }

beforeAll(() => {
  process.env[CLI_CONFIG_ENV] = join(dir, 'cli.json')
  globalThis.fetch = internet.answer as typeof fetch
})

beforeEach(() => writeCliSetup(allowed))

afterEach(() => {
  internet.sent.length = 0
  for (const { sent } of connectors) sent.length = 0
})

afterAll(() => {
  globalThis.fetch = realFetch
  if (realConfig === undefined) delete process.env[CLI_CONFIG_ENV]
  else process.env[CLI_CONFIG_ENV] = realConfig
  rmSync(dir, { recursive: true, force: true })
})

type Flags = Parameters<typeof order>[0]

/** Answers with why it was refused, or nothing when it got to the exchange. */
async function run(flags: Flags): Promise<CliError | undefined> {
  writeCliSetup({ ...readCliSetup(), country: openCountryFor(flags.market) })
  try {
    await order({ keys: WIRE_CREDENTIALS, ...flags })
  } catch (error) {
    if (!(error instanceof CliError)) throw error
    return error.message.includes(READ_NOT_SENT) ? undefined : error
  }
  return undefined
}

const modes: Array<Flags['mode']> = ['paper', 'live']

describe.each(connectors.map((venue) => [venue.market, venue] as const))(
  '%s',
  (market, { pair, futures, sent, contract, account }) => {
    test.each(modes)('%s', async (mode) => {
      const size = futures ? String(0.01 / contract) : '0.01'
      const refused = await run({
        keys: account,
        market,
        pair,
        side: 'sell',
        type: 'limit',
        size,
        price: '61000',
        mode,
      })
      if (mode === 'paper' && NO_PAPER.has(market)) {
        expect(refused?.message).toContain('no paper trading environment')
        expect(sent).toEqual([])
        return
      }
      expect(refused).toBeUndefined()
      expect(sent.map((message) => readArrived(market, message))).toMatchObject(
        [
          {
            paper: mode === 'paper',
            side: 'sell',
            type: 'limit',
            size: Number(size),
            counts: futures ? 'contracts' : 'coins',
            price: 61000,
          },
        ],
      )
    })

    test('a live order over the limit stays here', async () => {
      const coins = futures ? contract : 1
      const over = String(Math.ceil((1000 / WIRE_PRICE / coins) * 100) / 50)
      const refused = await run({
        market,
        pair,
        side: 'buy',
        type: 'market',
        size: over,
        mode: 'live',
      })
      expect(refused?.status).toBe('over-limit')
      expect(sent).toEqual([])
    })

    test('without live orders switched on, nothing leaves', async () => {
      writeCliSetup(ready)
      const refused = await run({
        market,
        pair,
        side: 'sell',
        type: 'limit',
        size: '1',
        price: '1',
        mode: 'live',
      })
      expect(refused?.status).toBe('live-off')
      expect(sent).toEqual([])
    })

    test('the variables it names are the ones it needs', async () => {
      const { keys, orders } = factsOf(market)
      const { passphrase, ...pairOfKeys } = account
      const refused = await run({
        market,
        pair,
        side: 'buy',
        type: 'limit',
        size: futures ? String(0.001 / contract) : '0.001',
        price: '60000',
        mode: orders[0],
        keys: pairOfKeys,
      })
      if (keys.some((name) => name.endsWith('_PASSPHRASE'))) {
        expect(refused?.message).toContain(keys.at(-1))
        expect(sent).toEqual([])
      } else {
        expect(refused).toBeUndefined()
        expect(sent).toHaveLength(1)
      }
    })
  },
)

test('where a paper order can go is what the connectors say', () => {
  const live = getAvailableMarkets().filter(
    (market) => !factsOf(market).orders.includes('paper'),
  )
  expect(live.sort()).toEqual([...NO_PAPER, 'polymarket'].sort())
})

test('an order the exchange refused does not count towards the day', async () => {
  const before = spentToday()
  const [venue] = connectors.filter(({ market }) => market === 'kraken')
  await run({
    market: venue.market,
    pair: venue.pair,
    side: 'buy',
    type: 'limit',
    size: '0.01',
    price: '60000',
    mode: 'live',
  })
  // The tapped exchange answers every order with an error.
  expect(readFileSync(tallyPath(), 'utf8')).toContain('"usd":600')
  expect(spentToday()).toBe(before)
})

test('an order nobody can account for is no refusal, and it counts', async () => {
  const before = spentToday()
  const [venue] = connectors.filter(({ market }) => market === 'hyperliquid')
  const answers = venue.answers!
  const lose = () => {
    throw new TypeError('gone')
  }
  Object.assign(answers, { order: lose, orderStatus: lose })
  // It is looked for three times, seconds apart.
  const later = globalThis.setTimeout
  const hurry = spyOn(globalThis, 'setTimeout').mockImplementation(((
    then: () => void,
  ) => later(then, 0)) as typeof setTimeout)
  try {
    const refused = await run({
      keys: venue.account,
      market: venue.market,
      pair: venue.pair,
      side: 'buy',
      type: 'limit',
      size: '0.01',
      price: '60000',
      mode: 'live',
    })
    expect(refused?.status).toBe('unknown')
    expect(refused?.message).toContain('`orders`')
    expect(venue.sent).toHaveLength(1)
    // Counted at the price of the market, which is above its limit.
    expect(spentToday()).toBeGreaterThanOrEqual(before + 600)
  } finally {
    hurry.mockRestore()
    delete answers['order']
    delete answers['orderStatus']
  }
})

test('alpaca counts shares and kalshi counts contracts', async () => {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  for (const mode of modes) {
    const limit = { side: 'buy', type: 'limit', size: '10', mode } as const
    const keys = { ...WIRE_CREDENTIALS, apiSecret: privateKey }
    const both = [
      { ...limit, market: 'alpaca', pair: 'AAPL', price: '19' },
      { ...limit, keys, market: 'kalshi', pair: 'KXBTC-T1', price: '0.4' },
    ]
    for (const flags of both) expect(await run(flags)).toBeUndefined()
    const paper = mode === 'paper'
    expect(internet.sent).toMatchObject([
      { market: 'alpaca', paper, size: 10, counts: 'coins', price: 19 },
      { market: 'kalshi', paper, size: 10, counts: 'contracts', price: 0.4 },
    ])
    internet.sent.length = 0
  }
})

test('a price on a market order is a question, not an order', async () => {
  const [venue] = connectors
  const refused = await run({
    market: venue.market,
    pair: venue.pair,
    side: 'buy',
    type: 'market',
    size: '0.01',
    price: '61000',
    mode: 'live',
  })
  expect(refused?.message).toContain('price')
  expect(venue.sent).toEqual([])
})

test('everything it can trade on is here', () => {
  const read = connectors.map(({ market }) => market)
  // A wallet signs for Polymarket, and the command line has none.
  expect([...read, 'alpaca', 'kalshi', 'polymarket'].sort()).toEqual(
    getAvailableMarkets().sort(),
  )
})
