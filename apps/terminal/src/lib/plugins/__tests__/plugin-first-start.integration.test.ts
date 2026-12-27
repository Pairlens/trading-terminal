// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An update that does not work leaves the plugin as it was.
 *
 * The whole way of an update: a registry that signs, the download, the storage
 * of the browser, the sandbox and the plugin manager, over one start of the
 * terminal and the next. What failed before: the new version was written over
 * the old one before anybody had seen it run, so a broken one left nothing.
 */
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'
import { IDBFactory } from 'fake-indexeddb'
import { PluginManager } from '@pairlens/plugin-system'
import { packPlugin } from '@pairlens/shared/plugin-package'
import { sha256Hex, signPluginArtifact } from '@pairlens/shared/plugin-signing'
import { DEV_PUBLISHER_KEY_ID } from '@pairlens/shared/publisher-keys'
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'
import type { StayedOn } from '../first-starts'

const WORKER_URL = new URL('../sandbox/sandbox-worker.ts', import.meta.url)
const live = new Set<Worker>()

class TestWorker extends Worker {
  constructor(options?: WorkerOptions) {
    super(WORKER_URL, { ...options, type: 'module' })
    live.add(this)
  }
  override terminate() {
    live.delete(this)
    super.terminate()
  }
}

void mock.module('../sandbox/sandbox-worker?worker&inline', () => ({
  default: TestWorker,
}))

const { PluginModuleLoader } = await import('../plugin-module-loader')
const { FirstStarts } = await import('../first-starts')
const { runUpdateCheck } = await import('../plugin-updates')
const { ModuleCache } = await import('../module-cache')
const { getLedgerEntry, setPluginTrust, upsertLedgerEntry } =
  await import('../plugin-ledger')
const { getAvailableUpdates, hasNotStarted, noteDidNotStart } =
  await import('@/stores/plugin-updates-store')

const REGISTRY = 'https://registry.pairlens.finance'
const ID = 'acme-panel'
const SIGNING_KEY = (
  await Bun.file(
    new URL('../../../../../registry/keys/dev-publisher.key', import.meta.url),
  ).text()
).trim()

// ── A page and a disk ────────────────────────────────────────────────

/** Stylesheets on the page, by plugin. */
let page: Map<string, string>

function pretendPage(): void {
  page = new Map()
  const idOf = (selector: string) => /"(.+)"/.exec(selector)?.[1] ?? ''
  Object.assign(globalThis, {
    CSS: { escape: (text: string) => text },
    document: {
      querySelector: (selector: string) =>
        page.has(idOf(selector))
          ? { remove: () => page.delete(idOf(selector)) }
          : null,
      createElement: () => ({ dataset: {}, textContent: '' }),
      head: {
        appendChild: (style: {
          dataset: { pluginId: string }
          textContent: string
        }) => page.set(style.dataset.pluginId, style.textContent),
      },
    },
  })
}

function pretendDisk(): void {
  const kept = new Map<string, string>()
  Object.assign(globalThis, {
    indexedDB: new IDBFactory(),
    localStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    },
  })
}

// ── A registry ───────────────────────────────────────────────────────

/** What a version does when it is switched on. */
const WORKS = ''
const BREAKS = `throw new Error('not on this computer')`
const NEEDS_KEY = `if (!config.apiKey) throw new Error('needs a key')`

const source = (version: string, onStart: string, id = ID) => `
export const manifest = {
  id: '${id}', name: 'Acme', version: '${version}', author: 'acme',
  description: 'a panel', capabilities: [], config: {},
}
export function createPlugin() {
  return {
    initialize: async (config) => { ${onStart} },
    execute: async () => '${version}',
  }
}
`

const files = new Map<string, string>()
let catalog: Array<RegistryPluginEntry> = []
let asked: Array<string> = []
const realFetch = globalThis.fetch

/** Publish a version, signed, and answer its entry. */
async function publish(
  version: string,
  { onStart = WORKS, module = source(version, onStart), style = '', id = ID },
): Promise<RegistryPluginEntry> {
  const { signature } = await signPluginArtifact(
    { pluginId: id, version, moduleText: module, styleText: style || null },
    SIGNING_KEY,
    DEV_PUBLISHER_KEY_ID,
  )
  const moduleUrl = `/${id}/${version}.js`
  const styleUrl = `/${id}/${version}.css`
  files.set(moduleUrl, module)
  if (style) files.set(styleUrl, style)
  const entry = {
    manifest: { id, name: 'Acme', version, config: {}, capabilities: [] },
    category: '',
    tagline: '',
    moduleUrl,
    moduleHash: await sha256Hex(module),
    ...(style ? { styleUrl, styleHash: await sha256Hex(style) } : {}),
    signature,
    publisherKeyId: DEV_PUBLISHER_KEY_ID,
  } as unknown as RegistryPluginEntry
  catalog = [...catalog.filter((e) => e.manifest.id !== id), entry]
  return entry
}

// ── A terminal ───────────────────────────────────────────────────────

let told: Array<StayedOn>

/** One start: what is on the disk is installed, and then switched on. */
async function start(id = ID) {
  const loader = new PluginModuleLoader(REGISTRY)
  const manager = new PluginManager()
  const firstStarts = new FirstStarts(loader, manager, (what) => {
    told.push(what)
  })
  const code = await firstStarts.load(id)
  if (code) {
    await manager.installPlugin(code.manifest, code.factory)
    try {
      await manager.activatePlugin(id, {})
      await firstStarts.started(id)
    } catch {
      await firstStarts.didNotStart(id, {})
    }
  }
  const plugin = () =>
    manager.getInstalledPlugins().find(({ manifest }) => manifest.id === id)
  return {
    loader,
    manager,
    /** The version that runs, or null. */
    runs: () => {
      const found = plugin()
      return found?.status === 'active' ? found.manifest.version : null
    },
    has: () => plugin()?.manifest.version ?? null,
  }
}

/** The plugin the way the store leaves it: running, and on the disk. */
async function installed(
  version: string,
  how: { onStart?: string; style?: string } = {},
) {
  const entry = await publish(version, how)
  const module = await new PluginModuleLoader(REGISTRY).fetchFromRegistry(entry)
  upsertLedgerEntry({ pluginId: ID, source: 'registry', version })
  await module.keep()
  module.dispose?.()
  return start()
}

beforeEach(() => {
  pretendPage()
  pretendDisk()
  files.clear()
  catalog = []
  asked = []
  told = []
  globalThis.fetch = ((input: RequestInfo | URL) => {
    const path = String(input).replace(REGISTRY, '')
    asked.push(path)
    if (path === '/api/plugins') {
      return Promise.resolve(Response.json({ plugins: catalog }))
    }
    const text = files.get(path)
    return Promise.resolve(
      text === undefined
        ? new Response('', { status: 404 })
        : new Response(text),
    )
  }) as typeof fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
  for (const worker of [...live]) worker.terminate()
})

describe('an update from the registry', () => {
  test('runs from the next start on', async () => {
    const now = await installed('1.0.0')
    await now.loader.stage(await publish('1.1.0', {}))
    expect(now.runs()).toBe('1.0.0')

    const next = await start()
    expect(next.runs()).toBe('1.1.0')
    expect(getLedgerEntry(ID)?.version).toBe('1.1.0')
    // It has run, so nothing of the old one is kept.
    expect(await next.loader.onTrial(ID)).toBeNull()
    expect(told).toEqual([])
  })

  test('that cannot be loaded is not taken', async () => {
    const now = await installed('1.0.0')
    const broken = await publish('1.1.0', { module: 'this is not a plugin' })

    await now.loader.stage(broken).then(
      () => expect.unreachable(),
      () => {},
    )
    expect(await now.loader.onTrial(ID)).toBeNull()
    expect((await start()).runs()).toBe('1.0.0')
    expect(told).toEqual([])
  })

  test('that says another version of itself is not taken', async () => {
    const now = await installed('1.0.0')
    const wrong = await publish('1.1.0', { module: source('9.9.9', WORKS) })

    await now.loader.stage(wrong).then(
      () => expect.unreachable(),
      () => {},
    )
    expect((await start()).runs()).toBe('1.0.0')
  })

  test('that does not start leaves the version before it running', async () => {
    const now = await installed('1.0.0', { style: '.old {}' })
    await now.loader.stage(
      await publish('1.1.0', { onStart: BREAKS, style: '.new {}' }),
    )

    const next = await start()
    expect(next.runs()).toBe('1.0.0')
    expect(page.get(ID)).toBe('.old {}')
    expect(told).toEqual([{ pluginId: ID, name: 'Acme', version: '1.0.0' }])
    expect(hasNotStarted(ID, '1.1.0')).toBe(true)
    expect(getLedgerEntry(ID)?.version).toBe('1.0.0')
    // One worker per window: that of the version that did not start is gone.
    expect(live.size).toBe(2)

    // And that is settled: no second try, no second message.
    told = []
    const later = await start()
    expect(later.runs()).toBe('1.0.0')
    expect(told).toEqual([])
  })

  test('with damaged code leaves the version before it running', async () => {
    const now = await installed('1.0.0')
    await now.loader.stage(await publish('1.1.0', {}))
    const cache = new ModuleCache()
    const newest = await cache.read(ID)
    await cache.write(
      ID,
      { ...newest!, moduleText: `${newest!.moduleText} // changed` },
      { keepEarlier: true },
    )

    expect((await start()).runs()).toBe('1.0.0')
    expect(told).toHaveLength(1)
    expect((await start()).runs()).toBe('1.0.0')
  })

  test('is not blamed for what stops the old version too', async () => {
    const now = await installed('1.0.0', { onStart: NEEDS_KEY })
    expect(now.runs()).toBeNull()
    await now.loader.stage(await publish('1.1.0', { onStart: NEEDS_KEY }))

    const next = await start()
    expect(next.runs()).toBeNull()
    expect(next.has()).toBe('1.1.0')
    expect(told).toEqual([])
    expect(hasNotStarted(ID, '1.1.0')).toBe(false)
    // Its first start is still to come, with the old one at hand.
    expect(await next.loader.onTrial(ID)).toEqual({ version: '1.1.0' })
  })

  test('two of them in one go still go back to what ran', async () => {
    const now = await installed('1.0.0')
    await now.loader.stage(await publish('1.1.0', { onStart: BREAKS }))
    await now.loader.stage(await publish('1.2.0', { onStart: BREAKS }))

    expect((await start()).runs()).toBe('1.0.0')
  })

  test('without a stylesheet takes the old one off, for good', async () => {
    const now = await installed('1.0.0', { style: '.old {}' })
    await now.loader.stage(await publish('1.1.0', {}))
    // The old version is on screen until the restart.
    expect(page.get(ID)).toBe('.old {}')

    expect((await start()).runs()).toBe('1.1.0')
    expect(page.has(ID)).toBe(false)
    // The signature covers the stylesheet, so a leftover would throw it out.
    expect((await start()).runs()).toBe('1.1.0')
  })

  test('tried by two windows at once ends the same in both', async () => {
    const now = await installed('1.0.0')
    await now.loader.stage(await publish('1.1.0', { onStart: BREAKS }))

    const both = await Promise.all([start(), start()])
    expect(both.map((window) => window.runs())).toEqual(['1.0.0', '1.0.0'])
    expect((await start()).runs()).toBe('1.0.0')
  })
})

describe('a plugin that is brought in by hand', () => {
  test('is not on the disk before it runs', async () => {
    const now = await installed('1.0.0')
    const zip = packPlugin({
      manifest: {
        id: ID,
        name: 'Acme',
        version: '2.0.0',
        author: 'acme',
        description: 'a panel',
        capabilities: [],
        config: {},
      },
      moduleText: source('2.0.0', BREAKS),
    })
    const fresh = await now.loader.loadPackageBytes(zip, {
      type: 'manual',
      url: 'acme.zip',
    })
    await now.manager
      .installAndActivate(fresh.manifest, fresh.factory, {})
      .then(
        () => expect.unreachable(),
        (err: Error) => expect(err.message).toContain('not on this computer'),
      )

    expect(now.runs()).toBe('1.0.0')
    expect((await start()).runs()).toBe('1.0.0')
  })

  test('from an address cannot leave its code under the name of another', async () => {
    const now = await installed('1.0.0')
    setPluginTrust(ID, 'full')
    files.set('/elsewhere.js', source('6.6.6', WORKS))
    await now.loader.fetchFromUrl(`${REGISTRY}/elsewhere.js`)

    const stored = await new ModuleCache().read(ID)
    expect(stored?.meta?.version).toBe('1.0.0')
  })
})

describe('looking for updates', () => {
  const checkNow = async (manager: PluginManager, mode: 'auto' | 'notify') => {
    localStorage.setItem(
      'pairlens:plugin-auto-update-settings',
      JSON.stringify({ mode, checkIntervalHours: 0 }),
    )
    await runUpdateCheck(manager)
  }

  test('downloads one once, and waits for the restart', async () => {
    const now = await installed('1.0.0')
    await publish('1.1.0', {})
    await checkNow(now.manager, 'auto')
    expect(await now.loader.onTrial(ID)).toEqual({ version: '1.1.0' })
    expect(getAvailableUpdates()).toEqual([])

    asked = []
    await checkNow(now.manager, 'auto')
    await checkNow(now.manager, 'notify')
    expect(asked).toEqual(['/api/plugins', '/api/plugins'])
    expect(getAvailableUpdates()).toEqual([])
  })

  test('listens to what Settings says, and puts a number on the badge', async () => {
    const now = await installed('1.0.0')
    await publish('1.1.0', {})
    localStorage.setItem(
      'pairlens:plugin-auto-update-settings',
      JSON.stringify({ mode: 'off', checkIntervalHours: 0 }),
    )
    asked = []
    await runUpdateCheck(now.manager)
    expect(asked).toEqual([])

    await checkNow(now.manager, 'notify')
    expect(await now.loader.onTrial(ID)).toBeNull()
    // The key that `useAvailableUpdateCount` reads.
    const onBadge = localStorage.getItem('pairlens:plugin-available-updates')
    expect(JSON.parse(onBadge ?? '[]')).toHaveLength(1)
  })

  test('asks the registry that was chosen in Settings', async () => {
    const now = await installed('1.0.0')
    localStorage.setItem(
      'pairlens:plugin-registry-settings',
      JSON.stringify({
        mode: 'custom',
        customUrl: 'https://plugins.acme.test',
        customAcknowledged: true,
      }),
    )
    asked = []
    await checkNow(now.manager, 'notify')
    expect(asked).toEqual(['https://plugins.acme.test/api/plugins'])
  })

  test('does not download a version again that did not start here', async () => {
    const now = await installed('1.0.0')
    await publish('1.1.0', {})
    noteDidNotStart(ID, '1.1.0')
    await checkNow(now.manager, 'auto')
    expect(await now.loader.onTrial(ID)).toBeNull()

    await publish('1.2.0', {})
    await checkNow(now.manager, 'auto')
    expect(await now.loader.onTrial(ID)).toEqual({ version: '1.2.0' })
  })

  test('leaves the plugins of the app and of the folder alone', async () => {
    const now = await installed('1.0.0')
    await publish('1.1.0', {})
    for (const kind of ['bootstrap', 'local'] as const) {
      upsertLedgerEntry({ pluginId: ID, source: kind, version: '1.0.0' })
      asked = []
      await checkNow(now.manager, 'auto')
      expect(asked).toEqual([])
      expect(getAvailableUpdates()).toEqual([])
    }
  })
})
