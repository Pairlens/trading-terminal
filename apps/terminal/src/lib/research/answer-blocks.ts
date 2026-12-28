// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The drawings of an answer.
 *
 * A report draws what it is about. A question goes anywhere, so a drawing
 * under it says whose prices it shows, and is made the way a report about that
 * one would make it: from what the terminal reads for it, on an exchange that
 * has it. A comparison holds exactly what it names.
 */
import { goesBy } from './around'
import { blockReads } from './block-reads'
import { buildBlock, membersOf } from './build-report'
import { buildReadingTools, gatherEvidence } from './evidence'
import { commonName, placeNamed } from './named-place'
import { FROM_PRICES } from './shapes'
import { baseOf } from './subject'
import type { Around } from './around'
import type { AskInstrument, ResearchAsk } from './ask'
import type { BlockReads } from './block-reads'
import type { DraftBlock } from './draft'
import type { Evidence } from './evidence'
import type { ReportBlock, Whose } from './report'
import type { ResearchSubject } from './subject'
import type { Library } from './web'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'
import { venuesHere } from '@/lib/copilot/read-target'

type Options = {
  deps: AssistantDeps
  /** What the report asked. */
  ask: ResearchAsk
  library: Library
  /** What the terminal knows about that. Only asked for when it is drawn. */
  readEvidence: () => Promise<Evidence>
}

/** Something to draw from: what it is about, and what was read of it. */
type Ground = { ask: ResearchAsk; reads: BlockReads; whose?: Whose }

/** Nothing to look up: every figure in it came with the block. */
const NO_READS: BlockReads = async () => ({
  around: [],
  evidence: { name: '', facts: [], news: [] },
})

const isBy = (one: AskInstrument, written: string) =>
  goesBy({ instrument: one, symbol: baseOf(one.ref) }, written)

/** The bars of something else, as a report about it would have them. */
async function evidenceOf(
  deps: AssistantDeps,
  subject: ResearchSubject,
): Promise<{ subject: ResearchSubject; evidence: Evidence }> {
  const tools = buildReadingTools({
    ...deps,
    getFocus: () => ({}),
    getChart: () => null,
  })
  const read = (one: ResearchSubject) =>
    gatherEvidence(deps, tools, one, { pricesOnly: true })
  const evidence = await read(subject)
  if (subject.cls !== 'prediction' || evidence.charts?.length)
    return { subject, evidence }
  // An event has outcomes, and what has a price of its own is one of those.
  const outcome = { ...subject, leg: subject.id }
  return { subject: outcome, evidence: await read(outcome) }
}

/** Only what it names. One name alone is held against what the report is about. */
function compared(
  around: Array<Around>,
  symbols: ReadonlyArray<string>,
): Array<Around> {
  if (symbols.length === 0) return around
  return around.filter(
    (one) =>
      symbols.some((symbol) => goesBy(one, symbol)) ||
      (symbols.length === 1 && one.side === 'own'),
  )
}

export async function drawAnswer(
  drafts: ReadonlyArray<DraftBlock>,
  { deps, ask, library, readEvidence }: Options,
): Promise<{
  /** One for each draft. Null where there was nothing to draw it with. */
  blocks: Array<ReportBlock | null>
  members: Array<AskInstrument>
}> {
  const now = Date.now()
  const { about } = ask
  const mine: ReadonlyArray<AskInstrument> =
    about.kind === 'one' ? [about] : about.kind === 'group' ? about.members : []

  const groundOf = async (named: string): Promise<Ground | null> => {
    const place =
      mine.find((one) => isBy(one, named))?.ref ??
      placeNamed(deps, named, mine.at(0)?.ref.market)
    if (!place) return null
    const { subject, evidence } = await evidenceOf(deps, place)
    const name = commonName(subject) ?? evidence.name
    const venue = venuesHere(deps).find(({ value }) => value === subject.market)
    const its: ResearchAsk = {
      about: { kind: 'one', ref: subject, name },
      question: 'own',
      where: ask.where,
    }
    return {
      ask: its,
      reads: blockReads(deps, its, evidence, { anything: true }),
      whose: { ref: subject, name, on: venue?.label ?? subject.market },
    }
  }

  let own: Promise<Ground> | null = null
  const ofTheReport = () =>
    (own ??= readEvidence().then((evidence) => ({
      ask,
      reads: blockReads(deps, ask, evidence, { anything: true }),
    })))
  const others = new Map<string, Promise<Ground | null>>()

  const under = async (draft: DraftBlock): Promise<Ground | null> => {
    const named = 'of' in draft ? draft.of : undefined
    if (named && !(about.kind === 'one' && isBy(about, named))) {
      const read = others.get(named) ?? groundOf(named)
      others.set(named, read)
      const ground = await read
      // Who pays whom is out of a page, so it can be drawn of anybody.
      return !ground && draft.kind === 'flow'
        ? {
            ask: { ...ask, about: { kind: 'topic', words: named } },
            reads: NO_READS,
          }
        : ground
    }
    return FROM_PRICES.has(draft.kind)
      ? ofTheReport()
      : { ask, reads: NO_READS }
  }

  const members = new Map<string, AskInstrument>()
  const blocks = await Promise.all(
    drafts.map(async (draft) => {
      const ground = await under(draft)
      if (!ground) return null
      const { around, evidence } = await ground.reads([draft])
      const context = {
        ask: ground.ask,
        evidence,
        library,
        around: 'symbols' in draft ? compared(around, draft.symbols) : around,
        now,
      }
      const block = buildBlock(draft, context)
      if (!block) return null
      for (const one of membersOf(context))
        members.set(`${one.ref.cls}:${one.ref.market}:${one.ref.id}`, one)
      return ground.whose && block.kind !== 'flow'
        ? { ...block, of: ground.whose }
        : block
    }),
  )
  return { blocks, members: [...members.values()] }
}
