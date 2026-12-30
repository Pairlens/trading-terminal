// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What an exchange is made of, by following the imports.
 *
 * Until December 2026 it was ccxt, which put a code of its own on seven
 * exchanges' orders and was paid for them. So nothing that belongs to somebody
 * else stands between us and an exchange: our library, our packages, and the
 * signature a wallet needs.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'bun:test'

const SRC = resolve(import.meta.dir, '..')
const REPO = resolve(SRC, '../../..')

/** Everything named in a `from` or an `import()`. Types cost nothing. */
const NAMED =
  /(?:^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+|^\s*import\s+|import\()'([^']+)'/gm

const namedIn = (file: string): Array<string> =>
  [...readFileSync(file, 'utf8').matchAll(NAMED)].map(([, name]) => name)

function fileOf(path: string): string | null {
  const all = [path, `${path}.ts`, `${path}.tsx`, join(path, 'index.ts')]
  return all.find((each) => /\.tsx?$/.test(each) && existsSync(each)) ?? null
}

/** The files that come with these, and the packages they ask for. */
function behind(...entries: Array<string>) {
  const files = new Set(entries.map((entry) => join(SRC, entry)))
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
  it('has nobody between us and an exchange', () => {
    const all = behind('index.ts').files.filter((file) =>
      file.startsWith('exchange-connector/'),
    )
    // The way there has been walked.
    expect(all).toContain('exchange-connector/polymarket.ts')
    expect(all).toContain('exchange-connector/okx.ts')
    expect(
      [...behind(...all).packages].filter(
        (name) => !name.startsWith('@pairlens/'),
      ),
    ).toEqual([])
  })

  it('has no ccxt anywhere, by another way in either', () => {
    expect(readFileSync(join(REPO, 'bun.lock'), 'utf8')).not.toMatch(/"ccxt/)
  })

  it('reads its lists without the code that runs an exchange', () => {
    // Search needs them on the way to the first screen.
    expect(behind('exchange-connector/market-lists.ts').files).toEqual([
      'exchange-connector/market-lists.ts',
    ])
  })
})
