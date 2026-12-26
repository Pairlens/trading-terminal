// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The one place that research is done, whoever asked for it.
 *
 * The page, the chat and a report that looks again by itself all start it
 * here, and all of them find it in the same list. It runs for as long as the
 * terminal is open, on the AI that was picked, two at a time. A reload or a
 * closed laptop does not lose it: it goes on from the pages it had read.
 *
 * It never starts anything by itself that costs something. An ask comes from
 * a person, and another look without one only where they turned that on.
 */
import { askKey } from './ask'
import { depthOf } from './depth'
import { useResearchLive } from './live'
import { NothingToGoOnError, runResearch } from './run-research'
import type { ResearchAsk } from './ask'
import type { OutOfDate, ReportAi } from './report'
import type { ResearchEntry, ResearchFailure } from '@/stores/research-store'
import type { AiChoice } from '@/lib/ai/ai-choice'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'
import { resolveAiChoice } from '@/lib/ai/ai-choice'
import { connectedAiProviders } from '@/lib/ai/preferred-provider'
import {
  classifyProviderError,
  providerErrorReason,
} from '@/lib/ai/provider-error'
import { storedTraderNotes } from '@/lib/ai/trader-notes'
import { track } from '@/lib/analytics-events'
import {
  keepMaterial,
  keptMaterial,
  researchEntry,
  useResearchStore,
} from '@/stores/research-store'

/** The AI of the research page, remembered apart from the chat's. */
export const RESEARCH_AI = 'research'

const AT_ONCE = 2
/** A reload picks a report up again this often. After that, somebody asks. */
const MOST_TRIES = 3
/** Nobody waits for a report from last week. */
const PICK_UP_WITHIN_MS = 12 * 3_600_000

export type StartOptions = {
  origin?: ResearchEntry['origin']
  /** Who writes it. Left out: whoever is picked on the page. */
  ai?: AiChoice | null
  /** The language it is written in, as a tag. */
  language: string
  /** The report it takes another look at. */
  previous?: string
  /** Without the note about how they trade. */
  withoutNotes?: boolean
}

type Run = {
  id: string
  ai: AiChoice
  withoutNotes: boolean
  stop: AbortController
  enough: AbortController
  running: boolean
}

type Host = {
  deps: () => AssistantDeps
  /** A report is there, or it is not coming. */
  onEnded: (entry: ResearchEntry) => void
}

let host: Host | null = null
const runs = new Map<string, Run>()

const newId = () =>
  `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

const describeAi = ({ provider, model, effort }: AiChoice): ReportAi => ({
  provider: provider.manifest.id,
  providerName: provider.manifest.name,
  model: model.id,
  modelName: model.name || provider.manifest.name,
  effort,
})

/** `es` as a model reads it: Spanish. */
export function languageName(tag: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(tag) ?? tag
  } catch {
    return tag
  }
}

/** The AI that wrote a report, when it is still connected. */
function sameAi(ai: ReportAi | null): AiChoice | null {
  if (!host || !ai) return null
  const provider = connectedAiProviders(host.deps().pluginManager).find(
    ({ manifest }) => manifest.id === ai.provider,
  )
  return provider
    ? {
        provider,
        model: { id: ai.model, name: ai.modelName },
        effort: ai.effort,
      }
    : null
}

/** Who would write a report that is asked for on the page. */
export function researchAi(): AiChoice | null {
  return host && resolveAiChoice(host.deps().pluginManager, RESEARCH_AI)
}

// ── Starting ─────────────────────────────────────────────────────────

/**
 * Begins a report and answers with its place in the list. Whether there is one
 * already is for the caller to look at first (`existingFor`), because what to
 * do about it is a question for the user.
 */
export function startResearch(
  ask: ResearchAsk,
  { origin = 'page', ai, language, previous, withoutNotes }: StartOptions,
): ResearchEntry {
  const before = previous ? researchEntry(previous) : undefined
  const choice =
    ai ??
    // By itself it stays with whoever wrote the one before it.
    (origin === 'again' ? sameAi(before?.ai ?? null) : null) ??
    researchAi()
  const entry: ResearchEntry = {
    id: newId(),
    ask,
    key: askKey(ask),
    status: choice ? 'working' : 'waiting',
    origin,
    language,
    askedAt: Date.now(),
    tries: 0,
    ai: choice ? describeAi(choice) : null,
    again: before?.again ?? false,
    ...(before ? { previous: before.id } : {}),
  }
  useResearchStore.getState().add(entry)
  track('research_started', {
    origin,
    about: ask.about.kind === 'one' ? ask.about.ref.cls : ask.about.kind,
    question: ask.question,
    reads: ask.where,
    asked: Boolean(ask.words),
    effort: choice?.effort ?? undefined,
  })
  if (choice) enqueue(entry.id, choice, withoutNotes)
  return entry
}

/** Goes on with one that stopped, or that had nobody to write it. */
export function goOnWith(id: string, ai?: AiChoice | null): boolean {
  const choice = ai ?? researchAi()
  const entry = researchEntry(id)
  if (!choice || !entry || entry.status === 'done' || runs.has(id)) return false
  useResearchStore.getState().change(id, () => ({
    status: 'working',
    ai: describeAi(choice),
    failure: undefined,
    tries: 0,
  }))
  enqueue(id, choice)
  return true
}

/** Another look at a report, whoever wants it. */
export function lookAgain(
  id: string,
  options: Omit<StartOptions, 'previous'>,
): ResearchEntry | null {
  const entry = researchEntry(id)
  if (!entry) return null
  return (
    (entry.next && researchEntry(entry.next)) ||
    startResearch(entry.ask, { ...options, previous: id })
  )
}

/**
 * A report has stopped being true. It is looked at again only where that was
 * turned on, because a look is the user's own AI at work. Null when nothing
 * was started, so that somebody tells them instead.
 */
export function onOutOfDate(
  entry: ResearchEntry,
  out: OutOfDate,
): ResearchEntry | null {
  const again = entry.again && researchAi() !== null
  track('research_out_of_date', { by: out.by, again })
  return again
    ? lookAgain(entry.id, { origin: 'again', language: entry.language })
    : null
}

function enqueue(id: string, ai: AiChoice, withoutNotes = false): void {
  const entry = researchEntry(id)
  if (!entry) return
  runs.set(id, {
    id,
    ai,
    withoutNotes,
    stop: new AbortController(),
    enough: new AbortController(),
    running: false,
  })
  useResearchLive.getState().start(id, depthOf(ai.effort, entry.ask).minutes)
  next()
}

function next(): void {
  const busy = [...runs.values()].filter(({ running }) => running).length
  const waiting = [...runs.values()].filter(({ running }) => !running)
  for (const run of waiting.slice(0, Math.max(0, AT_ONCE - busy))) {
    run.running = true
    void alone(run.id, () => work(run)).finally(() => {
      runs.delete(run.id)
      useResearchLive.getState().end(run.id)
      const entry = researchEntry(run.id)
      if (entry && !run.stop.signal.aborted) host?.onEnded(entry)
      next()
    })
  }
}

const lockOf = (id: string) => `pairlens:research:${id}`

/** Held while a window works on it, so that no other one picks it up. */
async function alone(id: string, job: () => Promise<void>): Promise<void> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks
  if (!locks) return job()
  await locks.request(lockOf(id), { ifAvailable: true }, (lock) =>
    lock ? job() : undefined,
  )
}

// ── Working ──────────────────────────────────────────────────────────

async function work({ id, ai, withoutNotes, stop, enough }: Run) {
  const entry = researchEntry(id)
  if (!host || !entry) return
  const { change, finish } = useResearchStore.getState()
  const live = useResearchLive.getState()
  live.begin(id)
  change(id, ({ tries }) => ({ tries: tries + 1 }))
  const began = Date.now()
  const { ask, previous } = entry
  const before = previous ? useResearchStore.getState().open(previous) : null
  const ended = (outcome: 'success' | 'error', sources: number) =>
    track('research_run_completed', {
      outcome,
      asset_class:
        ask.about.kind === 'one' ? ask.about.ref.cls : ask.about.kind,
      question: ask.question,
      sources,
      asked: Boolean(ask.words),
      duration_ms: Date.now() - began,
    })
  try {
    const { name, report, good } = await runResearch({
      deps: host.deps(),
      ask,
      ai,
      language: languageName(entry.language),
      howITrade: withoutNotes ? '' : storedTraderNotes().trade,
      previous: before ?? undefined,
      kept: keptMaterial(id),
      added: () => researchEntry(id)?.added ?? [],
      onEvent: (event) => live.see(id, event, ask),
      onKept: (material) => keepMaterial(id, material),
      enough: enough.signal,
      abortSignal: stop.signal,
    })
    if (stop.signal.aborted) return
    const now = Date.now()
    finish(id, report, {
      ask: withName(ask, name),
      headline: report.headline,
      summary: report.summary,
      pages: report.sources.length,
      price: report.price,
      good,
      checkedTo: now,
      finishedAt: now,
    })
    ended('success', report.sources.length)
  } catch (error) {
    if (stop.signal.aborted) return
    console.warn('[research] a report could not be finished:', error)
    change(id, () => ({ status: 'failed', failure: failureOf(error) }))
    ended('error', 0)
  }
}

/** A token is an address until somebody has looked it up. */
function withName(ask: ResearchAsk, name: string): ResearchAsk {
  const { about } = ask
  return about.kind === 'one' && about.name === about.ref.id && name
    ? { ...ask, about: { ...about, name } }
    : ask
}

function failureOf(error: unknown): ResearchFailure {
  return error instanceof NothingToGoOnError
    ? { kind: 'nothing' }
    : {
        kind: classifyProviderError(error),
        reason: providerErrorReason(error) ?? undefined,
      }
}

// ── While it works ───────────────────────────────────────────────────

/** Enough read: it writes with what it has. */
export function stopReading(id: string): void {
  runs.get(id)?.enough.abort()
}

export const isWorkingHere = (id: string): boolean => runs.has(id)

/** Throws it away, finished or not. */
export function forgetResearch(id: string): void {
  runs.get(id)?.stop.abort()
  useResearchStore.getState().remove(id)
}

export function askMore(id: string, words: string): void {
  const more = words.trim()
  if (more)
    useResearchStore
      .getState()
      .change(id, ({ added = [] }) => ({ added: [...added, more] }))
}

export function askLess(id: string, words: string): void {
  useResearchStore.getState().change(id, ({ added = [] }) => ({
    added: added.filter((one) => one !== words),
  }))
}

// ── With the terminal ────────────────────────────────────────────────

/**
 * The terminal is up: from here on it can work. What was at work when it was
 * closed goes on, unless that was long ago or it has failed at it before.
 */
export function openDesk(terminal: Host): () => void {
  host = terminal
  void pickUp()
  return () => {
    if (host === terminal) host = null
  }
}

async function pickUp(): Promise<void> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks
  const held = new Set(
    ((await locks?.query())?.held ?? []).map(({ name }) => name),
  )
  for (const entry of useResearchStore.getState().items) {
    const { id, status, askedAt, tries, ai } = entry
    if (status !== 'working' || runs.has(id) || held.has(lockOf(id))) continue
    const choice = sameAi(ai)
    if (
      choice &&
      tries < MOST_TRIES &&
      Date.now() - askedAt < PICK_UP_WITHIN_MS
    )
      enqueue(id, choice)
    else
      useResearchStore.getState().change(id, () => ({
        status: 'failed',
        failure: { kind: 'interrupted' },
      }))
  }
}

/** An AI is there now: the questions that waited for one can go. */
export function answerWaiting(): void {
  const choice = researchAi()
  if (!choice) return
  for (const { id, status } of useResearchStore.getState().items)
    if (status === 'waiting') goOnWith(id, choice)
}
