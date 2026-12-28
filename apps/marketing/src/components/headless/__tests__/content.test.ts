// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What /headless says is what the command line does: the same commands, the same
// exchanges, the same words when it refuses.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import { ACCOUNT, FAQ, LIMITS, PLACES, READS } from '../content'
import { LENGTH, SHELLS, coloured, screenAt } from '../session'

const root = join(import.meta.dir, '../../../../../..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

/** Every row of `COMMANDS`, and the flags the source knows. */
const source = read('apps/cli/src/index.ts')
const table = source.slice(source.indexOf('const COMMANDS'))
const commands = [...table.matchAll(/^ {2}([a-z]+): \{$/gm)].map(
  ([, name]) => name,
)

describe('the commands', () => {
  test('all of them, and no other', () => {
    const named = [...READS, ...ACCOUNT].map(({ name }) => name)
    expect(named.toSorted()).toEqual(commands.toSorted())
    // The page says it in a word.
    expect(named).toHaveLength(12)
    expect(read('apps/marketing/src/pages/headless.astro')).toContain(
      'Twelve commands.',
    )
  })

  const examples = [...READS, ...LIMITS, ...PLACES].map(
    ({ command }) => command,
  )
  for (const command of [
    ...examples,
    ...SHELLS.flat().map((step) => step.command),
  ])
    test(command, () => {
      const [, name, flags] =
        command.match(/pairlens (\w+)([^|>]*)/) ?? ([] as Array<string>)
      expect([...commands, 'help']).toContain(name)
      for (const [, flag] of flags.matchAll(/--([a-z-]+)/g))
        expect(source).toMatch(new RegExp(`^ +'?${flag}'?: \\{`, 'm'))
    })

  test('an answer is JSON', () => {
    for (const { answer } of READS)
      if (/^[[{]/.test(answer) && !answer.includes('…'))
        expect(() => JSON.parse(answer)).not.toThrow()
  })
})

describe('the exchanges', async () => {
  const { factsOf, getAvailableMarkets } = (await import(
    join(root, 'apps/cli/src/connector.ts')
  )) as {
    getAvailableMarkets: () => Array<string>
    factsOf: (market: string) => {
      market: string
      kind: string
      orders: Array<string>
      dataNeedsKeys: boolean
    }
  }
  const facts = getAvailableMarkets().map(factsOf)
  const answerTo = (words: string) =>
    FAQ.find(({ question }) => question.includes(words))?.answer
  const count = (kind: string) =>
    facts.filter((exchange) => exchange.kind === kind).length

  test('how many of each kind', () => {
    expect(answerTo('Which exchanges')).toContain(
      `All ${facts.length} that Pairlens connects to by name: ${count('spot')} for spot, ${count('futures')} for futures`,
    )
    expect(count('stocks')).toBe(1)
    expect(count('predictions')).toBe(2)
  })
  test('which one asks for a key before it shows a price', () => {
    const closed = facts.filter(({ dataNeedsKeys }) => dataNeedsKeys)
    expect(closed.map(({ market }) => market)).toEqual(['alpaca'])
    expect(answerTo('need the desktop app')).toContain(
      `${facts.length - 1} of the ${facts.length} exchanges`,
    )
  })
  test('which one takes no order here', () => {
    const silent = facts.filter(({ orders }) => orders.length === 0)
    expect(silent.map(({ market }) => market)).toEqual(['polymarket'])
  })
})

test('it refuses in the words of the page', () => {
  const said = ['cli-config.ts', 'commands/order.ts', 'commands/setup.ts']
    .map((file) => read(`apps/cli/src/${file}`))
    .join('\n')
  for (const words of [
    'and the limit on this machine is ',
    'for one live order. Nothing was sent.',
    'Live orders are off on this machine. A person can switch them on, and set a limit, with `pairlens setup --live`.',
    'Allow live orders from this machine? (y/N): ',
    'Most for one live order, in US dollars: ',
    'Most for all live orders in 24 hours, in US dollars: ',
  ]) {
    expect(said).toContain(words)
    expect(
      LIMITS.some(({ answer }) =>
        answer.replaceAll('\\`', '`').includes(words),
      ),
    ).toBe(true)
  }
})

describe('the replay', () => {
  const [book, work] = SHELLS

  test('a command is typed before it answers', () => {
    const [typing] = screenAt(work, 1)
    expect(work[0].command.startsWith(typing.command)).toBe(true)
    expect(typing.command.length).toBeLessThan(work[0].command.length)
    expect(typing.output).toBe('')
  })
  test('an order book takes the place of the one before', () => {
    const [first] = screenAt(book, 2.5)
    const [later] = screenAt(book, 12)
    expect(first.output).not.toBe(later.output)
    expect(later.output.match(/BTC-USDT on okx/g)).toHaveLength(1)
  })
  test('a loop writes one line under the other, and the next command follows', () => {
    const end = screenAt(work, LENGTH)
    expect(end).toHaveLength(2)
    expect(end[0].output.split('\n').length).toBeGreaterThanOrEqual(4)
    expect(end[1].output).toContain('over-limit')
  })
  test('the book is still moving when the work is done', () => {
    expect(book[0].pieces.at(-1)?.[0]).toBeGreaterThan(LENGTH * 0.6)
  })
  test('colours come out as colours', () => {
    expect(coloured('\u001b[31m1\u001b[0m 2')).toEqual([
      { text: '1', colour: 'red' },
      { text: ' 2' },
    ])
  })
})
