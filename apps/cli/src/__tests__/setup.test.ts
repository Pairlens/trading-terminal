// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import {
  LEGAL_ACKNOWLEDGMENTS_EN,
  LEGAL_VERSION,
} from '@pairlens/shared/legal-acknowledgments'
import {
  cliReadiness,
  countryNameOf,
  liveLimits,
  orderCountry,
  readCliSetup,
  writeCliSetup,
} from '../cli-config'
import { runLiveSetup, runSetup, setupStatus } from '../commands/setup'

const HERE = dirname(new URL(import.meta.url).pathname)
const CLI = resolve(HERE, '..', 'index.ts')

/** Every acknowledgment, and no to live orders. */
const ALL_YES = [...LEGAL_ACKNOWLEDGMENTS_EN.map(() => 'y'), 'n']

let dir: string
let path: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pairlens-cli-setup-'))
  path = join(dir, 'nested', 'cli.json')
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

/** Drive the prompt flow with scripted answers; null in the list ends input. */
function scripted(answers: Array<string>) {
  const queue = [...answers]
  let out = ''
  return {
    io: {
      readLine: () => Promise.resolve(queue.length ? queue.shift()! : null),
      write: (text: string) => {
        out += text
      },
    },
    output: () => out,
  }
}

describe('countryNameOf', () => {
  it('names real countries in any casing', () => {
    expect(countryNameOf('es')).toBe('Spain')
    expect(countryNameOf(' AR ')).toBe('Argentina')
  })

  it('refuses empty, malformed, unassigned and non-country codes', () => {
    for (const code of ['', 'E', 'ESP', 'XX', 'EU', 'UN', 'ZZ', '12']) {
      expect(countryNameOf(code)).toBeNull()
    }
  })
})

describe('runSetup', () => {
  it('saves the country and the current acknowledgment version', async () => {
    const { io, output } = scripted(['es', ...ALL_YES])
    const code = await runSetup(io, {
      path,
      now: () => new Date('2026-12-15T10:00:00.000Z'),
    })
    expect(code).toBe(0)
    expect(readCliSetup(path)).toEqual({
      country: 'ES',
      legal: { version: LEGAL_VERSION, at: '2026-12-15T10:00:00.000Z' },
    })
    // Every acknowledgment is shown, word for word, with the Terms link.
    for (const item of LEGAL_ACKNOWLEDGMENTS_EN) {
      expect(output()).toContain(item)
    }
    expect(output()).toContain('https://pairlens.finance/terms')
  })

  it('has no "prefer not to say": an empty country is asked again', async () => {
    const { io, output } = scripted(['', 'nowhere', 'US', ...ALL_YES])
    expect(await runSetup(io, { path })).toBe(0)
    expect(output()).toContain('A country is required to trade.')
    expect(output()).toContain('"nowhere" is not an ISO country code.')
    expect(readCliSetup(path).country).toBe('US')
  })

  it('saves nothing when any acknowledgment is declined', async () => {
    const answers = ['ES', ...ALL_YES]
    answers[4] = 'n'
    const { io } = scripted(answers)
    expect(await runSetup(io, { path })).toBe(1)
    expect(existsSync(path)).toBe(false)
  })

  it('saves nothing when input ends early', async () => {
    for (const answers of [
      ['ES', 'y', 'y'],
      ['ES', ...ALL_YES.slice(0, -1)],
      ['ES', ...ALL_YES.slice(0, -1), 'y', '50'],
    ]) {
      const { io } = scripted(answers)
      expect(await runSetup(io, { path })).toBe(1)
      expect(existsSync(path)).toBe(false)
    }
  })

  it('leaves live orders off unless somebody says yes', async () => {
    for (const answer of ['n', '', 'maybe']) {
      const { io, output } = scripted(['ES', ...ALL_YES.slice(0, -1), answer])
      expect(await runSetup(io, { path })).toBe(0)
      expect(readCliSetup(path).live).toBeUndefined()
      expect(output()).toContain('Live orders are off.')
    }
  })

  it('takes both limits, and asks again for an amount it cannot use', async () => {
    const { io, output } = scripted([
      'ES',
      ...ALL_YES.slice(0, -1),
      'y',
      'fifty',
      '0',
      '$1,500.50',
      // Less for a day than for one order.
      '100',
      '3000',
    ])
    expect(await runSetup(io, { path })).toBe(0)
    expect(readCliSetup(path).live).toEqual({
      maxOrderUsd: 1500.5,
      maxDayUsd: 3000,
    })
    expect(output()).toContain('An amount of at least $1500.5')
  })

  it('takes the country from a flag and refuses a bad one', async () => {
    const ok = scripted(ALL_YES)
    expect(await runSetup(ok.io, { path, country: 'de' })).toBe(0)
    expect(readCliSetup(path).country).toBe('DE')

    const bad = scripted(ALL_YES)
    expect(await runSetup(bad.io, { path, country: 'EU' })).toBe(1)
  })

  it('offers the country already on file as the default', async () => {
    writeCliSetup({ country: 'AR' }, path)
    const { io, output } = scripted(['', ...ALL_YES])
    expect(await runSetup(io, { path })).toBe(0)
    expect(output()).toContain('[AR]')
    expect(readCliSetup(path).country).toBe('AR')
  })
})

describe('runLiveSetup', () => {
  const ready = {
    country: 'ES',
    legal: { version: LEGAL_VERSION, at: '2026-12-15' },
  }

  it('changes the limits and nothing else', async () => {
    writeCliSetup(ready, path)
    expect(await runLiveSetup(scripted(['y', '50', '200']).io, path)).toBe(0)
    const live = { maxOrderUsd: 50, maxDayUsd: 200 }
    expect(readCliSetup(path)).toEqual({ ...ready, live })
    expect(setupStatus(path).live).toEqual({ ...live, spentUsd: 0 })

    expect(await runLiveSetup(scripted(['y', '60']).io, path)).toBe(1)
    expect(readCliSetup(path).live).toEqual(live)

    expect(await runLiveSetup(scripted(['n']).io, path)).toBe(0)
    expect(readCliSetup(path)).toEqual(ready)
  })

  it('needs the rest of setup first', async () => {
    expect(await runLiveSetup(scripted(['y', '50', '200']).io, path)).toBe(1)
    expect(existsSync(path)).toBe(false)
  })
})

describe('readiness and the order check', () => {
  it('needs both a declared country and a current acknowledgment', () => {
    expect(cliReadiness({}).ready).toBe(false)
    expect(cliReadiness({ country: 'ES' }).ready).toBe(false)
    expect(
      cliReadiness({ legal: { version: LEGAL_VERSION, at: '2026-12-15' } })
        .ready,
    ).toBe(false)
    expect(
      cliReadiness({
        country: 'ES',
        legal: { version: LEGAL_VERSION - 1, at: '2026-12-15' },
      }).ready,
    ).toBe(false)
    expect(
      cliReadiness({
        country: 'ES',
        legal: { version: LEGAL_VERSION, at: '2026-12-15' },
      }).ready,
    ).toBe(true)
  })

  it('ignores a hand-edited file it cannot trust', () => {
    writeCliSetup(
      // @ts-expect-error: deliberately malformed
      { country: '', legal: { version: 'one', at: 'yesterday' } },
      path,
    )
    expect(readCliSetup(path)).toEqual({})
  })

  it('refuses orders before setup and a --country that differs', () => {
    expect(() => orderCountry({})).toThrow('pairlens setup')
    const ready = {
      country: 'ES',
      legal: { version: LEGAL_VERSION, at: '2026-12-15' },
    }
    expect(orderCountry(ready)).toBe('ES')
    expect(orderCountry(ready, 'es')).toBe('ES')
    expect(() => orderCountry(ready, 'US')).toThrow('(ES)')
  })

  it('reads limits it cannot make sense of as off, not as no limit', () => {
    for (const live of [
      true,
      {},
      { maxOrderUsd: 50 },
      { maxOrderUsd: '50', maxDayUsd: 100 },
      { maxOrderUsd: -1, maxDayUsd: 100 },
      { maxOrderUsd: 50, maxDayUsd: null },
    ]) {
      // @ts-expect-error: edited by hand
      writeCliSetup({ country: 'ES', live }, path)
      expect(() => liveLimits(readCliSetup(path))).toThrow('setup --live')
    }
  })
})

describe('CLI wiring', () => {
  const run = async (args: Array<string>, stdin = '') => {
    const proc = Bun.spawn(['bun', CLI, ...args], {
      stdin: new Blob([stdin]),
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, PAIRLENS_CLI_CONFIG: path },
    })
    const [code, stdout, stderr] = await Promise.all([
      proc.exited,
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ])
    return { code, stdout, stderr }
  }

  it('refuses a paper order before setup, without touching a venue', async () => {
    const result = await run([
      'order',
      '--market',
      'okx',
      '--pair',
      'BTC-USDT',
      '--side',
      'buy',
      '--size',
      '0.001',
      '--mode',
      'paper',
    ])
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('setup-required')
    expect(result.stderr).toContain('pairlens setup')
  })

  it('takes no answers from a pipe', async () => {
    const answers = ['ES', ...ALL_YES].join('\n') + '\n'
    for (const flags of [[], ['--live']]) {
      const setup = await run(['setup', ...flags], answers)
      expect(setup.code).toBe(1)
      expect(JSON.parse(setup.stderr).status).toBe('setup-required')
      expect(existsSync(path)).toBe(false)
    }
  })

  // Bun has no pseudo-terminal on Windows.
  it.skipIf(process.platform === 'win32')(
    'runs setup from a keyboard and reports it with --status',
    async () => {
      const answers = ['ES', ...ALL_YES.slice(0, -1), 'y', '50', '200']
      let shown = ''
      const proc = Bun.spawn(['bun', CLI, 'setup'], {
        env: { ...process.env, PAIRLENS_CLI_CONFIG: path },
        terminal: {
          data: (terminal, bytes) => {
            shown += new TextDecoder().decode(bytes)
            // One answer for each question, as a person would.
            if (/(: |\): )$/.test(shown) && answers.length > 0) {
              shown = ''
              terminal.write(`${answers.shift()}\n`)
            }
          },
        },
      })
      expect(await proc.exited).toBe(0)
      expect(JSON.parse(readFileSync(path, 'utf8')).country).toBe('ES')

      const status = await run(['setup', '--status'])
      expect(status.code).toBe(0)
      expect(JSON.parse(status.stdout)).toMatchObject({
        ready: true,
        country: 'ES',
        acknowledgments: { version: LEGAL_VERSION },
        live: { maxOrderUsd: 50, maxDayUsd: 200, spentUsd: 0 },
      })
    },
  )

  it('refuses an order whose --country differs from the declared one', async () => {
    writeCliSetup(
      {
        country: 'ES',
        legal: { version: LEGAL_VERSION, at: new Date().toISOString() },
      },
      path,
    )
    const result = await run([
      'order',
      '--pair',
      'BTC-USDT',
      '--side',
      'buy',
      '--size',
      '0.001',
      '--country',
      'US',
    ])
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('does not match')
  })
})
