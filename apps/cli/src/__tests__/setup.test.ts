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
  checkOrderSetup,
  cliReadiness,
  countryNameOf,
  readCliSetup,
  writeCliSetup,
} from '../cli-config'
import { runSetup } from '../commands/setup'

const HERE = dirname(new URL(import.meta.url).pathname)
const CLI = resolve(HERE, '..', 'index.ts')

const ALL_YES = LEGAL_ACKNOWLEDGMENTS_EN.map(() => 'y')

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
    const { io } = scripted(['ES', 'y', 'y'])
    expect(await runSetup(io, { path })).toBe(1)
    expect(existsSync(path)).toBe(false)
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
    expect(checkOrderSetup({}).ok).toBe(false)
    const ready = {
      country: 'ES',
      legal: { version: LEGAL_VERSION, at: '2026-12-15' },
    }
    expect(checkOrderSetup(ready)).toEqual({ ok: true, country: 'ES' })
    expect(checkOrderSetup(ready, 'es')).toEqual({ ok: true, country: 'ES' })
    const mismatch = checkOrderSetup(ready, 'US')
    expect(mismatch.ok).toBe(false)
    if (!mismatch.ok) expect(mismatch.error).toContain('(ES)')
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

  it('runs setup from piped answers and reports it with --status', async () => {
    const answers = ['ES', ...ALL_YES].join('\n') + '\n'
    const setup = await run(['setup'], answers)
    expect(setup.code).toBe(0)
    expect(JSON.parse(readFileSync(path, 'utf8')).country).toBe('ES')

    const status = await run(['setup', '--status'])
    expect(status.code).toBe(0)
    const parsed = JSON.parse(status.stdout)
    expect(parsed.ready).toBe(true)
    expect(parsed.country).toBe('ES')
    expect(parsed.acknowledgments.version).toBe(LEGAL_VERSION)
  })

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
