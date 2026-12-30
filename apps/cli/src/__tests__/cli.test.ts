// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'bun:test'
import { $ } from 'bun'

const HERE = dirname(new URL(import.meta.url).pathname)
const CLI = resolve(HERE, '..', 'index.ts')

/**
 * Preload that answers OKX REST from a fixture inside the CLI's own process.
 *
 * The data commands used to call the live venue on every run, with a 15s
 * timeout standing in for a ~300ms request. That is a required status check
 * built on a third-party API being reachable and fast from a CI runner: it
 * went 307ms, timeout, 216ms across three runs of identical code, and a red
 * `main` from it looks exactly like a real regression until someone opens the
 * log. The same file already skips Binance in CI over an HTTP 451, so the
 * network was a known problem here; this removes it from the rest.
 *
 * What the venue was actually contributing is response SHAPE, and that is
 * covered where it belongs — the connector conformance suite in
 * packages/plugins drives every venue's parser against recorded payloads. What
 * these tests uniquely cover is the CLI wiring around it, which the fixture
 * leaves entirely intact.
 */
const STUB = resolve(HERE, 'fixtures', 'okx-rest-stub.ts')

/** The CLI, wired to the fixture instead of the internet. */
const cli = (...args: Array<string>) =>
  $`bun --preload ${STUB} ${CLI} ${args}`.text()

/**
 * Live-venue runs still exist, they just do not gate anything: set
 * PAIRLENS_LIVE_E2E=1 to point the same commands at the real OKX. Deleting
 * them outright would drop the only check that the venue still answers the
 * way the parsers expect.
 */
const liveOnly = it.skipIf(!process.env.PAIRLENS_LIVE_E2E)

/** What came back when it went wrong: always JSON, never a stack trace. */
async function refused(...args: Array<string>) {
  const proc = Bun.spawn(['bun', '--preload', STUB, CLI, ...args], {
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [code, stdout, stderr] = await Promise.all([
    proc.exited,
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ])
  expect(code).toBe(1)
  expect(stdout).toBe('')
  return JSON.parse(stderr) as { status: string; error: string }
}

const COMMANDS = [
  'markets',
  'pairs',
  'ticker',
  'orderbook',
  'candles',
  'signals',
  'balances',
  'positions',
  'orders',
  'order',
  'cancel',
  'setup',
]

describe('CLI', () => {
  it('prints help every way it is asked for', async () => {
    for (const ask of [[], ['--help'], ['-h'], ['help']]) {
      const result = await $`bun ${CLI} ${ask}`.text()
      expect(result).toContain('Pairlens CLI')
      for (const name of COMMANDS) expect(result).toContain(`  ${name}`)
    }
  })

  it('prints the flags of one command', async () => {
    for (const ask of [
      ['candles', '--help'],
      ['help', 'candles'],
    ]) {
      const result = await $`bun ${CLI} ${ask}`.text()
      expect(result).toContain('--timeframe')
      expect(result).toContain('[required]')
      expect(result).not.toContain('--side')
    }
  })

  it('lists available markets and what each one needs', async () => {
    const markets = JSON.parse(await $`bun ${CLI} markets`.text())
    expect(markets).toHaveLength(23)
    expect(markets).toContainEqual({
      market: 'okx-futures',
      name: 'OKX Futures',
      kind: 'futures',
      orders: ['paper', 'live'],
      // One key opens both, so it is the name of the spot exchange.
      keys: ['OKX_API_KEY', 'OKX_API_SECRET', 'OKX_PASSPHRASE'],
      dataNeedsKeys: false,
    })
    for (const facts of markets) expect(Object.values(facts)).toHaveLength(6)
  })

  it('refuses what it does not understand, and says what it takes', async () => {
    const wrong: Array<[Array<string>, string]> = [
      [['nonexistent'], 'Unknown command'],
      [['candles'], '--pair'],
      [['candles', '--pair', 'BTC-USDT', '--limt', '5'], '--limit'],
      [['candles', '--pair', 'BTC-USDT', '--limit', 'abc'], '--limit must be'],
      [['candles', '--pair', 'BTC-USDT', '--format', 'xml'], 'json or csv'],
      [['candles', 'BTC-USDT'], '"BTC-USDT"'],
      [['candles', '--market', 'okex', '--pair', 'BTC-USDT'], 'kraken'],
    ]
    for (const [args, says] of wrong) {
      const answer = await refused(...args)
      expect(answer.status).toBe('usage')
      expect(answer.error).toContain(says)
    }
  })

  it('names the variables of an account it cannot find', async () => {
    const answer = await refused('ticker', '--market', 'alpaca', '--pair', 'F')
    expect(answer.status).toBe('error')
    expect(answer.error).toContain('ALPACA_API_KEY and ALPACA_API_SECRET')
  })
})

describe('candles command', () => {
  it('fetches JSON candles from OKX', async () => {
    const result = await cli(
      'candles',
      '--market',
      'okx',
      '--pair',
      'BTC-USDT',
      '--timeframe',
      '1d',
      '--limit',
      '3',
    )
    const candles = JSON.parse(result)
    expect(Array.isArray(candles)).toBe(true)
    expect(candles.length).toBe(3)
    expect(candles[0]).toHaveProperty('ts')
    expect(candles[0]).toHaveProperty('open')
    expect(candles[0]).toHaveProperty('high')
    expect(candles[0]).toHaveProperty('low')
    expect(candles[0]).toHaveProperty('close')
    expect(candles[0]).toHaveProperty('volume')
    // Oldest first, so the parser's reverse of OKX's newest-first ordering is
    // asserted rather than assumed — a detail the live version could not pin
    // without hard-coding a moment in market history.
    expect(candles[0].ts).toBeLessThan(candles[2].ts)
  })

  it('fetches CSV candles', async () => {
    const result = await cli(
      'candles',
      '--market',
      'okx',
      '--pair',
      'ETH-USDT',
      '--timeframe',
      '1d',
      '--limit',
      '2',
      '--format',
      'csv',
    )
    const lines = result.trim().split('\n')
    expect(lines[0]).toBe('ts,open,high,low,close,volume')
    expect(lines.length).toBe(3) // header + 2 rows
  })

  it('goes back page by page when there is more than one', async () => {
    // OKX gives 300 at a time and says nothing about the rest.
    const candles = JSON.parse(
      await cli(
        'candles',
        '--pair',
        'BTC-USDT',
        '--timeframe',
        '1d',
        '--limit',
        '700',
      ),
    ) as Array<{ ts: number }>
    expect(candles).toHaveLength(700)
    const steps = candles.slice(1).map(({ ts }, i) => ts - candles[i].ts)
    expect(new Set(steps)).toEqual(new Set([86_400_000]))
  })

  it('passes on what the connector says, without a stack trace', async () => {
    const answer = await refused(
      'candles',
      '--pair',
      'BTC-USDT',
      '--timeframe',
      '7m',
    )
    expect(answer).toEqual({
      status: 'error',
      error: expect.stringMatching(/^OKX has no candles of 7m. It has 1m, 3m/),
    })
  })

  // There was a Binance case here. It is gone rather than stubbed, and both
  // halves of that are deliberate.
  //
  // Stubbing it would have made it the OKX case above with a different market
  // string: all fourteen CEX connectors are built by the same
  // createCexConnectorPlugin factory, and per-venue wire shapes are already
  // covered by golden-conformance in packages/plugins. It would have asserted
  // nothing new while looking like coverage of a second venue.
  //
  // Keeping it live was worse. Binance answers a US address with HTTP 451, so
  // it was skipped in CI and ran ONLY on contributors' machines — where it
  // fails outright for anyone in the US, and fails intermittently for everyone
  // else. A test that cannot pass for a whole class of contributor teaches
  // them their tree is broken when it is not.
  //
  // What it was actually asking — does Binance still answer the way our parser
  // expects — is a live question, and it now lives with the other live
  // questions: the connector conformance suite in packages/plugins covers
  // Binance, and .github/workflows/nightly.yml runs that every night.

  liveOnly(
    'fetches candles from the live OKX API',
    async () => {
      const result =
        await $`bun ${CLI} candles --market okx --pair BTC-USDT --timeframe 1d --limit 3`.text()
      const candles = JSON.parse(result)
      expect(candles.length).toBe(3)
      expect(candles[0].close).toBeGreaterThan(0)
    },
    15000,
  )
})

describe('signals command', () => {
  it('computes signals and detects regime', async () => {
    const result = await cli(
      'signals',
      '--market',
      'okx',
      '--pair',
      'BTC-USDT',
      '--timeframe',
      '1d',
    )
    // Exact values, because the input is now known. The live version could
    // only accept any of the three regimes and any candle count, which meant
    // it passed whether or not the strategy engine had computed anything.
    expect(JSON.parse(result)).toEqual({
      market: 'okx',
      pair: 'BTC-USDT',
      timeframe: '1d',
      candles: 300,
      regime: 'chop',
      signal: null,
      recentSignal: null,
    })
  })

  liveOnly(
    'computes signals against the live OKX API',
    async () => {
      const result =
        await $`bun ${CLI} signals --market okx --pair BTC-USDT --timeframe 1d`.text()
      expect(JSON.parse(result)).toMatchObject({ candles: 300 })
    },
    15000,
  )
})
