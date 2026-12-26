// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * `order` on every exchange it can trade on, paper and live, read from the
 * request that leaves. The app's own places to order from are in
 * `apps/terminal/src/lib/orders/__tests__/orders-at-the-exit.test.ts`.
 */
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from 'bun:test'
import * as all from '@pairlens/plugins/all'
import { fakeInternet } from '@pairlens/plugins/test-utils/fake-internet'
import { readArrived } from '@pairlens/plugins/test-utils/order-reader'
import {
  READ_NOT_SENT,
  WIRE_CREDENTIALS,
} from '@pairlens/plugins/test-utils/order-wire'
import {
  NOWHERE_TO_PRACTISE,
  NO_PAPER,
  tapConnectors,
} from '@pairlens/plugins/test-utils/tapped-connectors'
import { LEGAL_VERSION } from '@pairlens/shared/legal-acknowledgments'
import { CLI_CONFIG_ENV, writeCliSetup } from '../cli-config'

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
const { getAvailableMarkets } = await import('../connector')

const internet = fakeInternet()
const realFetch = globalThis.fetch
const realConfig = process.env[CLI_CONFIG_ENV]
const dir = mkdtempSync(join(tmpdir(), 'pairlens-cli-exit-'))

const said: Array<string> = []
const quiet = [
  spyOn(console, 'log').mockImplementation(() => {}),
  spyOn(console, 'error').mockImplementation((line) => {
    said.push(String(line))
  }),
  // The command ends its process when it is done.
  spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('done')
  }),
]

beforeAll(() => {
  process.env[CLI_CONFIG_ENV] = join(dir, 'cli.json')
  writeCliSetup({
    country: 'ES',
    legal: { version: LEGAL_VERSION, at: new Date().toISOString() },
  })
  globalThis.fetch = internet.answer as typeof fetch
})

afterEach(() => {
  said.length = 0
  internet.sent.length = 0
  for (const { sent } of connectors) sent.length = 0
})

afterAll(() => {
  for (const spy of quiet) spy.mockRestore()
  globalThis.fetch = realFetch
  if (realConfig === undefined) delete process.env[CLI_CONFIG_ENV]
  else process.env[CLI_CONFIG_ENV] = realConfig
  rmSync(dir, { recursive: true, force: true })
})

type Flags = Parameters<typeof order>[0]

/** Answers with why it was refused, or nothing. */
async function run(flags: Omit<Flags, keyof typeof WIRE_CREDENTIALS>) {
  await order({ ...WIRE_CREDENTIALS, ...flags }).catch((error: Error) => {
    if (error.message !== 'done') throw error
  })
  const refused = said.join('\n')
  return refused.includes(READ_NOT_SENT) ? undefined : refused || undefined
}

const modes: Array<Flags['mode']> = ['paper', 'live']

describe.each(connectors.map((venue) => [venue.market, venue] as const))(
  '%s',
  (market, { pair, futures, sent }) => {
    test.each(modes)('%s', async (mode) => {
      const size = futures ? '10' : '0.01'
      const refused = await run({
        market,
        pair,
        side: 'sell',
        type: 'limit',
        size,
        price: '61000',
        mode,
      })
      if (mode === 'paper' && NO_PAPER.has(market)) {
        expect(refused).toContain(NOWHERE_TO_PRACTISE)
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
  },
)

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
      { ...limit, market: 'alpaca', pair: 'AAPL', price: '190' },
      { ...limit, ...keys, market: 'kalshi', pair: 'KXBTC-T1', price: '0.4' },
    ]
    for (const flags of both) expect(await run(flags)).toBeUndefined()
    const paper = mode === 'paper'
    expect(internet.sent).toMatchObject([
      { market: 'alpaca', paper, size: 10, counts: 'coins', price: 190 },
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
  expect(refused).toContain('price')
  expect(venue.sent).toEqual([])
})

test('everything it can trade on is here', () => {
  const read = connectors.map(({ market }) => market)
  // A wallet signs for Polymarket, and the command line has none.
  expect([...read, 'alpaca', 'kalshi', 'polymarket'].sort()).toEqual(
    getAvailableMarkets().sort(),
  )
})
