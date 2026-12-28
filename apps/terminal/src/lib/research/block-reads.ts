// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the blocks of a draft still need before they can be drawn: the year of
 * whatever they name that trades here, and more years of the subject.
 *
 * A report is drawn while it is being written and once more when it is whole,
 * so each chart is read once and kept for as long as the report takes.
 */
import { YEAR, readVenueBars, readYears } from './evidence'
import { FROM_YEARS } from './shapes'
import { baseOf } from './subject'
import type { AskInstrument, ResearchAsk } from './ask'
import type { DraftBlock } from './draft'
import type { Evidence } from './evidence'
import type { Around } from './figures'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'
import type { CopilotCandle } from '@/lib/copilot/tool-deps'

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

/** Everything the blocks name, the ones that say what it is to them first. */
function namedIn(
  blocks: ReadonlyArray<DraftBlock>,
  known: ReadonlyArray<Around>,
) {
  const named = new Map<string, { name: string; side?: Around['side'] }>()
  const add = (symbol: string, name: string, side?: Around['side']) => {
    const bare = symbol.trim().toUpperCase()
    const taken = known.some((one) => one.symbol.toUpperCase() === bare)
    if (bare && !taken && !named.has(bare)) named.set(bare, { name, side })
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
): BlockReads {
  const { about } = ask
  const known = readAlready(ask, evidence)
  const bars = new Map<string, Promise<Array<CopilotCandle>>>()
  let years: Promise<Array<CopilotCandle>> | null = null

  const barsOf = (symbol: string, { market, id }: AskInstrument['ref']) => {
    const read = bars.get(symbol) ?? readVenueBars(deps, market, id, '1d', YEAR)
    bars.set(symbol, read)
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
        namedIn(blocks, known).map(async ([symbol, { name, side }]) => {
          const ref = neighbour(ask, symbol)
          const candles = ref ? await barsOf(symbol, ref) : []
          return ref && candles.length > 1
            ? [
                {
                  instrument: { ref, name },
                  symbol,
                  candles,
                  side,
                  named: !side,
                },
              ]
            : []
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
