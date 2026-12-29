// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the pages under /compare have to hold to: the numbers about Pairlens come
// from its code, everything about the other product has a source and a day, and
// the other product wins somewhere.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import { halves, money, planFor } from '../page'
import { COMPARISONS } from '../pages'
import { KEYBINDING_COMMANDS } from '../../../../../terminal/src/lib/keybindings/commands'
import { FAMILIES } from '@/components/plugins/catalog'
import { CATALOG } from '@/components/charts/catalog/pages'
import { SITE } from '@/lib/site'

const site = join(import.meta.dir, '../../../..')
const read = (path: string) => readFileSync(join(site, path), 'utf8')

test('each has a name and a colour of its own on the page with all of them', () => {
  const { length } = COMPARISONS
  expect(new Set(COMPARISONS.map(({ slug }) => slug)).size).toBe(length)
  expect(new Set(COMPARISONS.map(({ on }) => on)).size).toBe(length)
})

describe('what Pairlens has', () => {
  const said = COMPARISONS.map((page) => JSON.stringify(page)).join('\n')
  const each = (words: RegExp) =>
    [...said.matchAll(words)].map(([, ...numbers]) => numbers.map(Number))
  const spot = FAMILIES.exchanges.plugins.length
  // The family has the panels and boards for futures too.
  const futures = FAMILIES.futures.plugins.filter(({ id }) =>
    id.endsWith('-futures-market-connector'),
  ).length

  test('exchanges', () => {
    const counted = each(/(\d+) (?:for )?spot and (\d+) (?:for )?futures/g)
    expect(counted.length).toBeGreaterThan(0)
    for (const count of counted) expect(count).toEqual([spot, futures])
    for (const [count] of each(/(\d+) crypto exchanges/g))
      expect(count).toBe(spot)
  })
  test('indicators', () => {
    const counted = [
      ...each(/"us":"(\d+) built in/g),
      ...each(/"about":"Built-in indicators","us":"(\d+)"/g),
      ...each(/with (\d+) indicators/g),
    ]
    expect(counted.length).toBeGreaterThan(2)
    for (const [count] of counted) expect(count).toBe(CATALOG.indicators.count)
    // Three of them by name.
    for (const [more] of each(/Bollinger Bands and (\d+) more/g))
      expect(more).toBe(CATALOG.indicators.count - 3)
  })
  test('drawing tools', () => {
    const tools = read('../terminal/src/lib/drawings/tools.ts')
    const families = tools.slice(tools.indexOf('DRAWING_FAMILIES'))
    const count = [...families.matchAll(/^ {4}tool\('/gm)].length
    const said = each(/"about":"Drawing tools","us":"(\d+)"/g)
    expect(said.length).toBeGreaterThan(0)
    for (const [has] of said) expect(has).toBe(count)
  })
  test('actions that can have a key', () => {
    const said = each(/(\d+) actions/g)
    expect(said.length).toBeGreaterThan(2)
    // One of them is the search, where the text has named it already.
    const all = KEYBINDING_COMMANDS.length
    for (const [count] of said) expect([all, all - 1]).toContain(count)
  })
})

for (const page of COMPARISONS)
  describe(page.name, () => {
    const lines = page.lines.groups.flatMap((group) => group.lines)

    test('wins some, and so do we', () => {
      const won = (side: string) =>
        lines.filter(({ better }) => better === side).length
      expect(won('them')).toBeGreaterThanOrEqual(3)
      expect(won('us')).toBeGreaterThanOrEqual(3)
      expect(page.pick.them.length).toBe(page.pick.us.length)
      expect(page.theirs.facts.length).toBeGreaterThanOrEqual(3)
    })

    test('says where it got that from, and when', () => {
      expect(page.checked).toMatch(/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/)
      expect(page.sources.length).toBeGreaterThanOrEqual(3)
      for (const { href } of page.sources) expect(href).toMatch(/^https:\/\//)
      const written = page.faq.at(-1)
      expect(written?.question).toBe('Who wrote this comparison?')
      expect(written?.answer).toContain(SITE.contactEmail)
    })

    test('says what it costs', () => {
      const { cost } = page
      expect(cost === undefined).toBe(page.hues.cost === undefined)
      if (cost?.kind === 'fee') {
        expect(cost.rate).toBeLessThan(0.1)
        expect(cost.amounts[cost.first]).toBeGreaterThan(0)
      }
      if (cost?.kind !== 'plans') return
      const { plans, needs } = cost
      for (const [at, plan] of plans.entries()) {
        expect(plan.yearly).toBeLessThanOrEqual(plan.month)
        if (at > 0) expect(plan.month).toBeGreaterThan(plans[at - 1].month)
      }
      for (const { picks, first } of needs) {
        expect(picks[first]).toBeDefined()
        expect(picks.map(({ plan }) => plan)).toEqual(
          picks.map(({ plan }) => plan).toSorted((a, b) => a - b),
        )
        expect(plans[picks.at(-1)!.plan]).toBeDefined()
      }
      expect(
        planFor(
          cost,
          needs.map(() => 0),
        ).name,
      ).toBe(plans[0].name)
    })

    test('reads like the rest of the site', () => {
      const text = JSON.stringify(page)
      expect(text).not.toMatch(/[\u2013\u2014]/)
      expect(page.title.length).toBeLessThanOrEqual(60)
      expect(page.title).toStartWith(`Pairlens vs ${page.name}`)
      expect(page.description.length).toBeLessThanOrEqual(160)
      const { cost, ours, both } = page.hues
      expect(cost).not.toBe(page.on)
      expect(both).not.toBe(ours)
      // Cream is the ground of "Where is the other one better?".
      expect([page.on, cost, ours, both]).not.toContain('cream')
    })

    test('makes sense to whoever reads only the large words', () => {
      const [ours, theirs, ...more] = halves(page.answer)
      expect(ours).toStartWith('Pairlens ')
      expect(theirs).toStartWith(`${page.name} `)
      expect(more).toEqual([])
      expect(page.theirs.answer).toStartWith(`${page.name} `)
      expect(page.ours.answer).toStartWith('Pairlens ')
      if (page.both) expect(page.both.answer).toContain('Pairlens')
      const said = [page.theirs, page.ours, page.both]
      for (const answer of [page.answer, ...said.map((it) => it?.answer)])
        expect(answer?.split(' ').length ?? 0).toBeLessThanOrEqual(8)
    })

    test('calls the terminal open source only after its two years', () => {
      // Until then its code is public, which is not the same. The charts library
      // is open source, and the other product may be.
      const { short: _short, theirs: _theirs, pick, ...rest } = page
      const ours = JSON.stringify({
        ...rest,
        pick: pick.us,
        lines: lines.map(({ about, us }) => [about, us]),
      })
      for (const sentence of ours.split(/[.?!]\s|"/))
        if (/(?<!library of our own that is )open.source/i.test(sentence))
          expect(sentence).toMatch(
            new RegExp(
              `${page.name}|two years.*becomes|becomes.*two years`,
              'i',
            ),
          )
    })

    test('has a picture for a shared link, and films that are there', () => {
      expect(existsSync(join(site, `public/og/compare/${page.slug}.png`))).toBe(
        true,
      )
      for (const film of [page.ours.film, page.both?.film])
        if (film)
          for (const type of ['webm', 'mp4', 'webp'])
            expect(
              existsSync(join(site, `public/screens/${film.name}.${type}`)),
            ).toBe(true)
    })
  })

test('money', () => {
  expect(money(0)).toBe('$0')
  expect(money(29.95 * 12)).toBe('$359.40')
  expect(money(2399.4)).toBe('$2,399.40')
  expect(money(1200)).toBe('$1,200')
  expect(money(16.8 * 12, '€')).toBe('€201.60')
})
