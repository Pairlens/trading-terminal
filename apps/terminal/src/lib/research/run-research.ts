// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One report, from the first read to the finished blocks.
 *
 * 1. What the terminal knows (gather.ts), and at the same time a first round
 *    of searches (searches.ts). No model yet.
 * 2. A model looks at that and goes after what is missing (look-further.ts).
 *    It is the only one that reads what strangers wrote as it comes in, so it
 *    has nothing about the user and nothing to act with.
 * 3. Another request writes it, without any tool (write-prompt.ts). It sends
 *    one JSON document (draft.ts), and follow-draft.ts shows the report while
 *    that comes in.
 * 4. The terminal makes the report of it (build-report.ts): it draws the
 *    charts, checks every address and quote, and leaves out what does not hold.
 *
 * Any of it can come up empty. A report needs something to go on, a chart or a
 * page, and says what it did not have. All of it runs here, on the AI the user
 * connected: the plugins supply a model and a search and nothing else.
 */
import { streamText } from 'ai'

import { RECIPES, readsPricesOnly } from './ask'
import { blockReads } from './block-reads'
import { buildReport, priceNow } from './build-report'
import { depthOf } from './depth'
import { readDraft } from './draft'
import { writtenAs } from './evidence'
import { followDraft } from './follow-draft'
import { addTokens, gatherFor, searchTokens } from './gather'
import { settleGoodUntil } from './good-until'
import { keepKnownLinks } from './known-links'
import { lookFurther, titleOfThought } from './look-further'
import { firstSearches, pageAllowed, withoutSites } from './searches'
import { Library, parseWebSearchResponse } from './web'
import {
  CHECK_IT,
  TRY_AGAIN,
  buildPlainInstructions,
  buildWriterInstructions,
  buildWriterPrompt,
} from './write-prompt'
import type { AiEffort } from '@pairlens/shared/ai-models'
import type {
  InferenceMessage,
  InferenceStreamEvent,
  WebSearchResult,
} from '@pairlens/shared/plugin-types'
import type { PluginContext, PluginInstance } from '@pairlens/plugin-system'
import type { LanguageModel, ModelMessage } from 'ai'
import type { ResearchAsk } from './ask'
import type { ReportDraft } from './draft'
import type { Evidence, Fact } from './evidence'
import type { DraftFollower, LiveDraft } from './follow-draft'
import type { Findings, LookEvent, ResearchNote } from './look-further'
import type { GoodUntil, ReportBody, ResearchReport } from './report'
import type { WriterOptions } from './write-prompt'
import type { AiChoice } from '@/lib/ai/ai-choice'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'
import { resolveWebSearch } from '@/lib/ai/web-search'

/** What it is doing, for whoever waits. */
export type ResearchStep = 'reading' | 'following' | 'writing'

export type ResearchEvent =
  | { kind: 'step'; step: ResearchStep }
  /** What the terminal had, as soon as it is there. */
  | { kind: 'evidence'; evidence: Evidence }
  | LookEvent
  /** The report as far as it is written. Null: it starts all over. */
  | { kind: 'draft'; draft: LiveDraft | null }

/**
 * What is worth keeping when it stops halfway: pages that were searched for
 * and read, which cost something. What the terminal knows is read again, and
 * is newer then.
 */
export type KeptMaterial = {
  pages: Array<WebSearchResult>
  facts: Array<Fact>
  noted?: Array<ResearchNote>
  notes: string
  tokens?: Evidence['tokens']
  searched?: Array<string>
  /** The second round is done, so it goes on with the writing. */
  looked: boolean
}

export type RunResearchOptions = {
  deps: AssistantDeps
  ask: ResearchAsk
  ai: AiChoice
  /** The language of the report, by its English name. */
  language?: string
  /** Their own note about how they trade, from Settings. */
  howITrade?: string
  previous?: WriterOptions['previous']
  kept?: KeptMaterial | null
  /** What they thought of while it was working. */
  added?: () => ReadonlyArray<string>
  onEvent?: (event: ResearchEvent) => void
  onKept?: (kept: KeptMaterial) => void
  /** Ends the reading and writes with what there is. */
  enough?: AbortSignal
  /** Ends all of it. */
  abortSignal?: AbortSignal
}

export type FinishedResearch = {
  name: string
  report: ResearchReport
  good: GoodUntil
}

/** What has just cost something, so a reload should not lose it. */
const KEPT_AT: ReadonlySet<ResearchEvent['kind']> = new Set([
  'found',
  'opened',
  'note',
])

export class NothingToGoOnError extends Error {}

const NOTHING_FOUND: Findings = { noted: [], notes: '', facts: [] }

export async function runResearch({
  deps,
  ask,
  ai,
  language,
  howITrade,
  previous,
  kept,
  added = () => [],
  onEvent,
  onKept,
  enough,
  abortSignal,
}: RunResearchOptions): Promise<FinishedResearch> {
  const stopIfAsked = () => {
    if (abortSignal?.aborted) throw new Error('Aborted')
  }
  const tellFound = (pages: Array<WebSearchResult>) => {
    if (pages.length > 0) onEvent?.({ kind: 'found', pages })
  }
  const depth = depthOf(ai.effort, ask)
  const search = readsPricesOnly(ask)
    ? null
    : resolveWebSearch(deps.pluginManager, ai)

  // ── Reading ──
  onEvent?.({ kind: 'step', step: 'reading' })
  const gathering = gatherFor(deps, ask, {
    signal: abortSignal,
    onBars: (bars) => onEvent?.({ kind: 'bars', bars }),
  })
  // A token or an event is only an address until somebody says its name.
  const name =
    ask.about.kind === 'topic'
      ? ask.about.words
      : ask.about.kind === 'group'
        ? ask.about.name
        : (writtenAs(ask.about.ref) ?? (await gathering).evidence.name)
  const library = new Library(pageAllowed(ask, name))
  if (kept) {
    library.restore(kept.pages)
    onEvent?.({ kind: 'found', pages: kept.pages })
    kept.noted?.forEach((note) => onEvent?.({ kind: 'note', note }))
  }
  const first = kept || !search ? null : firstSearches(ask, name)
  const lines = first?.search_queries?.map(withoutSites) ?? []
  lines.forEach((words) => onEvent?.({ kind: 'search', words }))
  const [{ evidence, tools }] = await Promise.all([
    gathering.then((gathered) => {
      onEvent?.({ kind: 'evidence', evidence: gathered.evidence })
      return gathered
    }),
    first
      ? search
          ?.run(first, abortSignal)
          .catch((error: unknown) => {
            console.warn('[research] the first searches failed:', error)
          })
          .then((answer) => {
            // Told at once: the terminal may still be reading for a while.
            tellFound(library.add(parseWebSearchResponse(answer)))
            lines.forEach((words) => onEvent?.({ kind: 'searched', words }))
          })
      : undefined,
  ])
  // The news in the terminal is the terminal's, wherever else it may read.
  if (ask.where === 'terminal') library.restore(evidence.news)
  else tellFound(library.add(evidence.news))
  if (kept?.tokens) {
    evidence.tokens = addTokens(evidence.tokens ?? [], kept.tokens)
    evidence.searched = kept.searched
  }
  stopIfAsked()

  // Awaited: the bundled providers load their AI SDK on first use rather
  // than at boot, so the model arrives a promise the first time round.
  const model = (await ai.provider.getLanguageModel?.('research', {
    model: ai.model.id || undefined,
  })) as LanguageModel | null | undefined

  // ── Following it up ──
  let findings: Findings = kept
    ? { noted: kept.noted ?? [], notes: kept.notes, facts: kept.facts }
    : NOTHING_FOUND
  /** What this round has said so far, for when it is cut off. */
  let saying: Array<ResearchNote> = []
  const keep = (looked: boolean) =>
    onKept?.({
      pages: library.all(),
      facts: findings.facts,
      noted: [...findings.noted, ...saying],
      notes: findings.notes,
      tokens: evidence.tokens,
      searched: evidence.searched,
      looked,
    })
  keep(kept?.looked ?? false)

  if (model && !RECIPES[ask.question].chartOnly) {
    let answered = kept?.looked ? added().length : -1
    // Once, and again when they asked for more after it had finished.
    for (let round = 0; round < 3 && added().length > answered; round++) {
      if (enough?.aborted) break
      onEvent?.({ kind: 'step', step: 'following' })
      answered = added().length
      const more = await lookFurther({
        model,
        effort: ai.effort,
        depth,
        ask,
        evidence,
        library,
        language,
        tools,
        search,
        findTokens:
          ask.question === 'coins'
            ? async (word) => {
                const tokens = await searchTokens(deps, word)
                evidence.tokens = addTokens(evidence.tokens ?? [], tokens)
                evidence.searched = [
                  ...new Set([...(evidence.searched ?? []), word]),
                ]
                return tokens
              }
            : undefined,
        added,
        onEvent: (event) => {
          onEvent?.(event)
          if (event.kind === 'note') saying = [...saying, event.note]
          if (KEPT_AT.has(event.kind)) keep(false)
        },
        signal: either(enough, abortSignal),
      })
      saying = []
      findings = {
        noted: [...findings.noted, ...more.noted],
        notes: [findings.notes, more.notes].filter(Boolean).join('\n'),
        facts: [...findings.facts, ...more.facts],
      }
      stopIfAsked()
    }
    keep(true)
  }

  // Only now: what the first searches did not find, a model may have.
  if (
    evidence.facts.length + findings.facts.length + library.size === 0 &&
    !evidence.tokens?.length
  )
    throw new NothingToGoOnError(`Nothing could be read about ${name}.`)

  // ── Writing ──
  onEvent?.({ kind: 'step', step: 'writing' })
  const asked = withAdded(ask, added())
  const writer: Writer = async (instructions, messages, onText) => {
    const written = model
      ? await write(model, ai.effort, instructions, messages, {
          abortSignal,
          onText,
          onThought: (text) => onEvent?.({ kind: 'thought', text }),
        })
      : await writeThroughPlugin(ai.provider, instructions, messages, {
          context: deps.pluginManager.contextFor({ market: null }),
          abortSignal,
          onText,
        })
    if (!written.trim())
      throw new Error('The AI provider returned an empty report')
    return written
  }
  const prompt = buildWriterPrompt(asked, evidence, findings, library, {
    previous,
    stopped: enough?.aborted,
  })
  const reads = blockReads(deps, ask, evidence)
  const tell = (draft: LiveDraft | null) => onEvent?.({ kind: 'draft', draft })
  const follower = followDraft({ ask, evidence, library, reads, tell })
  let draft: ReportDraft | null
  try {
    draft = await writeDraft(
      writer,
      buildWriterInstructions(asked, evidence, {
        language,
        howITrade,
        previous,
      }),
      prompt,
      depth.checks,
      follower,
    )
  } finally {
    follower.end()
  }
  stopIfAsked()
  const now = Date.now()
  if (!draft) {
    tell(null)
    return {
      name: evidence.name,
      ...(await plainReport(writer, prompt, ask, evidence, library, {
        language,
        now,
      })),
    }
  }

  const drawn = await reads(draft.blocks)
  stopIfAsked()
  return {
    name: evidence.name,
    ...buildReport(draft, { ask, library, now, ...drawn }),
  }
}

/** What was added counts as part of the question from then on. */
function withAdded(
  ask: ResearchAsk,
  added: ReadonlyArray<string>,
): ResearchAsk {
  return added.length > 0
    ? { ...ask, words: [ask.words, ...added].filter(Boolean).join(' ') }
    : ask
}

function either(
  a: AbortSignal | undefined,
  b: AbortSignal | undefined,
): AbortSignal | undefined {
  if (!a || !b) return a ?? b
  const both = new AbortController()
  const abort = () => both.abort()
  for (const signal of [a, b])
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
  return both.signal
}

// ── Writing ──────────────────────────────────────────────────────────

type Writer = (
  instructions: string,
  messages: Array<ModelMessage & { content: string }>,
  /** All the text there is, again and again while it comes. */
  onText?: (text: string) => void,
) => Promise<string>

async function writeDraft(
  writer: Writer,
  instructions: string,
  prompt: string,
  checks: boolean,
  follower: DraftFollower,
): Promise<ReportDraft | null> {
  const asked = { role: 'user' as const, content: prompt }
  const answer = await writer(instructions, [asked], follower.see)
  const again = async (
    written: string,
    what: string,
    onText?: (text: string) => void,
  ) => {
    const content = await writer(
      instructions,
      [
        asked,
        { role: 'assistant', content: written },
        { role: 'user', content: what },
      ],
      onText,
    )
    return readDraft(content)
  }
  const draft = await readDraft(answer)
  if (!draft) {
    follower.forget()
    return again(answer, TRY_AGAIN, follower.see)
  }
  if (!checks) return draft
  // Read against the material once more. A worse answer does not replace it,
  // and what is there already stays where it is while that happens.
  await follower.settle()
  follower.checking()
  return (await again(answer, CHECK_IT)) ?? draft
}

/** For a model that can not hold a form: the same report as text. */
async function plainReport(
  writer: Writer,
  prompt: string,
  ask: ResearchAsk,
  evidence: Evidence,
  library: Library,
  { language, now }: { language?: string; now: number },
): Promise<{ report: ResearchReport; good: GoodUntil }> {
  const text = await writer(buildPlainInstructions(ask, { language }), [
    { role: 'user', content: prompt },
  ])
  const sources = library.sources()
  const [first = '', ...rest] = keepKnownLinks(text.trim(), sources).split('\n')
  const body: ReportBody = {
    headline: first.replace(/[*#_`]/g, '').trim(),
    summary: '',
    blocks: [],
    checks: [],
    dates: [],
    missing: [],
    next: [],
    price: priceNow(ask, evidence.charts),
    plain: rest.join('\n').trim(),
  }
  return {
    report: { ...body, sources, members: [] },
    good: settleGoodUntil(ask, {}, { now, numbersAt: evidence.numbersAt }),
  }
}

async function write(
  model: LanguageModel,
  effort: AiEffort | null,
  instructions: string,
  messages: Array<ModelMessage>,
  {
    abortSignal,
    onText,
    onThought,
  }: {
    abortSignal?: AbortSignal
    onText?: (text: string) => void
    onThought?: (title: string) => void
  },
): Promise<string> {
  // streamText does not throw a provider's error into the stream: it ends it
  // empty and hands the error to onError. Kept, so that a failed report says
  // why it failed.
  let failure: unknown = null
  const result = streamText({
    model,
    reasoning: effort ?? undefined,
    instructions,
    messages,
    abortSignal,
    onError: ({ error }) => {
      failure = error
    },
  })
  let report = ''
  let thinking = ''
  let title: string | null = null
  for await (const part of result.stream)
    if (part.type === 'text-delta') {
      report += part.text
      onText?.(report)
    } else if (part.type === 'reasoning-delta') {
      thinking += part.text
      const now = titleOfThought(thinking)
      if (now && now !== title) onThought?.(now)
      title = now
    }
  if (failure)
    throw failure instanceof Error ? failure : new Error(String(failure))
  return report
}

/** For an AI plugin from outside that offers no model, only answers. */
export function writeThroughPlugin(
  provider: PluginInstance,
  instructions: string,
  conversation: Array<ModelMessage & { content: string }>,
  {
    context,
    abortSignal,
    onText,
  }: {
    context: PluginContext
    abortSignal?: AbortSignal
    onText?: (text: string) => void
  },
): Promise<string> {
  const messages: Array<InferenceMessage> = [
    { role: 'system', content: instructions },
    ...conversation.map(({ role, content }) => ({
      role: role === 'assistant' ? ('assistant' as const) : ('user' as const),
      content,
    })),
  ]
  const request = {
    capability: 'ai:inference' as const,
    params: { messages },
    context,
  }
  const subscribe = provider.subscribe?.bind(provider)
  if (!subscribe)
    return provider
      .execute(request)
      .then((answer) => (answer as { content?: string } | null)?.content ?? '')

  return new Promise<string>((resolve, reject) => {
    let report = ''
    const unsubscribe = subscribe(request, (raw) => {
      const event = raw as InferenceStreamEvent
      if (event.type === 'text-delta') {
        report += event.text
        onText?.(report)
      } else if (event.type === 'finish') resolve(report)
      else if (event.type === 'error') reject(new Error(event.message))
    })
    abortSignal?.addEventListener('abort', () => {
      unsubscribe()
      reject(new Error('Aborted'))
    })
  })
}
