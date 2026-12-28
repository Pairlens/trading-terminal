// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the blocks of a draft still need before they can be drawn: the year of
 * whatever they name that trades here, and more years of the subject.
 *
 * A report is drawn while it is being written and once more when it is whole,
 * so each chart is read once and kept for as long as the report takes.
 */
import { goesBy } from './around'
import { YEAR, readVenueBars, readYears } from './evidence'
import { nameOf, placeNamed } from './named-place'
import { coinName } from './names'
import { FROM_YEARS } from './shapes'
import { baseOf } from './subject'
import type { AskInstrument, ResearchAsk } from './ask'
import type { DraftBlock } from './draft'
import type { Evidence } from './evidence'
import type { Around } from './around'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'
import type { CopilotCandle } from '@/lib/copilot/tool-deps'
import { surelyA } from '@/lib/market-ref/where-it-trades'

const MOST_AROUND = 14

/** A symbol of the same kind, on the same venue and against the same money. */
function neighbour(
  { about, question }: ResearchAsk,
  symbol: string,
): AskInstrument['ref'] | null {
  const bare = symbol.trim().toUpperCase()
  if (!/^[A-Z0-9.]{1,12}$/.test(bare)) return null
  // A subject has no venue. The companies that earn from it have the one that
  // stocks trade on here. A coin with those letters could be anything.
  if (about.kind === 'topic')
    return question === 'companies'
      ? { cls: 'stocks', market: 'alpaca', id: bare }
      : null
  const ref = about.kind === 'one' ? about.ref : about.members[0]?.ref
  if (!ref) return null
  if (ref.cls === 'stocks')
    return { cls: 'stocks', market: ref.market, id: bare }
  if (ref.cls === 'spot' || ref.cls === 'perp')
    return {
      cls: ref.cls,
      market: ref.market,
      id: [bare, ...ref.id.split('-').slice(1)].join('-'),
    }
  return null
}

/**
 * Where to read something that a drawing names, the likeliest first.
 *
 * It is one of the same kind, unless its letters can only be another one: BTC
 * under a report about a company is bitcoin, and not the fund that a broker
 * lists under it. An answer can name anything that trades here.
 */
function placesOf(
  deps: AssistantDeps,
  ask: ResearchAsk,
  symbol: string,
  anything: boolean,
): Array<AskInstrument['ref']> {
  const { about } = ask
  const own = neighbour(ask, symbol)
  const elsewhere = () => {
    const near = about.kind === 'one' ? about.ref.market : undefined
    const place = placeNamed(deps, symbol, near)
    return place ? [place] : []
  }
  if (own?.cls === 'stocks') return coinName(symbol) ? elsewhere() : [own]
  if (!anything) return own ? [own] : []
  return own && surelyA(symbol.toUpperCase()) !== 'stocks'
    ? [own, ...elsewhere().filter(({ cls }) => cls !== 'stocks')]
    : elsewhere()
}

/** What was read without anybody naming it. */
function readAlready(
  { about }: ResearchAsk,
  { others = [], charts = [] }: Evidence,
): Array<Around> {
  const known: Array<Around> = others.map(({ instrument, candles }) => ({
    instrument,
    symbol: baseOf(instrument.ref),
    candles,
  }))
  const own = charts.find(({ frame }) => frame === '1d')
  if (own && about.kind === 'one')
    known.unshift({
      instrument: about,
      symbol: baseOf(about.ref),
      candles: own.candles,
      side: 'own',
    })
  return known
}

/** The letters on a drawing. A token on a chain has them in its name. */
function tickerOf(ref: AskInstrument['ref'], name: string): string {
  if (ref.cls === 'spot' || ref.cls === 'perp' || ref.cls === 'stocks')
    return baseOf(ref)
  return /\(([^()]+)\)$/.exec(name)?.[1] ?? name
}

/** Everything the blocks name, the ones that say what it is to them first. */
function namedIn(
  blocks: ReadonlyArray<DraftBlock>,
  known: ReadonlyArray<Around>,
) {
  const named = new Map<string, { name: string; side?: Around['side'] }>()
  const add = (written: string, name: string, side?: Around['side']) => {
    const symbol = written.trim()
    const taken =
      known.some((one) => goesBy(one, symbol)) ||
      [...named.keys()].some(
        (one) => one.toUpperCase() === symbol.toUpperCase(),
      )
    if (symbol && !taken) named.set(symbol, { name, side })
  }
  for (const block of blocks)
    if (block.kind === 'flow') {
      block.payers.forEach(({ symbol, name }) => add(symbol, name, 'payer'))
      block.suppliers.forEach(({ symbol, name }) =>
        add(symbol, name, 'supplier'),
      )
    }
  for (const block of blocks)
    if (
      block.kind === 'moves' ||
      block.kind === 'versus' ||
      block.kind === 'matrix'
    )
      block.symbols.forEach((symbol) => add(symbol, symbol))
    else if (block.kind === 'tiles')
      block.parts.forEach(({ symbol, name }) => add(symbol, name))
  return [...named].slice(0, MOST_AROUND)
}

export type BlockReads = (
  blocks: ReadonlyArray<DraftBlock>,
) => Promise<{ around: Array<Around>; evidence: Evidence }>

/**
 * The venue itself is asked, never whoever answers for it: another coin with
 * the same letters would put a move in the report that never happened.
 */
export function blockReads(
  deps: AssistantDeps,
  ask: ResearchAsk,
  evidence: Evidence,
  /** Whatever trades here can be named, and not only what is like it. */
  { anything = false }: { anything?: boolean } = {},
): BlockReads {
  const { about } = ask
  const known = readAlready(ask, evidence)
  const found = new Map<
    string,
    Promise<Omit<Around, 'side' | 'named'> | null>
  >()
  let years: Promise<Array<CopilotCandle>> | null = null

  const find = async (written: string) => {
    for (const ref of placesOf(deps, ask, written, anything)) {
      const candles = await readVenueBars(deps, ref.market, ref.id, '1d', YEAR)
      if (candles.length < 2) continue
      const name = anything ? await nameOf(deps, ref) : written.toUpperCase()
      return {
        instrument: { ref, name },
        symbol: tickerOf(ref, name),
        written,
        candles,
      }
    }
    return null
  }
  const lookUp = (written: string) => {
    const key = written.toUpperCase()
    const read = found.get(key) ?? find(written)
    found.set(key, read)
    return read
  }

  return async (blocks) => {
    const longer =
      about.kind === 'one' &&
      !evidence.years &&
      blocks.some(({ kind }) => FROM_YEARS.has(kind))
    if (longer) years ??= readYears(deps, about.ref)
    const [read, long] = await Promise.all([
      Promise.all(
        namedIn(blocks, known).map(async ([written, { name, side }]) => {
          const one = await lookUp(written)
          if (!one) return []
          const { instrument } = one
          return [
            {
              ...one,
              // A block that knows its name says it better than a list does.
              instrument:
                name === written ? instrument : { ...instrument, name },
              side,
              named: !side,
            },
          ]
        }),
      ),
      longer ? years : null,
    ])
    return {
      around: [...known, ...read.flat()],
      evidence: long?.length ? { ...evidence, years: long } : evidence,
    }
  }
}
