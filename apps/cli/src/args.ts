// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Reads the flags of one command, strictly.
 *
 * A flag nobody knows is refused and not skipped. An agent that writes
 * `--limt 500` would otherwise get 100 candles and believe it has 500, and on
 * an order the word that was skipped could be the price.
 */
import { CliError } from './output'

export type FlagSpec = {
  help: string
  /** What the help shows for the value. Left out, the flag is a switch. */
  value?: string
  required?: boolean
  default?: string
  /** The only words it takes. */
  words?: ReadonlyArray<string>
  number?: {
    /** The lowest it may be. Left out, anything above zero. */
    min?: number
    max?: number
    whole?: boolean
  }
}

export type FlagSpecs = Record<string, FlagSpec>

export type Flags = {
  /** The value, or its default. Only for flags that have one or need one. */
  text: (name: string) => string
  /** The value, when it was given. */
  maybe: (name: string) => string | undefined
  number: (name: string) => number
  on: (name: string) => boolean
}

/** Plain decimals: no `1e3`, no `1,5`, no `0x10`. */
const DECIMAL = /^-?\d+(\.\d+)?$/

function checked(name: string, spec: FlagSpec, value: string): string {
  if (value === '') throw new CliError('usage', `--${name} is empty.`)
  if (spec.words && !spec.words.includes(value)) {
    throw new CliError(
      'usage',
      `--${name} must be ${spec.words.join(' or ')}, not "${value}".`,
    )
  }
  if (spec.number) {
    const { min, max, whole } = spec.number
    const number = Number(value)
    const fits =
      DECIMAL.test(value) &&
      (min === undefined ? number > 0 : number >= min) &&
      (max === undefined || number <= max) &&
      (!whole || Number.isInteger(number))
    if (!fits) {
      const kind = whole ? 'a whole number' : 'a number'
      const from = min === undefined ? 'above 0' : `from ${min}`
      const range = max === undefined ? from : `${from} to ${max}`
      throw new CliError(
        'usage',
        `--${name} must be ${kind} ${range}, not "${value}".`,
      )
    }
  }
  return value
}

export function readFlags(
  command: string,
  specs: FlagSpecs,
  argv: ReadonlyArray<string>,
): Flags {
  const given = new Map<string, string>()
  const known = Object.keys(specs)
    .map((name) => `--${name}`)
    .join(', ')

  for (let i = 0; i < argv.length; i++) {
    const word = argv[i]
    if (!word.startsWith('--')) {
      throw new CliError(
        'usage',
        `"${word}" has no flag in front of it. ${command} takes ${known || 'no flags'}.`,
      )
    }
    const equals = word.indexOf('=')
    const name = word.slice(2, equals === -1 ? undefined : equals)
    if (!Object.hasOwn(specs, name)) {
      throw new CliError(
        'usage',
        `Unknown flag --${name}. ${command} takes ${known || 'no flags'}.`,
      )
    }
    if (given.has(name)) {
      throw new CliError('usage', `--${name} is there twice.`)
    }
    const spec = specs[name]
    if (spec.value === undefined) {
      if (equals !== -1) {
        throw new CliError('usage', `--${name} takes no value.`)
      }
      given.set(name, 'true')
      continue
    }
    // Whatever follows is the value, dashes and all: a private key starts
    // with five of them.
    const value = equals === -1 ? argv[++i] : word.slice(equals + 1)
    const isNextFlag =
      value?.startsWith('--') === true && Object.hasOwn(specs, value.slice(2))
    if (value === undefined || isNextFlag) {
      throw new CliError('usage', `--${name} needs a value.`)
    }
    given.set(name, checked(name, spec, value))
  }

  for (const [name, spec] of Object.entries(specs)) {
    if (spec.required && !given.has(name)) {
      throw new CliError('usage', `Missing required flag: --${name}`)
    }
  }

  const maybe = (name: string) => given.get(name)
  const text = (name: string) => given.get(name) ?? specs[name].default ?? ''
  return {
    maybe,
    text,
    number: (name) => Number(text(name)),
    on: (name) => given.has(name),
  }
}

/** The help of one command, from the same table that reads its flags. */
export function flagHelp(specs: FlagSpecs): string {
  const rows = Object.entries(specs).map(([name, spec]) => {
    const left = `--${name}${spec.value === undefined ? '' : ` <${spec.value}>`}`
    const right = spec.required
      ? ' [required]'
      : spec.default
        ? ` [default: ${spec.default}]`
        : ''
    return [left, spec.help + right] as const
  })
  const width = Math.max(...rows.map(([left]) => left.length))
  return rows
    .map(([left, right]) => `  ${left.padEnd(width)}  ${right}`)
    .join('\n')
}
