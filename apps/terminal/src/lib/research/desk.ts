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
import { answerFollowUp } from './follow-up'
import { useAnswersLive, useResearchLive } from './live'
import { NothingToGoOnError, runResearch } from './run-research'
import type { ResearchAsk } from './ask'
import type { FollowUp, OutOfDate, ReportAi, ResearchFailure } from './report'
import type { ResearchEntry } from '@/stores/research-store'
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
  /** A question about a report has its answer, and nobody is looking. */
  onAnswered?: (entry: ResearchEntry) => void
}

let host: Host | null = null
const runs = new Map<string, Run>()

const newId = (letter = 'r') =>
  `${letter}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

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
  for (const one of answers.values()) if (one.report === id) one.stop.abort()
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

// ── Questions about a report ─────────────────────────────────────────

/** The answers being written, or next in line for it. */
const answers = new Map<string, { report: string; stop: AbortController }>()
/** One after the other for each report: the next may lean on the last. */
const lines = new Map<string, Promise<void>>()
/** The report somebody has in front of them, in this window. */
let onScreen: string | null = null

export function setOnScreen(id: string | null): void {
  onScreen = id
}

/**
 * Asks something about a report. The answer is written into the report, by
 * the AI that is picked on the page, and goes on wherever they are by then.
 */
export function askFollowUp(
  id: string,
  words: string,
  at?: number,
): FollowUp | null {
  const question = words.trim()
  const entry = researchEntry(id)
  if (!question || entry?.status !== 'done') return null
  const choice = researchAi()
  const one: FollowUp = {
    id: newId('q'),
    question,
    ...(at === undefined ? {} : { at }),
    askedAt: Date.now(),
    status: choice ? 'working' : 'waiting',
    ai: choice ? describeAi(choice) : null,
    pieces: [],
    sources: [],
    members: [],
  }
  useResearchStore.getState().follow(id, (asked) => [...asked, one])
  track('research_follow_up_asked', {
    question: entry.ask.question,
    of: at === undefined ? 'report' : 'block',
  })
  if (choice) lineUp(id, one.id, choice)
  return one
}

/** Once more, with whoever is picked now. */
export function askFollowUpAgain(id: string, answer: string): boolean {
  const choice = researchAi()
  if (!choice || answers.has(answer)) return false
  changeAnswer(id, answer, {
    status: 'working',
    ai: describeAi(choice),
    failure: undefined,
  })
  lineUp(id, answer, choice)
  return true
}

export function dropFollowUp(id: string, answer: string): void {
  answers.get(answer)?.stop.abort()
  useResearchStore
    .getState()
    .follow(id, (asked) => asked.filter((one) => one.id !== answer))
}

const changeAnswer = (
  id: string,
  answer: string,
  step: Partial<FollowUp>,
): void =>
  useResearchStore
    .getState()
    .follow(id, (asked) =>
      asked.map((one) => (one.id === answer ? { ...one, ...step } : one)),
    )

function lineUp(id: string, answer: string, ai: AiChoice): void {
  const stop = new AbortController()
  answers.set(answer, { report: id, stop })
  useAnswersLive.getState().tell(answer, {})
  const before = lines.get(id) ?? Promise.resolve()
  const mine = before.then(() =>
    alone(answer, () => reply(id, answer, ai, stop.signal)).finally(() => {
      answers.delete(answer)
      useAnswersLive.getState().tell(answer, null)
      if (lines.get(id) === mine) lines.delete(id)
    }),
  )
  lines.set(id, mine)
}

async function reply(
  id: string,
  answer: string,
  ai: AiChoice,
  signal: AbortSignal,
): Promise<void> {
  const entry = researchEntry(id)
  const report = useResearchStore.getState().open(id)
  const one = report?.asked?.find((asked) => asked.id === answer)
  if (!host || !entry || !report || !one || signal.aborted) return
  const { tell } = useAnswersLive.getState()
  /** What it is reading in the terminal, often several things at once. */
  const reads: Array<{ tool: string; of: string }> = []
  const looked = { read: 0, search: 0 }
  const began = Date.now()
  const ended = (outcome: 'success' | 'error', pieces = 0) =>
    track('research_follow_up_answered', {
      outcome,
      question: entry.ask.question,
      drawings: pieces,
      terminal_reads: looked.read,
      web_searches: looked.search,
      duration_ms: Date.now() - began,
    })
  try {
    const answered = await answerFollowUp({
      deps: host.deps(),
      key: id,
      ask: entry.ask,
      report,
      question: one.question,
      at: one.at,
      ai,
      // What it said stays there until it says something else.
      onText: (text) =>
        tell(answer, text ? { text, writing: true } : { writing: false }),
      onEvent: (event) => {
        if (event.kind === 'read' || event.kind === 'search')
          looked[event.kind]++
        if (event.kind === 'search')
          tell(answer, { searching: event.words, reading: null })
        else if (event.kind === 'open') tell(answer, { reading: event.url })
        else if (event.kind === 'read' || event.kind === 'had') {
          const { tool, of } = event
          const at = reads.findIndex((r) => r.tool === tool && r.of === of)
          if (event.kind === 'read') reads.push({ tool, of })
          else if (at !== -1) reads.splice(at, 1)
          tell(answer, { looking: reads.at(-1) ?? null })
        } else tell(answer, { searching: null, reading: null })
      },
      signal,
    })
    if (signal.aborted) return
    const at = Date.now()
    changeAnswer(id, answer, { ...answered, status: 'done', finishedAt: at })
    ended(
      'success',
      answered.pieces.filter(({ kind }) => kind !== 'words').length,
    )
    // Whoever has the report open sees it there.
    if (onScreen === id) return
    useResearchStore.getState().change(id, () => ({
      answered: { id: answer, question: one.question, at },
    }))
    const told = researchEntry(id)
    if (told) host?.onAnswered?.(told)
  } catch (error) {
    if (signal.aborted) return
    console.warn('[research] a question could not be answered:', error)
    changeAnswer(id, answer, { status: 'failed', failure: failureOf(error) })
    ended('error')
  }
}

/** What was being answered when the terminal was closed says that it stopped. */
export async function settleFollowUps(id: string): Promise<void> {
  const open = (useResearchStore.getState().open(id)?.asked ?? []).filter(
    (one) => one.status === 'working' && !answers.has(one.id),
  )
  if (open.length === 0) return
  const held = await heldLocks()
  for (const { id: answer } of open)
    if (!answers.has(answer) && !held.has(lockOf(answer)))
      changeAnswer(id, answer, {
        status: 'failed',
        failure: { kind: 'interrupted' },
      })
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

/** False right after a start: a question waits then, whoever is connected. */
export const deskIsOpen = (): boolean => host !== null

/** What any window of the terminal is working on. */
async function heldLocks(): Promise<Set<string | undefined>> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks
  return new Set(((await locks?.query())?.held ?? []).map(({ name }) => name))
}

async function pickUp(): Promise<void> {
  const held = await heldLocks()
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
  const { items, reports } = useResearchStore.getState()
  for (const { id, status } of items)
    if (status === 'waiting') goOnWith(id, choice)
  // Asked in this window, so its report is open in it.
  for (const [id, { asked = [] }] of Object.entries(reports))
    for (const { id: answer, status } of asked)
      if (status === 'waiting') askFollowUpAgain(id, answer)
}
