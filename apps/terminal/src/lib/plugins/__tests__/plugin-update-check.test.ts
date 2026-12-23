// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, describe, expect, test } from 'bun:test'

import { PluginModuleLoader } from '../plugin-module-loader'

const REGISTRY = 'https://registry.test'
const realFetch = globalThis.fetch

let requested: Array<string> = []

/** Answer every request to the test registry the same way, and record it. */
function stubRegistry(respond: () => Response): void {
  requested = []
  globalThis.fetch = ((input: RequestInfo | URL) => {
    requested.push(String(input))
    return Promise.resolve(respond())
  }) as typeof fetch
}

function catalog(...plugins: Array<unknown>): () => Response {
  return () => Response.json({ plugins, categories: [] })
}

function entry(id: string, version: string, extra: object = {}): unknown {
  return { manifest: { id, version }, category: '', tagline: '', ...extra }
}

afterEach(() => {
  globalThis.fetch = realFetch
})

describe('checkForUpdates', () => {
  test('asks once however many plugins are installed, and names none of them', async () => {
    stubRegistry(catalog(entry('bundled-listed', '9.9.9', { bundled: true })))

    const installed = Array.from({ length: 72 }, (_, i) => ({
      id: i === 0 ? 'bundled-listed' : `not-in-registry-${i}`,
      version: '1.0.0',
    }))
    const updates = await new PluginModuleLoader(REGISTRY).checkForUpdates(
      installed,
    )

    expect(requested).toEqual([`${REGISTRY}/api/plugins`])
    // Listed at another version but with nothing to download: not an update.
    expect(updates).toEqual([])
  })

  test('reports a newer version with everything the signed install needs', async () => {
    const module = {
      moduleUrl: '/api/plugins/acme-panel/module',
      moduleHash: 'module-hash',
      styleUrl: '/api/plugins/acme-panel/styles',
      styleHash: 'style-hash',
      signature: 'signature',
      publisherKeyId: 'acme-key',
    }
    stubRegistry(
      catalog(
        entry('acme-panel', '1.2.0', module),
        entry('acme-theme', '2.0.0', { ...module, latestVersion: '2.1.0' }),
        entry('up-to-date', '3.0.0', module),
        entry('not-installed', '1.0.0', module),
      ),
    )

    const updates = await new PluginModuleLoader(REGISTRY).checkForUpdates([
      { id: 'acme-panel', version: '1.1.0' },
      { id: 'acme-theme', version: '2.0.0' },
      { id: 'up-to-date', version: '3.0.0' },
    ])

    expect(updates).toEqual([
      {
        pluginId: 'acme-panel',
        currentVersion: '1.1.0',
        latestVersion: '1.2.0',
        ...module,
      },
      {
        pluginId: 'acme-theme',
        currentVersion: '2.0.0',
        latestVersion: '2.1.0',
        ...module,
      },
    ])
  })

  test('an unreachable or failing registry reports no updates', async () => {
    const loader = new PluginModuleLoader(REGISTRY)
    const installed = [{ id: 'acme-panel', version: '1.0.0' }]

    stubRegistry(() => new Response('nope', { status: 503 }))
    expect(await loader.checkForUpdates(installed)).toEqual([])

    globalThis.fetch = (() =>
      Promise.reject(
        new TypeError('Failed to fetch'),
      )) as unknown as typeof fetch
    expect(await loader.checkForUpdates(installed)).toEqual([])
  })
})
