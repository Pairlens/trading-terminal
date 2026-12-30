// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the app is made of, by following the imports.
 *
 * Nothing in it runs on ccxt. The folders that do are here for the nightly
 * comparison and as a way back, for one release, and then somebody deletes
 * them. A line that reaches into one would bring a megabyte per exchange back
 * into the download, and ccxt's broker code onto our orders with it.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'bun:test'

const SRC = resolve(import.meta.dir, '..')
const REPO = resolve(SRC, '../../..')
const ON_CCXT =
  /^(ccxt-connector|ccxt-futures-connector|prediction-connector)\//

/** Everything named in a `from` or an `import()`. Types cost nothing. */
const NAMED =
  /(?:^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+|^\s*import\s+|import\()'([^']+)'/gm

const namedIn = (file: string): Array<string> =>
  [...readFileSync(file, 'utf8').matchAll(NAMED)].map(([, name]) => name)

function fileOf(path: string): string | null {
  const all = [path, `${path}.ts`, `${path}.tsx`, join(path, 'index.ts')]
  return all.find((each) => /\.tsx?$/.test(each) && existsSync(each)) ?? null
}

/** The files that come with this one, and the packages they ask for. */
function behind(entry: string) {
  const files = new Set([join(SRC, entry)])
  const packages = new Set<string>()
  for (const file of files) {
    for (const name of namedIn(file)) {
      if (!name.startsWith('.')) packages.add(name)
      const next = name.startsWith('.')
        ? fileOf(resolve(dirname(file), name))
        : null
      if (next) files.add(next)
    }
  }
  return { files: [...files].map((file) => relative(SRC, file)), packages }
}

describe('what ships', () => {
  it('has nothing of ccxt in it', () => {
    const { files, packages } = behind('index.ts')
    // The way there has been walked.
    expect(files).toContain('exchange-connector/polymarket.ts')
    expect(files.filter((file) => ON_CCXT.test(file))).toEqual([])
    expect([...packages].filter((name) => name.startsWith('ccxt'))).toEqual([])
    // And a folder that is on it would have been seen.
    const old = behind('ccxt-connector/venues/okx.ts')
    expect([...old.packages]).toContain('ccxt/pro/okx.js')
  })

  it('is asked for by no app in another place', () => {
    const sources = ['apps/terminal/src', 'apps/cli/src', 'apps/registry/src']
    const asked = sources.flatMap((folder) =>
      readdirSync(join(REPO, folder), { recursive: true, encoding: 'utf8' })
        .filter((name) => /\.tsx?$/.test(name))
        .flatMap((name) => namedIn(join(REPO, folder, name))),
    )
    expect(asked).toContain('@pairlens/plugins/exchange-connector/market-lists')
    const ours = '@pairlens/plugins/'
    expect(
      asked.filter(
        (name) =>
          name.startsWith('ccxt') ||
          (name.startsWith(ours) &&
            ON_CCXT.test(`${name.slice(ours.length)}/`)),
      ),
    ).toEqual([])
  })

  it('reads its lists without the code that runs an exchange', () => {
    // Search needs them on the way to the first screen.
    expect(behind('exchange-connector/market-lists.ts').files).toEqual([
      'exchange-connector/market-lists.ts',
    ])
  })
})
