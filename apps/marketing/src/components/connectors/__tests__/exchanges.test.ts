// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The table of /connectors against the package: which exchanges there are, what
// they trade, what a web page may have and where an order on paper goes.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import { EXCHANGES, PACKAGE, logoOf } from '../exchanges'
import { FAQ } from '../faq'
import { FILES } from '../files'
import { fileOf } from '../../../../scripts/connector-facts'
import type { ExchangeFile } from '@pairlens/fast-exchange-connectors'

const root = join(import.meta.dir, '../../../..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

/** What the package lets somebody import, without what is no exchange. */
const imports = Object.keys(
  JSON.parse(read(`node_modules/${PACKAGE}/package.json`)).exports,
).flatMap((path) => {
  const name = /^\.\/([\w-]+)$/.exec(path)?.[1]
  return name && !/^(format|upbit-hosts)$/.test(name) ? [name] : []
})

test('every exchange of the package, and no other', () => {
  const shown = EXCHANGES.flatMap(({ id, futures }) => [id, futures ?? []])
  expect(shown.flat().toSorted()).toEqual(imports.toSorted())
  expect(Object.keys(FILES).toSorted()).toEqual(
    EXCHANGES.map(({ id }) => id).toSorted(),
  )
})

const KINDS = { spot: 'coins', perp: 'perpetuals', outcome: 'questions' }
/** A page hears something there although it may ask nothing. */
const STREAMS = ['bitfinex', 'kucoin', 'mexc']

describe('what the table says of', () => {
  for (const { id, name, trades, futures, web, paper } of EXCHANGES)
    test(name, async () => {
      const file = await fileOf(id)
      expect((await FILES[id]()).id).toBe(id)
      const swap: Record<string, ExchangeFile> = futures
        ? await import(`${PACKAGE}/${futures}`)
        : {}
      expect(file.name).toBe(name)

      const kinds = [file, ...Object.values(swap)].flatMap(
        (one) => one.kinds ?? [],
      )
      expect(new Set(kinds.map((kind) => KINDS[kind]))).toEqual(new Set(trades))

      const wantsApp = file.account?.needsApp
      const account =
        typeof wantsApp === 'function'
          ? wantsApp({ region: null, paper: false, broker: null })
          : wantsApp
      expect(web).toBe(
        file.needsApp
          ? STREAMS.includes(id)
            ? 'streams'
            : 'nothing'
          : account
            ? 'prices'
            : 'all',
      )
      expect(existsSync(join(root, 'public', logoOf(id)))).toBe(true)
      expect(['site', 'looks', 'none']).toContain(paper)
    })
})

test('the numbers in the headlines', () => {
  const asks = EXCHANGES.filter(({ trades }) => trades.includes('questions'))
  expect([EXCHANGES.length, asks.length]).toEqual([17, 2])
  const page = read('src/pages/connectors.astro')
  expect(page).toContain('One API for 17&nbsp;exchanges.')
  expect(page).toContain('15 exchanges, 2&nbsp;prediction markets.')
})

test('it speaks of itself and of nobody else', () => {
  const page = read('src/pages/connectors.astro')
  expect(page + JSON.stringify(FAQ)).not.toMatch(/ccxt/i)
})
