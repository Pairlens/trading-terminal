// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import { flagHelp, readFlags } from '../args'
import type { FlagSpecs } from '../args'

const SPECS = {
  pair: { help: 'What', value: 'pair', required: true },
  side: { help: 'Way', value: 'side', words: ['buy', 'sell'], default: 'buy' },
  size: { help: 'Much', value: 'n', number: {} },
  limit: {
    help: 'Many',
    value: 'n',
    default: '10',
    number: { min: 1, max: 20, whole: true },
  },
  secret: { help: 'Hush', value: 'text' },
  watch: { help: 'On and on' },
} satisfies FlagSpecs

const read = (...argv: Array<string>) =>
  readFlags('look', SPECS, ['--pair', 'A-B', ...argv])

describe('readFlags', () => {
  it('reads values, defaults and switches', () => {
    const flags = read('--size', '0.5', '--watch')
    expect(flags.text('pair')).toBe('A-B')
    expect(flags.text('side')).toBe('buy')
    expect(flags.number('limit')).toBe(10)
    expect(flags.maybe('size')).toBe('0.5')
    expect(flags.maybe('secret')).toBeUndefined()
    expect(flags.on('watch')).toBe(true)
    expect(read().on('watch')).toBe(false)
    expect(read('--limit=7').number('limit')).toBe(7)
  })

  it('takes a private key, which begins with dashes', () => {
    const key = '-----BEGIN PRIVATE KEY-----\nMIIE=\n-----END PRIVATE KEY-----'
    expect(read('--secret', key).text('secret')).toBe(key)
  })

  it('refuses instead of guessing', () => {
    const wrong: Array<[Array<string>, string]> = [
      [['--sise', '1'], 'Unknown flag --sise'],
      [['--constructor', '1'], 'Unknown flag'],
      [['buy'], '"buy" has no flag'],
      [['--size'], '--size needs a value'],
      [['--size', '--watch'], '--size needs a value'],
      [['--size', ''], '--size is empty'],
      [['--pair', 'C-D'], 'twice'],
      [['--watch=yes'], 'takes no value'],
      [['--side', 'Buy'], 'must be buy or sell'],
      [['--limit', '2.5'], 'a whole number from 1 to 20'],
      [['--limit', '21'], 'a whole number from 1 to 20'],
    ]
    for (const [argv, says] of wrong) expect(() => read(...argv)).toThrow(says)
    // "1,5" is one and a half to some and fifteen to others.
    for (const size of ['0', '-1', '1e3', '0x10', '1,5', 'NaN', ' 1']) {
      expect(() => read('--size', size), size).toThrow('above 0')
    }
    expect(() => readFlags('look', SPECS, [])).toThrow('--pair')
  })

  it('writes the help from the same table', () => {
    const help = flagHelp(SPECS)
    expect(help).toContain('--pair <pair>')
    expect(help).toContain('What [required]')
    expect(help).toContain('Many [default: 10]')
    expect(help.split('\n')).toHaveLength(Object.keys(SPECS).length)
  })
})
