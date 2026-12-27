// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, it, mock } from 'bun:test'
import { PluginManager } from '../manager.ts'
import type {
  CallScope,
  CapabilityId,
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '../types.ts'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const OKX: CallScope = { market: 'okx' }

function makeManifest(
  id: string,
  capId: CapabilityId = 'market-data:discovery',
  markets: Array<string> = ['*'],
  priority = 10,
  capabilityOverrides: Partial<PluginManifest['capabilities'][number]> = {},
): PluginManifest {
  return {
    id,
    name: id,
    version: '1.0.0',
    author: 'test',
    description: 'test plugin',
    capabilities: [
      {
        id: capId,
        singleton: true,
        markets,
        priority,
        streaming: false,
        ...capabilityOverrides,
      },
    ],
    config: {},
  }
}

function makeInstance(
  manifest: PluginManifest,
  overrides: Partial<PluginInstance> = {},
): PluginInstance {
  return {
    manifest,
    status: 'installed',
    config: {},
    execute: async (_params: PluginExecuteParams) => ({ source: manifest.id }),
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('PluginManager', () => {
  let manager: PluginManager

  beforeEach(() => {
    manager = new PluginManager()
  })

  // -------------------------------------------------------------------------
  // What a call is about
  // -------------------------------------------------------------------------

  describe('what a call is about', () => {
    it('fills in what the call did not say', () => {
      expect(manager.contextFor({ market: 'okx', pair: 'BTC-USDT' })).toEqual({
        market: 'okx',
        pair: 'BTC-USDT',
        timeframe: '1h',
        mode: 'paper',
        country: '',
        assetClass: undefined,
      })
      expect(manager.contextFor({ market: null }).market).toBe('')
    })

    // An empty country is read as "nothing is restricted here", so it has to
    // be the one of this moment and not of when the manager was made.
    it('asks for the country with every call', () => {
      let country = ''
      const asking = new PluginManager({ country: () => country })
      expect(asking.contextFor(OKX).country).toBe('')
      country = 'US'
      expect(asking.contextFor(OKX).country).toBe('US')
    })

    // An on-chain chart asked for 'dex', the class stayed, and from then on
    // reading an exchange account or cancelling an order there had no plugin.
    it('is forgotten when the call is over', async () => {
      const seen: Array<unknown> = []
      const add = async (id: string, assetClass: string, markets: string) => {
        await manager.installPlugin(
          {
            ...makeManifest(id, 'trading:orders', [markets]),
            metadata: { assetClass },
          },
          (m) =>
            makeInstance(m, {
              execute: async ({ context: { pair, assetClass: cls } }) => {
                seen.push([pair, cls])
                return m.id
              },
              subscribe: (_, tell) => {
                tell(m.id)
                return () => {}
              },
            }),
        )
        await manager.activatePlugin(id, {})
      }
      await add('exchange', 'crypto-spot', 'okx')
      await add('chain', 'dex', 'jupiter')
      const listen = (scope: CallScope) => {
        const heard = mock()
        manager.subscribe('trading:orders', {}, heard, scope)()
        return heard.mock.calls
      }

      const token = { market: 'jupiter', pair: 'BONK-USDC', assetClass: 'dex' }
      expect(await manager.execute('trading:orders', {}, token)).toBe('chain')
      expect(listen(token)).toEqual([['chain']])

      expect(await manager.execute('trading:orders', {}, OKX)).toBe('exchange')
      expect(listen(OKX)).toEqual([['exchange']])
      expect(seen).toEqual([
        ['BONK-USDC', 'dex'],
        ['', undefined],
      ])
    })

    it('goes to whoever serves its market', async () => {
      for (const market of ['okx', 'binance']) {
        await manager.installPlugin(
          makeManifest(market, 'market-data:discovery', [market]),
          (m) => makeInstance(m),
        )
        await manager.activatePlugin(market, {})
      }
      const ask = (market: string | null) =>
        manager.execute('market-data:discovery', {}, { market })

      expect(await ask('okx')).toEqual({ source: 'okx' })
      expect(await ask('binance')).toEqual({ source: 'binance' })
      // About none of them: nobody who names a market answers.
      await expect(ask(null)).rejects.toThrow('No active plugin')
      expect(manager.getPluginsForCapability('market-data:discovery')).toEqual(
        [],
      )
    })
  })

  // -------------------------------------------------------------------------
  // Plugin lifecycle
  // -------------------------------------------------------------------------

  describe('installPlugin', () => {
    it('installs a plugin with status "installed"', async () => {
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) => makeInstance(m))

      const plugins = manager.getInstalledPlugins()
      expect(plugins).toHaveLength(1)
      expect(plugins[0].manifest.id).toBe('plugin-a')
      expect(plugins[0].status).toBe('installed')
    })

    it('forces status to "installed" even if factory returns active', async () => {
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) =>
        makeInstance(m, { status: 'active' }),
      )

      const plugin = manager.getInstalledPlugins()[0]
      expect(plugin.status).toBe('installed')
    })

    it('throws when installing a plugin with an already-registered id', async () => {
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) => makeInstance(m))

      await expect(
        manager.installPlugin(manifest, (m) => makeInstance(m)),
      ).rejects.toThrow("Plugin 'plugin-a' is already installed")
    })
  })

  describe('activatePlugin', () => {
    it('activates an installed plugin with the provided config', async () => {
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) => makeInstance(m))
      await manager.activatePlugin('plugin-a', { apiKey: 'secret' })

      const active = manager.getActivePlugins()
      expect(active).toHaveLength(1)
      expect(active[0].status).toBe('active')
      expect(active[0].config).toEqual({ apiKey: 'secret' })
    })

    it('calls initialize with config when provided', async () => {
      const initSpy = mock(
        async (_config: Record<string, unknown>) => undefined,
      )
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) =>
        makeInstance(m, { initialize: initSpy }),
      )
      await manager.activatePlugin('plugin-a', { apiKey: 'secret' })

      expect(initSpy).toHaveBeenCalledTimes(1)
      expect(initSpy).toHaveBeenCalledWith({ apiKey: 'secret' })
    })

    it('throws when activating a non-existent plugin', async () => {
      await expect(manager.activatePlugin('ghost', {})).rejects.toThrow(
        "Plugin 'ghost' is not installed",
      )
    })
  })

  describe('switching a plugin off and on', () => {
    /** A plugin like our connectors: once destroyed, it answers nothing. */
    const makeOneLife = () => {
      const built: Array<{ config: unknown }> = []
      const factory = (m: PluginManifest) => {
        const self = { config: undefined as unknown, destroyed: false }
        built.push(self)
        return makeInstance(m, {
          initialize: (config) => {
            self.config = config
            return Promise.resolve()
          },
          destroy: () => {
            self.destroyed = true
            return Promise.resolve()
          },
          execute: () =>
            self.destroyed
              ? Promise.reject(new Error('destroyed'))
              : Promise.resolve('answered'),
        })
      }
      return { built, factory }
    }

    it('answers again after off and on, with the new config', async () => {
      const { built, factory } = makeOneLife()
      await manager.installPlugin(makeManifest('plugin-a'), factory)
      await manager.activatePlugin('plugin-a', { key: 'old' })
      await manager.deactivatePlugin('plugin-a')
      await manager.activatePlugin('plugin-a', { key: 'new' })

      expect(await manager.execute('market-data:discovery', {}, OKX)).toBe(
        'answered',
      )
      expect(built.map((plugin) => plugin.config)).toEqual([
        { key: 'old' },
        { key: 'new' },
      ])
    })

    it('keeps one instance while the plugin stays on', async () => {
      const { built, factory } = makeOneLife()
      await manager.installPlugin(makeManifest('plugin-a'), factory)
      await manager.activatePlugin('plugin-a', { key: 'one' })
      await manager.activatePlugin('plugin-a', { key: 'two' })

      expect(built).toHaveLength(1)
    })

    describe('for another version of it', () => {
      const version = (number: string) => ({
        ...makeManifest('plugin-a'),
        version: number,
      })
      const now = () => {
        const [plugin] = manager.getInstalledPlugins()
        return plugin && [plugin.manifest.version, plugin.status, plugin.config]
      }
      const broken = (m: PluginManifest) =>
        makeInstance(m, {
          initialize: () => Promise.reject(new Error('does not start')),
        })

      it('runs the new one', async () => {
        const { built, factory } = makeOneLife()
        await manager.installAndActivate(version('1.0.0'), factory, { key: 1 })
        await manager.installAndActivate(version('2.0.0'), factory, { key: 2 })

        expect(now()).toEqual(['2.0.0', 'active', { key: 2 }])
        expect(built).toHaveLength(2)
      })

      it('runs the old one again when the new one does not start', async () => {
        const { factory } = makeOneLife()
        await manager.installAndActivate(version('1.0.0'), factory, { key: 1 })
        await expect(
          manager.installAndActivate(version('2.0.0'), broken, { key: 2 }),
        ).rejects.toThrow('does not start')

        expect(now()).toEqual(['1.0.0', 'active', { key: 1 }])
        expect(await manager.execute('market-data:discovery', {}, OKX)).toBe(
          'answered',
        )
      })

      it('leaves one that was off as it was: off', async () => {
        const { factory } = makeOneLife()
        await manager.installPlugin(version('1.0.0'), factory)
        await expect(
          manager.installAndActivate(version('2.0.0'), broken, {}),
        ).rejects.toThrow('does not start')

        expect(now()).toEqual(['1.0.0', 'installed', {}])
      })

      it('leaves nothing of one that is new here and does not start', async () => {
        await expect(
          manager.installAndActivate(version('1.0.0'), broken, {}),
        ).rejects.toThrow('does not start')

        expect(manager.getInstalledPlugins()).toEqual([])
      })
    })
  })

  describe('deactivatePlugin', () => {
    it('sets status to "disabled"', async () => {
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) => makeInstance(m))
      await manager.activatePlugin('plugin-a', {})
      await manager.deactivatePlugin('plugin-a')

      const plugins = manager.getInstalledPlugins()
      expect(plugins[0].status).toBe('disabled')
    })

    it('calls destroy when present', async () => {
      const destroySpy = mock(async () => undefined)
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) =>
        makeInstance(m, { destroy: destroySpy }),
      )
      await manager.activatePlugin('plugin-a', {})
      await manager.deactivatePlugin('plugin-a')

      expect(destroySpy).toHaveBeenCalledTimes(1)
    })

    it('throws when deactivating a non-existent plugin', async () => {
      await expect(manager.deactivatePlugin('ghost')).rejects.toThrow(
        "Plugin 'ghost' is not installed",
      )
    })
  })

  describe('uninstallPlugin', () => {
    it('removes the plugin from the registry', async () => {
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) => makeInstance(m))
      await manager.uninstallPlugin('plugin-a')

      expect(manager.getInstalledPlugins()).toHaveLength(0)
    })

    it('calls destroy when plugin is active', async () => {
      const destroySpy = mock(async () => undefined)
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) =>
        makeInstance(m, { destroy: destroySpy }),
      )
      await manager.activatePlugin('plugin-a', {})
      await manager.uninstallPlugin('plugin-a')

      expect(destroySpy).toHaveBeenCalledTimes(1)
    })

    it('does not call destroy when plugin is not active', async () => {
      const destroySpy = mock(async () => undefined)
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) =>
        makeInstance(m, { destroy: destroySpy }),
      )
      // Never activated — status is 'installed'
      await manager.uninstallPlugin('plugin-a')

      expect(destroySpy).not.toHaveBeenCalled()
    })

    it('throws when uninstalling a non-existent plugin', async () => {
      await expect(manager.uninstallPlugin('ghost')).rejects.toThrow(
        "Plugin 'ghost' is not installed",
      )
    })
  })

  // -------------------------------------------------------------------------
  // execute with fallback chain
  // -------------------------------------------------------------------------

  describe('execute', () => {
    it('executes the highest-priority active plugin', async () => {
      const manifest = makeManifest(
        'plugin-a',
        'market-data:discovery',
        ['*'],
        10,
      )
      await manager.installPlugin(manifest, (m) => makeInstance(m))
      await manager.activatePlugin('plugin-a', {})

      const result = await manager.execute('market-data:discovery', {}, OKX)
      expect(result).toEqual({ source: 'plugin-a' })
    })

    it('throws when no active plugin exists for the capability', async () => {
      await expect(
        manager.execute('market-data:discovery', {}, OKX),
      ).rejects.toThrow(
        "No active plugin found for capability 'market-data:discovery'",
      )
    })

    it('falls back to secondary plugin when primary throws', async () => {
      const manifestA = makeManifest(
        'plugin-a',
        'market-data:discovery',
        ['*'],
        5,
      )
      const manifestB = makeManifest(
        'plugin-b',
        'market-data:discovery',
        ['*'],
        20,
      )

      await manager.installPlugin(manifestA, (m) =>
        makeInstance(m, {
          execute: async () => {
            throw new Error('primary failure')
          },
        }),
      )
      await manager.installPlugin(manifestB, (m) => makeInstance(m))

      await manager.activatePlugin('plugin-a', {})
      await manager.activatePlugin('plugin-b', {})

      const result = await manager.execute('market-data:discovery', {}, OKX)
      expect(result).toEqual({ source: 'plugin-b' })
    })

    it('exhausts all candidates and throws when all fail', async () => {
      const makeFailingInstance = (m: PluginManifest): PluginInstance =>
        makeInstance(m, {
          execute: async () => {
            throw new Error('always fails')
          },
        })

      const mA = makeManifest('plugin-a', 'market-data:discovery', ['*'], 5)
      const mB = makeManifest('plugin-b', 'market-data:discovery', ['*'], 20)

      await manager.installPlugin(mA, makeFailingInstance)
      await manager.installPlugin(mB, makeFailingInstance)
      await manager.activatePlugin('plugin-a', {})
      await manager.activatePlugin('plugin-b', {})

      await expect(
        manager.execute('market-data:discovery', {}, OKX),
      ).rejects.toThrow('All candidates for capability')
    })

    it('rethrows a provider throttle unwrapped, from any candidate', async () => {
      // The failure a caller can act on. A rate limit means "ask again in a
      // moment", and wrapping it in a plain Error erased the type, so every
      // consumer that checks for a throttle before publishing a permanent
      // verdict ("no pools on this chain") stopped seeing one — and rendered
      // the throttle as a fact about the chain instead.
      const throttled = new Error('GeckoTerminal is rate limiting requests.')
      ;(
        throttled as unknown as { __providerThrottled: boolean }
      ).__providerThrottled = true

      const mA = makeManifest('plugin-a', 'market-data:discovery', ['*'], 5)
      const mB = makeManifest('plugin-b', 'market-data:discovery', ['*'], 20)

      await manager.installPlugin(mA, (m) =>
        makeInstance(m, {
          execute: async () => {
            throw throttled
          },
        }),
      )
      await manager.installPlugin(mB, (m) =>
        makeInstance(m, {
          execute: async () => {
            throw new Error('does not publish this action')
          },
        }),
      )
      await manager.activatePlugin('plugin-a', {})
      await manager.activatePlugin('plugin-b', {})

      const err = await manager.execute('market-data:discovery', {}, OKX).then(
        () => null,
        (e: unknown) => e,
      )
      expect(err).toBe(throttled)
    })

    it('reports the PRIMARY failure, not the last fallback walked', async () => {
      // The last candidate is the lowest-priority provider, which is the one
      // most likely to have refused on a technicality while the real reason
      // sits in the first error.
      const mA = makeManifest('plugin-a', 'market-data:discovery', ['*'], 5)
      const mB = makeManifest('plugin-b', 'market-data:discovery', ['*'], 20)

      await manager.installPlugin(mA, (m) =>
        makeInstance(m, {
          execute: async () => {
            throw new Error('the reason worth reading')
          },
        }),
      )
      await manager.installPlugin(mB, (m) =>
        makeInstance(m, {
          execute: async () => {
            throw new Error('does not publish this action')
          },
        }),
      )
      await manager.activatePlugin('plugin-a', {})
      await manager.activatePlugin('plugin-b', {})

      await expect(
        manager.execute('market-data:discovery', {}, OKX),
      ).rejects.toThrow('the reason worth reading')
    })

    it("does NOT fail over for 'trading:orders' and rethrows the original error", async () => {
      const fallbackExecute = mock(async () => ({ source: 'plugin-b' }))
      const mA = makeManifest('plugin-a', 'trading:orders', ['*'], 5)
      const mB = makeManifest('plugin-b', 'trading:orders', ['*'], 20)

      await manager.installPlugin(mA, (m) =>
        makeInstance(m, {
          execute: async () => {
            throw new Error('order placement timed out')
          },
        }),
      )
      await manager.installPlugin(mB, (m) =>
        makeInstance(m, { execute: fallbackExecute }),
      )
      await manager.activatePlugin('plugin-a', {})
      await manager.activatePlugin('plugin-b', {})

      await expect(manager.execute('trading:orders', {}, OKX)).rejects.toThrow(
        'order placement timed out',
      )
      expect(fallbackExecute).not.toHaveBeenCalled()
    })

    it("executes the primary plugin normally for 'trading:orders' when it succeeds", async () => {
      const mA = makeManifest('plugin-a', 'trading:orders', ['*'], 5)
      await manager.installPlugin(mA, (m) => makeInstance(m))
      await manager.activatePlugin('plugin-a', {})

      const result = await manager.execute('trading:orders', {}, OKX)
      expect(result).toEqual({ source: 'plugin-a' })
    })

    it('does NOT fail over for a capability declared with sideEffect: true', async () => {
      const fallbackExecute = mock(async () => ({ source: 'plugin-b' }))
      const mA = makeManifest('plugin-a', 'notification:channel', ['*'], 5, {
        sideEffect: true,
      })
      const mB = makeManifest('plugin-b', 'notification:channel', ['*'], 20)

      await manager.installPlugin(mA, (m) =>
        makeInstance(m, {
          execute: async () => {
            throw new Error('notification send failed')
          },
        }),
      )
      await manager.installPlugin(mB, (m) =>
        makeInstance(m, { execute: fallbackExecute }),
      )
      await manager.activatePlugin('plugin-a', {})
      await manager.activatePlugin('plugin-b', {})

      await expect(
        manager.execute('notification:channel', {}, OKX),
      ).rejects.toThrow('notification send failed')
      expect(fallbackExecute).not.toHaveBeenCalled()
    })

    it('still fails over for a read capability not marked sideEffect', async () => {
      const mA = makeManifest('plugin-a', 'market-data:history', ['*'], 5)
      const mB = makeManifest('plugin-b', 'market-data:history', ['*'], 20)

      await manager.installPlugin(mA, (m) =>
        makeInstance(m, {
          execute: async () => {
            throw new Error('primary failure')
          },
        }),
      )
      await manager.installPlugin(mB, (m) => makeInstance(m))
      await manager.activatePlugin('plugin-a', {})
      await manager.activatePlugin('plugin-b', {})

      const result = await manager.execute('market-data:history', {}, OKX)
      expect(result).toEqual({ source: 'plugin-b' })
    })
  })

  // -------------------------------------------------------------------------
  // subscribe
  // -------------------------------------------------------------------------

  describe('subscribe', () => {
    it('calls subscribe on the resolved plugin and returns an unsubscribe fn', async () => {
      const unsubSpy = mock(() => undefined)
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) =>
        makeInstance(m, {
          subscribe: (_params, cb) => {
            cb({ tick: 1 })
            return unsubSpy
          },
        }),
      )
      await manager.activatePlugin('plugin-a', {})

      const received: Array<unknown> = []
      const unsub = manager.subscribe(
        'market-data:discovery',
        {},
        (data) => {
          received.push(data)
        },
        OKX,
      )

      expect(received).toEqual([{ tick: 1 }])

      unsub()
      expect(unsubSpy).toHaveBeenCalledTimes(1)
    })

    it('falls back to a plugin with subscribe support when primary lacks it', async () => {
      const mA = makeManifest('plugin-a', 'market-data:discovery', ['*'], 5)
      const mB = makeManifest('plugin-b', 'market-data:discovery', ['*'], 20)

      // plugin-a has no subscribe
      await manager.installPlugin(mA, (m) =>
        makeInstance(m, { subscribe: undefined }),
      )
      await manager.installPlugin(mB, (m) =>
        makeInstance(m, {
          subscribe: (_params, cb) => {
            cb({ source: 'plugin-b' })
            return () => undefined
          },
        }),
      )
      await manager.activatePlugin('plugin-a', {})
      await manager.activatePlugin('plugin-b', {})

      const received: Array<unknown> = []
      manager.subscribe(
        'market-data:discovery',
        {},
        (data) => received.push(data),
        OKX,
      )

      expect(received).toEqual([{ source: 'plugin-b' }])
    })

    it('throws when no active plugin supports streaming', async () => {
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) =>
        makeInstance(m, { subscribe: undefined }),
      )
      await manager.activatePlugin('plugin-a', {})

      expect(() =>
        manager.subscribe('market-data:discovery', {}, () => undefined, OKX),
      ).toThrow('No active plugin with streaming support')
    })

    it('throws when no active plugin is found for the capability', () => {
      expect(() =>
        manager.subscribe('market-data:discovery', {}, () => undefined, OKX),
      ).toThrow("No active plugin found for capability 'market-data:discovery'")
    })
  })

  // -------------------------------------------------------------------------
  // getPluginForCapability
  // -------------------------------------------------------------------------

  describe('getPluginForCapability', () => {
    it('returns the primary plugin for the capability', async () => {
      const manifest = makeManifest('plugin-a')
      await manager.installPlugin(manifest, (m) => makeInstance(m))
      await manager.activatePlugin('plugin-a', {})

      const plugin = manager.getPluginForCapability('market-data:discovery')
      expect(plugin?.manifest.id).toBe('plugin-a')
    })

    it('returns null when no active plugin handles the capability', () => {
      const plugin = manager.getPluginForCapability('market-data:discovery')
      expect(plugin).toBeNull()
    })
  })

  // -------------------------------------------------------------------------
  // User pins
  // -------------------------------------------------------------------------

  describe('pinPlugin / unpinPlugin', () => {
    it('pins a plugin so it wins over higher-priority alternatives', async () => {
      const mHigh = makeManifest('p-high', 'market-data:discovery', ['okx'], 5)
      const mLow = makeManifest('p-low', 'market-data:discovery', ['okx'], 50)

      await manager.installPlugin(mHigh, (m) => makeInstance(m))
      await manager.installPlugin(mLow, (m) => makeInstance(m))
      await manager.activatePlugin('p-high', {})
      await manager.activatePlugin('p-low', {})

      manager.pinPlugin('market-data:discovery', 'okx', 'p-low')

      const result = await manager.execute('market-data:discovery', {}, OKX)
      expect((result as { source: string }).source).toBe('p-low')
    })

    it('restores priority resolution after unpinning', async () => {
      const mHigh = makeManifest('p-high', 'market-data:discovery', ['okx'], 5)
      const mLow = makeManifest('p-low', 'market-data:discovery', ['okx'], 50)

      await manager.installPlugin(mHigh, (m) => makeInstance(m))
      await manager.installPlugin(mLow, (m) => makeInstance(m))
      await manager.activatePlugin('p-high', {})
      await manager.activatePlugin('p-low', {})

      manager.pinPlugin('market-data:discovery', 'okx', 'p-low')
      manager.unpinPlugin('market-data:discovery', 'okx')

      const result = await manager.execute('market-data:discovery', {}, OKX)
      expect((result as { source: string }).source).toBe('p-high')
    })

    it('keeps a pin across an uninstall/reinstall of the same plugin', async () => {
      // Uninstalling is also how a plugin gets *replaced* (re-importing a zip
      // under development). The manager must not treat that as the user
      // changing their mind: pin cleanup belongs to the terminal's uninstall
      // flow, which knows the difference.
      const mHigh = makeManifest('p-high', 'market-data:discovery', ['okx'], 5)
      const mLow = makeManifest('p-low', 'market-data:discovery', ['okx'], 50)

      await manager.installPlugin(mHigh, (m) => makeInstance(m))
      await manager.installPlugin(mLow, (m) => makeInstance(m))
      await manager.activatePlugin('p-high', {})
      await manager.activatePlugin('p-low', {})

      manager.pinPlugin('market-data:discovery', 'okx', 'p-low')
      await manager.uninstallPlugin('p-low')

      // The pin no longer resolves while the plugin is gone…
      const whileGone = await manager.execute('market-data:discovery', {}, OKX)
      expect((whileGone as { source: string }).source).toBe('p-high')
      // …but it survives, so reinstalling restores the user's choice.
      expect(manager.isPinned('market-data:discovery', 'okx')).toBe('p-low')

      await manager.installPlugin(mLow, (m) => makeInstance(m))
      await manager.activatePlugin('p-low', {})
      const result = await manager.execute('market-data:discovery', {}, OKX)
      expect((result as { source: string }).source).toBe('p-low')
    })
  })

  // -------------------------------------------------------------------------
  // Lifecycle listeners
  // -------------------------------------------------------------------------

  describe('Lifecycle listeners', () => {
    it('calls onActivated when a plugin is activated', async () => {
      const manifest = makeManifest('lc-test')
      const factory = () => makeInstance(manifest)
      await manager.installPlugin(manifest, factory)

      const onActivated = mock((_plugin: PluginInstance) => {})
      manager.addLifecycleListener({ onActivated })

      await manager.activatePlugin('lc-test', {})

      expect(onActivated).toHaveBeenCalledTimes(1)
      const arg = onActivated.mock.calls[0][0]
      expect(arg.manifest.id).toBe('lc-test')
      expect(arg.status).toBe('active')
    })

    it('calls onDeactivated when a plugin is deactivated', async () => {
      const manifest = makeManifest('lc-deact')
      const factory = () => makeInstance(manifest)
      await manager.installPlugin(manifest, factory)
      await manager.activatePlugin('lc-deact', {})

      const onDeactivated = mock((_pluginId: string) => {})
      manager.addLifecycleListener({ onDeactivated })

      await manager.deactivatePlugin('lc-deact')

      expect(onDeactivated).toHaveBeenCalledTimes(1)
      expect(onDeactivated.mock.calls[0][0]).toBe('lc-deact')
    })

    it('calls onUninstalled when a plugin is uninstalled', async () => {
      const manifest = makeManifest('lc-uninst')
      const factory = () => makeInstance(manifest)
      await manager.installPlugin(manifest, factory)

      const onUninstalled = mock((_pluginId: string) => {})
      manager.addLifecycleListener({ onUninstalled })

      await manager.uninstallPlugin('lc-uninst')

      expect(onUninstalled).toHaveBeenCalledTimes(1)
      expect(onUninstalled.mock.calls[0][0]).toBe('lc-uninst')
    })

    it('does not call removed listeners', async () => {
      const manifest = makeManifest('lc-remove')
      const factory = () => makeInstance(manifest)
      await manager.installPlugin(manifest, factory)

      const onActivated = mock((_plugin: PluginInstance) => {})
      const listener = { onActivated }
      manager.addLifecycleListener(listener)
      manager.removeLifecycleListener(listener)

      await manager.activatePlugin('lc-remove', {})

      expect(onActivated).toHaveBeenCalledTimes(0)
    })

    it('notifies multiple listeners', async () => {
      const manifest = makeManifest('lc-multi')
      const factory = () => makeInstance(manifest)
      await manager.installPlugin(manifest, factory)

      const onActivated1 = mock(() => {})
      const onActivated2 = mock(() => {})
      manager.addLifecycleListener({ onActivated: onActivated1 })
      manager.addLifecycleListener({ onActivated: onActivated2 })

      await manager.activatePlugin('lc-multi', {})

      expect(onActivated1).toHaveBeenCalledTimes(1)
      expect(onActivated2).toHaveBeenCalledTimes(1)
    })

    it('calls onUninstalled for active plugins (destroy + uninstall)', async () => {
      const destroyFn = mock(async () => {})
      const manifest = makeManifest('lc-active-uninst')
      const factory = () => makeInstance(manifest, { destroy: destroyFn })
      await manager.installPlugin(manifest, factory)
      await manager.activatePlugin('lc-active-uninst', {})

      const onUninstalled = mock((_pluginId: string) => {})
      manager.addLifecycleListener({ onUninstalled })

      await manager.uninstallPlugin('lc-active-uninst')

      expect(destroyFn).toHaveBeenCalledTimes(1)
      expect(onUninstalled).toHaveBeenCalledTimes(1)
    })
  })
})
