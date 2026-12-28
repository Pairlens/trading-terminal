// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The numbers of a Python script that can be changed without editing it: the
 * `default=` of every declared input, and the settings of a `strategy(...)`.
 *
 * They are read straight from the source and written back into it, so the
 * number in the code, the tile under the chart and what a bot will run are one
 * number. Only a value written out in the code counts. `stop_loss=STOP` is the
 * script's own business and is reported as fixed.
 */
import type {
  CustomIndicatorMeta,
  CustomIndicatorStrategySpec,
} from '@pairlens/shared/plugin-types'

export type KnobValue = number | boolean | string

export type ScriptKnob = {
  /** `input:length`, `strategy:stop_loss`. */
  id: string
  kind: 'int' | 'float' | 'bool' | 'text'
  value: KnobValue
  /** Where the value stands in the source. */
  from: number
  to: number
  min?: number
  max?: number
  step?: number
}

export type ScriptKnobs = {
  knobs: ReadonlyMap<string, ScriptKnob>
  /** Set in the code, but not as a plain value. */
  fixed: ReadonlySet<string>
  /** Whether the script calls `strategy(...)`. */
  strategy: boolean
}

export type SourceChange = { from: number; to: number; insert: string }

export const inputKnob = (key: string): string => `input:${key}`
export const strategyKnob = (key: StrategyKey): string => `strategy:${key}`

type NumberRule = {
  kind: 'int' | 'float'
  min: number
  max: number
  step: number
}

/** How far a strategy's own numbers go when they are dragged. */
export const STRATEGY_NUMBERS = {
  stop_loss: { kind: 'float', min: 0, max: 0.1, step: 0.005 },
  take_profit: { kind: 'float', min: 0, max: 0.2, step: 0.005 },
  trailing_stop: { kind: 'float', min: 0, max: 0.1, step: 0.005 },
  max_bars: { kind: 'int', min: 0, max: 200, step: 1 },
  position_size: { kind: 'float', min: 0.05, max: 1, step: 0.05 },
  initial_capital: { kind: 'float', min: 100, max: 100_000, step: 100 },
  fee: { kind: 'float', min: 0, max: 0.01, step: 0.0001 },
  slippage: { kind: 'float', min: 0, max: 0.01, step: 0.0001 },
} as const satisfies Record<string, NumberRule>

export type StrategyNumber = keyof typeof STRATEGY_NUMBERS
export type StrategyKey = StrategyNumber | 'allow_short'

/** The arguments each `input.*` builder takes, in the SDK's order. */
const INPUT_ARGS: Record<string, ReadonlyArray<string>> = {
  int: ['key', 'default', 'min', 'max', 'step', 'label'],
  float: ['key', 'default', 'min', 'max', 'step', 'label'],
  bool: ['key', 'default', 'label'],
  choice: ['key', 'options', 'default', 'label'],
  source: ['key', 'default', 'label'],
}

type Arg = { name: string | null; from: number; to: number }

const NUMBER = /^-?(?:\d[\d_]*(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
const TEXT = /^(['"])([^'"\\\n]*)\1$/

/**
 * The source with every string and comment blanked out, position by position,
 * so brackets and commas inside them are never taken for code.
 */
function blank(source: string): string {
  let out = ''
  let i = 0
  while (i < source.length) {
    const char = source[i]
    if (char === '#') {
      const end = source.indexOf('\n', i)
      const stop = end === -1 ? source.length : end
      out += ' '.repeat(stop - i)
      i = stop
    } else if (char === '"' || char === "'") {
      const quote = source.startsWith(char.repeat(3), i) ? char.repeat(3) : char
      let end = i + quote.length
      while (end < source.length && !source.startsWith(quote, end)) {
        // A one-line string that never closes ends with its line.
        if (quote.length === 1 && source[end] === '\n') break
        end += source[end] === '\\' ? 2 : 1
      }
      const closed = source.startsWith(quote, end)
      const stop = Math.min(source.length, closed ? end + quote.length : end)
      out += '_'.repeat(stop - i)
      i = stop
    } else {
      out += char
      i += 1
    }
  }
  return out
}

/** The arguments of the call whose bracket opens at `open`. */
function readArgs(
  code: string,
  open: number,
): { args: Array<Arg>; close: number } | null {
  const args: Array<Arg> = []
  let depth = 0
  let start = open + 1
  const take = (end: number) => {
    let from = start
    let to = end
    while (from < to && /\s/.test(code[from])) from += 1
    while (to > from && /\s/.test(code[to - 1])) to -= 1
    if (from === to) return
    const named = /^([A-Za-z_]\w*)\s*=(?!=)\s*/.exec(code.slice(from, to))
    args.push({
      name: named?.[1] ?? null,
      from: from + (named?.[0].length ?? 0),
      to,
    })
  }
  for (let i = open; i < code.length; i += 1) {
    const char = code[i]
    if (char === '(' || char === '[' || char === '{') depth += 1
    else if (char === ')' || char === ']' || char === '}') {
      depth -= 1
      if (depth === 0) {
        take(i)
        return { args, close: i }
      }
    } else if (char === ',' && depth === 1) {
      take(i)
      start = i + 1
    }
  }
  return null
}

function readValue(text: string): KnobValue | null {
  if (text === 'True') return true
  if (text === 'False') return false
  if (NUMBER.test(text)) return Number(text.replaceAll('_', ''))
  return TEXT.exec(text)?.[2] ?? null
}

export function readKnobs(source: string): ScriptKnobs {
  const code = blank(source)
  const knobs = new Map<string, ScriptKnob>()
  const fixed = new Set<string>()

  for (const call of code.matchAll(
    /\binput\s*\.\s*(int|float|bool|choice|source)\s*\(/g,
  )) {
    const read = readArgs(code, call.index + call[0].length - 1)
    if (!read) continue
    const order = INPUT_ARGS[call[1]]
    const given = new Map<string, Arg>()
    read.args.forEach((arg, index) => {
      const name = arg.name ?? order.at(index)
      if (name) given.set(name, arg)
    })
    const at = (name: string): KnobValue | null => {
      const arg = given.get(name)
      return arg ? readValue(source.slice(arg.from, arg.to)) : null
    }
    const key = at('key')
    const spot = given.get('default')
    if (typeof key !== 'string' || !spot) continue
    const id = inputKnob(key)
    const value = at('default')
    const kind =
      call[1] === 'int' || call[1] === 'float' || call[1] === 'bool'
        ? call[1]
        : 'text'
    const wanted =
      kind === 'bool' ? 'boolean' : kind === 'text' ? 'string' : 'number'
    if (value === null || typeof value !== wanted) {
      fixed.add(id)
      continue
    }
    const number = (name: string) => {
      const read_ = at(name)
      return typeof read_ === 'number' ? read_ : undefined
    }
    knobs.set(id, {
      id,
      kind,
      value,
      from: spot.from,
      to: spot.to,
      min: number('min'),
      max: number('max'),
      step: number('step'),
    })
  }

  const strategy = findStrategy(code)
  for (const arg of strategy?.args ?? []) {
    const name = arg.name as StrategyKey | null
    if (!name || (name !== 'allow_short' && !(name in STRATEGY_NUMBERS))) {
      continue
    }
    const id = strategyKnob(name)
    const text = source.slice(arg.from, arg.to)
    const value = readValue(text)
    if (name === 'allow_short') {
      if (typeof value !== 'boolean') fixed.add(id)
      else
        knobs.set(id, { id, kind: 'bool', value, from: arg.from, to: arg.to })
    } else if (typeof value === 'number') {
      const rule = STRATEGY_NUMBERS[name]
      knobs.set(id, { id, ...rule, value, from: arg.from, to: arg.to })
    } else if (text !== 'None') {
      fixed.add(id)
    }
  }
  return { knobs, fixed, strategy: strategy !== null }
}

function findStrategy(code: string) {
  const call = /(?<![\w.])strategy\s*\(/.exec(code)
  return call ? readArgs(code, call.index + call[0].length - 1) : null
}

/** A number the way Python code writes it: `0.035`, `3.0`, `10`. */
export function writeNumber(value: number, kind: 'int' | 'float'): string {
  if (kind === 'int') return String(Math.round(value))
  // Through eight decimals, so 0.1 + 0.2 is written as 0.3.
  const text = value.toFixed(8).replace(/0+$/, '')
  return text.endsWith('.') ? `${text}0` : text
}

function writeValue(value: KnobValue, kind: ScriptKnob['kind']): string {
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (typeof value === 'string') return `'${value.replace(/['\\\n]/g, '')}'`
  return writeNumber(value, kind === 'int' ? 'int' : 'float')
}

/**
 * The edit that gives a knob a new value, or null when the source has nowhere
 * to put it. A strategy setting the script does not name yet is added as its
 * last argument, on a line of its own if the others have one.
 */
export function knobChange(
  source: string,
  id: string,
  value: KnobValue,
): SourceChange | null {
  const { knobs, fixed } = readKnobs(source)
  const knob = knobs.get(id)
  if (knob) {
    const insert = writeValue(value, knob.kind)
    // `'close'` and `"close"` are the same thing: leave the author's quotes.
    if (knob.value === value) return null
    return { from: knob.from, to: knob.to, insert }
  }
  const name = id.startsWith('strategy:') ? id.slice(9) : null
  if (!name || fixed.has(id)) return null
  const code = blank(source)
  const call = findStrategy(code)
  if (!call) return null
  const rule =
    name in STRATEGY_NUMBERS ? STRATEGY_NUMBERS[name as StrategyNumber] : null
  const text = writeValue(value, rule?.kind ?? 'bool')

  // `stop_loss=None` is written out, and None is not a value to drag.
  const none = call.args.find((arg) => arg.name === name)
  if (none) return { from: none.from, to: none.to, insert: text }

  const last = call.args.at(-1)
  if (!last) return null
  const comma = /^\s*,/.exec(code.slice(last.to, call.close))
  const at = last.to + (comma?.[0].length ?? 0)
  const line = source.slice(source.lastIndexOf('\n', last.to - 1) + 1, last.to)
  const indent = /^\s*/.exec(line)?.[0] ?? ''
  const own = code.slice(last.to, call.close).includes('\n')
  if (!own) {
    return { from: at, to: at, insert: `${comma ? '' : ','} ${name}=${text}` }
  }
  // A comment behind the last argument is about that argument: go under it.
  const end = source.indexOf('\n', at)
  const rest = source.slice(at, end)
  return {
    from: at,
    to: end,
    insert: `${comma ? '' : ','}${rest}\n${indent}${name}=${text},`,
  }
}

export function applyChange(source: string, change: SourceChange): string {
  return source.slice(0, change.from) + change.insert + source.slice(change.to)
}

/** What a strategy setting is when the code does not name it. */
const UNSET: Partial<Record<string, KnobValue>> = {
  [strategyKnob('stop_loss')]: 0,
  [strategyKnob('take_profit')]: 0,
  [strategyKnob('trailing_stop')]: 0,
  [strategyKnob('max_bars')]: 0,
  [strategyKnob('position_size')]: 1,
}

/**
 * `source` with every number the way `saved` has it. Everything else that was
 * written since stays. The same text comes back when no number moved.
 */
export function numbersBack(source: string, saved: string): string {
  const before = readKnobs(saved).knobs
  let text = source
  for (const { id, value } of readKnobs(source).knobs.values()) {
    const back = before.get(id)?.value ?? UNSET[id]
    if (back === undefined || back === value) continue
    if (typeof back !== typeof value) continue
    const change = knobChange(text, id, back)
    if (change) text = applyChange(text, change)
  }
  return text
}

/** The source with every number that can be dragged taken out of it. */
function withoutNumbers(source: string, { knobs }: ScriptKnobs): string {
  const spots = [...knobs.values()].sort((a, b) => a.from - b.from)
  let text = ''
  let at = 0
  for (const { id, from, to } of spots) {
    text += `${source.slice(at, from)}<${id}>`
    at = to
  }
  return text + source.slice(at)
}

/**
 * Whether `source` is still the code that `ran`, whatever its numbers are now.
 * A picture follows its numbers by itself. Anything else needs another run.
 */
export function onlyNumbersMoved(source: string, ran: string): boolean {
  if (source === ran) return true
  const now = readKnobs(source)
  // A strategy's setting that was dragged for the first time is a new argument.
  let before = ran
  let then = readKnobs(before)
  for (const { id, value } of now.knobs.values()) {
    if (then.knobs.has(id) || !id.startsWith('strategy:')) continue
    const change = knobChange(before, id, value)
    if (!change) return false
    before = applyChange(before, change)
    then = readKnobs(before)
  }
  return withoutNumbers(source, now) === withoutNumbers(before, then)
}

/** `value` moved by whole steps and kept inside the knob's range. */
export function stepKnob(
  knob: Pick<ScriptKnob, 'kind' | 'min' | 'max' | 'step'>,
  value: number,
  steps: number,
): number {
  const step = knob.step ?? (knob.kind === 'int' ? 1 : 0.1)
  const moved = Number((value + steps * step).toFixed(8))
  return Math.min(knob.max ?? Infinity, Math.max(knob.min ?? -Infinity, moved))
}

/** What the code says now, over what the last run was told. */
export function strategyWithKnobs(
  spec: CustomIndicatorStrategySpec,
  { knobs }: ScriptKnobs,
): CustomIndicatorStrategySpec {
  const number = (key: StrategyNumber) => {
    const value = knobs.get(strategyKnob(key))?.value
    return typeof value === 'number' ? value : undefined
  }
  const short = knobs.get(strategyKnob('allow_short'))?.value
  const risk = {
    stopLoss: number('stop_loss') ?? spec.risk?.stopLoss,
    takeProfit: number('take_profit') ?? spec.risk?.takeProfit,
    trailingStop: number('trailing_stop') ?? spec.risk?.trailingStop,
    maxBars: number('max_bars') ?? spec.risk?.maxBars,
  }
  const set = Object.fromEntries(
    Object.entries(risk).filter(([, value]) => value !== undefined),
  )
  return {
    initialCapital: number('initial_capital') ?? spec.initialCapital,
    positionSize: number('position_size') ?? spec.positionSize,
    fee: number('fee') ?? spec.fee,
    slippage: number('slippage') ?? spec.slippage,
    allowShort: typeof short === 'boolean' ? short : spec.allowShort,
    ...(Object.keys(set).length > 0 ? { risk: set } : {}),
  }
}

/** The declared inputs with the defaults the code has now. */
export function inputsWithKnobs(
  inputs: CustomIndicatorMeta['inputs'],
  { knobs }: ScriptKnobs,
): CustomIndicatorMeta['inputs'] {
  return inputs.map((input) => {
    const value = knobs.get(inputKnob(input.key))?.value
    return value === undefined || typeof value !== typeof input.default
      ? input
      : ({ ...input, default: value } as typeof input)
  })
}

/**
 * The last run's description of a script, brought up to date with numbers
 * changed since. Saves a run after every drag: nothing else about a script can
 * change by changing a value.
 */
export function metaWithKnobs(
  meta: CustomIndicatorMeta,
  read: ScriptKnobs,
): CustomIndicatorMeta {
  return {
    ...meta,
    inputs: inputsWithKnobs(meta.inputs, read),
    ...(meta.strategy
      ? { strategy: strategyWithKnobs(meta.strategy, read) }
      : {}),
  }
}
