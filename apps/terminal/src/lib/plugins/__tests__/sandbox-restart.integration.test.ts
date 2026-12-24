// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A sandboxed plugin has to survive being switched off and on.
 *
 * Deactivating destroys the instance, which terminates its worker. The
 * manager then calls `initialize` on that same instance to activate it again:
 * saving a plugin's settings does exactly this. Before the restart existed,
 * that call failed with "Plugin sandbox has been terminated", so a community
 * plugin with an API key could never store it.
 *
 * Runs the real host code and the real worker through the real manager. Only
 * Vite's `?worker&inline` import is replaced, with the same worker file.
 */
import { afterEach, describe, expect, mock, test } from 'bun:test'
import { PluginManager } from '@pairlens/plugin-system'

const WORKER_URL = new URL('../sandbox/sandbox-worker.ts', import.meta.url)
const live = new Set<Worker>()
const disposals: Array<() => void> = []
let started = 0

class TestWorker extends Worker {
  constructor(options?: WorkerOptions) {
    super(WORKER_URL, { ...options, type: 'module' })
    started += 1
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

const { getRemoteUi, loadPluginInSandbox } =
  await import('../sandbox/sandboxed-plugin')

const FIXTURE = new URL('./fixtures/remote-ui-plugin.ts', import.meta.url)

const plugin = (id = `'restart-probe'`) => `
export const manifest = {
  id: ${id}, name: 'Probe', version: '1.0.0', author: 'test',
  description: 'probe', capabilities: [],
  config: { apiKey: { type: 'secret', label: 'Key', required: true } },
  network: { hosts: ['127.0.0.1'] },
}
export function createPlugin() {
  let key = null
  return {
    initialize: async (config) => { key = config.apiKey ?? null },
    execute: async () => key,
  }
}
`

const ask = { capability: 'x', params: {}, context: {} } as never

async function install(source = plugin()) {
  const mod = await loadPluginInSandbox(source)
  disposals.push(mod.dispose)
  const manager = new PluginManager()
  await manager.installPlugin(mod.manifest, mod.factory)
  const id = mod.manifest.id
  const instance = () => {
    const found = manager
      .getInstalledPlugins()
      .find((p) => p.manifest.id === id)
    if (!found) throw new Error('not installed')
    return found
  }
  return { manager, id, instance }
}

// Through the sandbox, not only the worker: a mounted pane keeps a heartbeat,
// and terminating the worker alone leaves it pinging a dead one, which throws
// seconds later inside whichever test file is running by then.
afterEach(() => {
  for (const dispose of disposals.splice(0)) dispose()
  for (const worker of [...live]) worker.terminate()
  started = 0
})

describe('restarting a sandboxed plugin', () => {
  test('saving settings reaches the plugin in a new worker', async () => {
    const { manager, id, instance } = await install()
    await manager.activatePlugin(id, {})
    expect(await instance().execute(ask)).toBeNull()

    await manager.deactivatePlugin(id)
    expect(live.size).toBe(0)

    await manager.activatePlugin(id, { apiKey: 'saved' })
    expect(await instance().execute(ask)).toBe('saved')
    expect(started).toBe(2)
    expect(live.size).toBe(1)
  })

  test('a pane mounts again in the new worker', async () => {
    const built = await Bun.build({
      entrypoints: [FIXTURE.pathname],
      format: 'esm',
      target: 'browser',
    })
    const { manager, id, instance } = await install(
      await built.outputs[0].text(),
    )
    const mounts = () =>
      new Promise<string>((resolve) => {
        const ui = getRemoteUi(instance())
        if (!ui) throw new Error('no remote UI')
        ui.mount(
          'counter',
          {
            pair: { key: 'BTC-USDT', base: 'BTC', quote: 'USDT', venue: 'okx' },
            theme: 'dark',
            locale: 'en',
            config: {},
          },
          {
            onMessage: () => resolve('rendered'),
            onFault: (fault) => resolve(fault.message),
          },
        )
      })

    await manager.activatePlugin(id, {})
    expect(await mounts()).toBe('rendered')
    await manager.deactivatePlugin(id)
    expect(await mounts()).toBe('Plugin sandbox has been terminated')
    await manager.activatePlugin(id, {})
    expect(await mounts()).toBe('rendered')
  })

  test('activating a running plugin again keeps its worker', async () => {
    const { manager, id, instance } = await install()
    await manager.activatePlugin(id, {})
    await manager.activatePlugin(id, { apiKey: 'second' })
    expect(await instance().execute(ask)).toBe('second')
    expect(started).toBe(1)
  })

  test('two activations at once share one new worker', async () => {
    const { manager, id } = await install()
    await manager.activatePlugin(id, {})
    await manager.deactivatePlugin(id)
    await Promise.all([
      manager.activatePlugin(id, {}),
      manager.activatePlugin(id, {}),
    ])
    expect(started).toBe(2)
    expect(live.size).toBe(1)
  })

  test('deactivating during a restart leaves no worker behind', async () => {
    const { manager, id } = await install()
    await manager.activatePlugin(id, {})
    await manager.deactivatePlugin(id)
    const activating = manager.activatePlugin(id, {}).catch(() => {})
    await manager.deactivatePlugin(id)
    await activating
    expect(live.size).toBe(0)
  })

  test('refuses a module that comes back with another manifest', async () => {
    // Each worker evaluates the module afresh, so a clock is enough to make
    // the second load declare something the user never saw.
    const { manager, id } = await install(
      plugin(
        '`restart-probe-${Math.floor(performance.timeOrigin + performance.now())}`',
      ),
    )
    await manager.activatePlugin(id, {})
    await manager.deactivatePlugin(id)
    await Bun.sleep(5)
    const error = await manager.activatePlugin(id, {}).then(
      () => null,
      (err: unknown) => String(err),
    )
    expect(error).toContain('changed its manifest')
    expect(live.size).toBe(0)
  })
})
