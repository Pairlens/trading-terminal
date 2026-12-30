// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, test } from 'bun:test'
import { FAMILIES, PLUGINS, TOTAL, findPlugins } from '../catalog'
import { THEMES, TOUR, themePhoto } from '../themes'

const MARKETING = join(import.meta.dir, '..', '..', '..', '..')

interface Manifest {
  id: string
  metadata?: { family?: string; requiresDesktop?: boolean }
  contributes?: { panels?: Array<unknown>; workspaces?: Array<unknown> }
}

/** Does not answer a web page either, but says so in a comment and not in its
 * manifest, because the CLI can use it. */
const NO_CORS = ['dexpaprika-data-provider']

const shipped = new Map<string, Manifest>()
/** Exchanges that let no web page into an account, wherever it was opened. */
const closed: Array<string> = []

// Asked in a process of its own, inside the terminal: `@/` means that app's
// files there and this app's files here.
beforeAll(() => {
  const { stdout, stderr, exitCode } = Bun.spawnSync(
    [
      process.execPath,
      '--eval',
      `const bundle = await import('./src/lib/plugins/bootstrap-bundle.ts')
      // The ChatGPT plugin is only in the list of a desktop build.
      const plugins = [...bundle.BOOTSTRAP_PLUGINS, bundle.CHATGPT_BOOTSTRAP_PLUGIN]
      const at = '../../packages/plugins/src/exchange-connector/'
      const files = [...new Bun.Glob('*.ts').scanSync(at)]
      const all = await Promise.all(files.map((file) => import(at + file)))
      const closed = all
        .flatMap((file) => Object.values(file))
        .filter((it) => it?.file?.account?.needsApp?.({}))
        .map(({ marketId }) => marketId + '-market-connector')
      const manifests = plugins.map(({ manifest }) => manifest)
      console.log(JSON.stringify({ manifests, closed }))`,
    ],
    { cwd: join(MARKETING, '../terminal') },
  )
  if (exitCode !== 0) throw new Error(stderr.toString())
  const read: { manifests: Array<Manifest>; closed: Array<string> } =
    JSON.parse(stdout.toString())
  for (const manifest of read.manifests) shipped.set(manifest.id, manifest)
  closed.push(...read.closed)
})

describe('the plugins on /plugins', () => {
  test('are the ones the terminal ships', () => {
    expect(PLUGINS.map(({ id }) => id).sort()).toEqual(
      [...shipped.keys()].sort(),
    )
    expect(TOTAL).toBe(shipped.size)
  })

  test('sit in their own family', () => {
    for (const family of Object.values(FAMILIES)) {
      for (const { id } of family.plugins) {
        const real = shipped.get(id)?.metadata?.family
        // Pairlens Cloud has a family of its own and no card of its own.
        expect([id, real === 'intelligence' ? 'core' : real]).toEqual([
          id,
          family.id,
        ])
      }
    }
  })

  test('say it when they only work on desktop', () => {
    const real = [...shipped.values()]
      .filter(({ metadata }) => metadata?.requiresDesktop)
      .map(({ id }) => id)
    const ours = PLUGINS.filter((it) => it.desktopOnly).map(({ id }) => id)
    expect(ours.sort()).toEqual(
      [...new Set([...real, ...NO_CORS, 'chatgpt-inference'])].sort(),
    )
  })

  test('say it when only their prices work in a browser', () => {
    const ours = PLUGINS.filter((it) => it.tradesOnDesktop).map(({ id }) => id)
    const real = closed.filter(
      (id) => !shipped.get(id)?.metadata?.requiresDesktop,
    )
    expect(ours.sort()).toEqual(real.sort())
  })

  test('count the panels and boards of our own family plugins', () => {
    for (const { id, panels, boards } of PLUGINS) {
      if (panels === undefined) continue
      const { contributes } = shipped.get(id) ?? {}
      expect([id, panels, boards]).toEqual([
        id,
        contributes?.panels?.length ?? 0,
        contributes?.workspaces?.length ?? 0,
      ])
    }
  })

  test('have a logo that is there', () => {
    const missing = PLUGINS.filter(
      ({ logo }) =>
        logo.startsWith('/') && !existsSync(join(MARKETING, 'public', logo)),
    )
    expect(missing).toEqual([])
  })
})

describe('the themes', () => {
  test('each have both photos and a place in the tour', () => {
    expect([...TOUR].sort()).toEqual(THEMES.map(({ id }) => id).sort())
    for (const { id } of THEMES) {
      for (const light of [true, false]) {
        const photo = join(MARKETING, 'public', themePhoto(id, light))
        expect([photo, existsSync(photo)]).toEqual([photo, true])
      }
    }
  })
})

describe('the search', () => {
  const names = (typed: string) =>
    findPlugins(typed).map(({ plugin }) => plugin.name)

  test('finds a name, a kind and another word for it', () => {
    expect(names('kraken')).toEqual(['Kraken', 'Kraken Futures'])
    expect(names('perps')).toHaveLength(FAMILIES.futures.plugins.length)
    expect(names('claude')).toEqual(['Anthropic'])
  })

  test('needs every word', () => {
    expect(names('kraken futures')).toEqual(['Kraken Futures'])
    expect(names('kraken nothing')).toEqual([])
  })

  test('does not match two letters in the middle of a word', () => {
    expect(names('kx')).toEqual([])
  })
})
