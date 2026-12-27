// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What does not get through is done again by itself.
 *
 * Until December 2026 a setting that could not be sent was forgotten: the
 * queue was emptied before the request, and nothing put it back. The other
 * devices heard of it when somebody changed that same setting once more, and a
 * plugin switched off without a connection came back on at the next start.
 */
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test'

import { OutOfReach, TryAgain, outOfReach } from '../try-again'
import { Device, pretendDevices } from './devices'

const use = pretendDevices()
const { SyncCoordinator, currentSyncStatus } =
  await import('../sync-coordinator')
const { noteUnsent, sendPlugin, tellUnsent, unsentPlugins, unsentSettings } =
  await import('../unsent')

const DEBOUNCE_MS = 1500
const AGAIN_MS = 40

type Entries = Record<string, { value: unknown; updatedAt: number }>

/** The account, as far as settings and plugins go. */
class Account {
  settings: Entries = {}
  plugins: Record<string, { enabled: boolean }> = {}
  puts: Array<{ path: string; body: unknown }> = []
  /** Throws for a server that cannot be reached, or answers instead of it. */
  gate: (path: string, body: unknown) => Response | null = () => null

  fetch = async (input: string, init?: RequestInit): Promise<Response> => {
    const { pathname } = new URL(input)
    const body = init?.body ? JSON.parse(String(init.body)) : null
    const stopped = this.gate(pathname, body)
    if (stopped) return stopped
    if (body) this.puts.push({ path: pathname, body })
    if (pathname === '/api/sync/preferences') {
      for (const [key, entry] of Object.entries(
        (body?.entries ?? {}) as Entries,
      )) {
        const mine = this.settings[key] as Entries[string] | undefined
        if (!mine || entry.updatedAt >= mine.updatedAt)
          this.settings[key] = entry
      }
      return Response.json({ entries: this.settings })
    }
    if (pathname.startsWith('/api/plugins/') && body) {
      this.plugins[body.pluginId] = body
      return Response.json(body)
    }
    if (pathname.startsWith('/api/user/workspace/')) {
      return body ? Response.json({}) : new Response('', { status: 404 })
    }
    return Response.json({ workflows: [], rules: [], bindings: [] })
  }
}

const unplugged = () => {
  throw new TypeError('Failed to fetch')
}

const realFetch = globalThis.fetch
let account: Account
let device: Device
let coordinator: InstanceType<typeof SyncCoordinator>

/** The settings that were sent, one entry per request. */
const sent = () =>
  account.puts
    .filter(({ path }) => path === '/api/sync/preferences')
    .map(({ body }) => body as { entries: Entries })

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function until(what: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms
  while (!what() && Date.now() < end) await wait(10)
  expect(what()).toBe(true)
}

/** Opens the app on this device. */
async function open(user = 'user-1'): Promise<void> {
  coordinator = new SyncCoordinator(
    'https://server.test',
    async () => 'token',
    {
      tryAgainMs: AGAIN_MS,
    },
  )
  await coordinator.setSession(user)
}

/** Changed the way a settings screen does it. */
function change(key: string, value: unknown): void {
  device.write(key, value)
  coordinator.markDirty(key, value)
}

beforeEach(async () => {
  device = new Device()
  use(device)
  account = new Account()
  globalThis.fetch = ((input: string, init?: RequestInit) =>
    account.fetch(input, init)) as typeof fetch
  await open()
})
afterEach(() => coordinator.destroy())
afterAll(() => {
  globalThis.fetch = realFetch
})

describe('a setting', () => {
  test('changed without a connection is sent once there is one', async () => {
    account.gate = unplugged
    change('language', 'es')
    await wait(DEBOUNCE_MS + 100)
    expect(currentSyncStatus()).toBe('error')
    expect(account.settings).toEqual({})

    account.gate = () => null
    await until(() => account.settings.language?.value === 'es')
    await until(() => currentSyncStatus() === 'synced')
    expect(unsentSettings()).toEqual([])
  })

  test('is sent with the moment it was changed, not the one it got there', async () => {
    const before = Date.now()
    account.gate = () => new Response('', { status: 503 })
    change('language', 'es')
    const after = Date.now()
    await wait(DEBOUNCE_MS + 100)
    // Somebody chose something else on the other device in the meantime.
    const newer = { value: 'de', updatedAt: Date.now() }
    account.settings = { language: newer }
    account.gate = () => null

    await until(() => sent().length > 0)
    const [{ entries }] = sent()
    expect(entries.language.updatedAt).toBeGreaterThanOrEqual(before)
    expect(entries.language.updatedAt).toBeLessThanOrEqual(after)
    expect(account.settings.language).toEqual(newer)
    await until(() => device.read('language') === 'de')
  })

  test('changed again while it waits goes out as it is now', async () => {
    account.gate = unplugged
    change('language', 'es')
    await wait(DEBOUNCE_MS + 100)
    change('language', 'fr')
    account.gate = () => null
    await until(() => account.settings.language?.value === 'fr')
    await wait(DEBOUNCE_MS + 100)
    expect(account.settings.language.value).toBe('fr')
    expect(unsentSettings()).toEqual([])
  })

  test('of an app that was closed too soon is sent at the next start', async () => {
    change('language', 'es')
    coordinator.destroy()
    expect(account.settings).toEqual({})

    await open()
    await until(() => account.settings.language?.value === 'es')
    expect(unsentSettings()).toEqual([])
  })

  test('of one person never reaches the account of another', async () => {
    account.gate = unplugged
    change('trader-notes', { trading: 'mine alone' })
    change('language', 'es')
    await wait(DEBOUNCE_MS + 100)

    account.gate = () => null
    await coordinator.setSession('user-2')
    await wait(DEBOUNCE_MS + 200)
    expect(account.settings).toEqual({})
    expect(sent()).toEqual([])

    // Nor when that person opens the app the next time.
    expect(unsentSettings()).toEqual([])
  })

  test('the account never takes does not hold up the others', async () => {
    account.gate = (path, body) => {
      const entries = (body as { entries?: Entries } | null)?.entries
      return path.includes('sync') && entries && 'pair-picker.recent' in entries
        ? new Response('', { status: 413 })
        : null
    }
    change('pair-picker.recent', ['far', 'too', 'long'])
    change('language', 'es')
    await until(() => account.settings.language?.value === 'es', 4000)
    expect(account.settings).not.toHaveProperty(['pair-picker.recent'])
    const asked = sent().length
    await wait(AGAIN_MS * 8)
    expect(sent().length).toBe(asked)
  })

  test('waits without asking while the session cannot be read', async () => {
    coordinator.destroy()
    let token: string | null = null
    coordinator = new SyncCoordinator(
      'https://server.test',
      async () => token,
      {
        tryAgainMs: AGAIN_MS,
      },
    )
    await coordinator.setSession('user-1')
    change('language', 'es')
    await wait(DEBOUNCE_MS + 100)
    expect(sent()).toEqual([])
    token = 'token'
    await until(() => account.settings.language?.value === 'es')
  })
})

test('what the account has is read again when the start could not', async () => {
  coordinator.destroy()
  account.settings = { language: { value: 'es', updatedAt: Date.now() } }
  account.gate = unplugged
  await open()
  expect(device.read('language')).toBeUndefined()
  account.gate = () => null
  await until(() => device.read('language') === 'es')
})

describe('a plugin', () => {
  const ledger = (enabled: boolean) =>
    device.write('plugin-ledger', {
      gate: {
        pluginId: 'gate',
        source: 'bootstrap',
        version: '1.0.0',
        enabled,
        config: {},
      },
    })

  /** What `api.setPluginState` does with it. */
  const switchTo = async (enabled: boolean) => {
    ledger(enabled)
    await sendPlugin('gate', async () => {
      const response = await fetch('https://server.test/api/plugins/gate', {
        method: 'PUT',
        body: JSON.stringify({ pluginId: 'gate', enabled, config: {} }),
      })
      if (!response.ok) throw new Error(`API error: ${response.status}`)
    }).catch(() => tellUnsent())
  }

  test('switched off without a connection is switched off there later', async () => {
    await switchTo(true)
    expect(account.plugins.gate.enabled).toBe(true)
    account.gate = unplugged
    await switchTo(false)
    expect(unsentPlugins()).toEqual(['gate'])

    account.gate = () => null
    await until(() => !account.plugins.gate.enabled)
    expect(unsentPlugins()).toEqual([])
  })

  test('the same after closing the app', async () => {
    account.plugins = { gate: { enabled: true } }
    account.gate = unplugged
    await switchTo(false)
    coordinator.destroy()

    account.gate = () => null
    await open()
    await until(() => !account.plugins.gate.enabled)
  })
})

test('signed out, nothing is written down as unsent', async () => {
  await coordinator.setSession(null)
  noteUnsent('language')
  change('language', 'es')
  expect(unsentSettings()).toEqual([])
})

describe('trying again', () => {
  /** Runs the clock by hand: only the waits it asked for count. */
  const waits: Array<number> = []
  const realSetTimeout = globalThis.setTimeout
  let next: (() => void) | null = null
  beforeEach(() => {
    waits.length = 0
    next = null
    globalThis.setTimeout = ((run: () => void, ms: number) => {
      waits.push(ms)
      next = run
      return 1
    }) as unknown as typeof setTimeout
  })
  afterEach(() => {
    globalThis.setTimeout = realSetTimeout
  })
  const fire = async () => {
    const run = next
    next = null
    run?.()
    for (let i = 0; i < 5; i++) await Promise.resolve()
  }

  test('waits twice as long each time, up to five minutes', async () => {
    const again = new TryAgain({ random: () => 1 })
    const job = async () => again.later('settings', job, new OutOfReach('off'))
    await job()
    for (let i = 0; i < 9; i++) await fire()
    expect(waits.map((ms) => ms / 1000)).toEqual([
      5, 10, 20, 40, 80, 160, 300, 300, 300, 300,
    ])
    again.stop()
  })

  test('starts from the beginning once everything got through', async () => {
    const again = new TryAgain({ random: () => 1 })
    let works = false
    const job = async () => {
      if (!works) again.later('settings', job, new OutOfReach('off'))
    }
    await job()
    await fire()
    await fire()
    works = true
    await fire()
    expect(again.waiting).toBe(false)
    works = false
    await job()
    expect(waits.at(-1)).toBe(5_000)
    again.stop()
  })

  test('leaves a server alone for as long as it asks', () => {
    const busy = (after?: string) =>
      outOfReach(
        new Response('', {
          status: 429,
          headers: after ? { 'Retry-After': after } : {},
        }),
      )
    expect(busy('90')?.wait).toBe(90_000)
    expect(busy()?.wait).toBe(60_000)
    expect(outOfReach(new Response('', { status: 502 }))?.wait).toBe(0)
    for (const status of [200, 400, 401, 404, 413, 426]) {
      expect(outOfReach(new Response('', { status }))).toBeNull()
    }

    const again = new TryAgain({ random: () => 1 })
    again.later('boards', async () => {}, new OutOfReach('busy', 90_000))
    again.later('settings', async () => {}, new OutOfReach('off'))
    // The short wait of the second does not cut the first one short.
    expect(waits).toEqual([90_000])
    again.stop()
  })
})
