// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the assistant remembers between conversations.
 *
 * Three kinds: a rule somebody trades by, how they like their answers, and an
 * idea in play, which belongs to one instrument and has a price that proves it
 * wrong. Everything in here was said or typed by the user, and kept because
 * they tapped yes.
 *
 * Like the notes (lib/ai/trader-notes.ts) this is text for the model and for
 * the user's own list. No code that checks, sizes or approves an order may
 * read it, and nothing here may ask for income, savings or how much risk
 * somebody can take.
 */
import {
  TIMEFRAMES,
  TIMEFRAME_TO_MS,
  isTimeframe,
} from '@pairlens/shared/timeframe'
import { parseMarketRef } from '@pairlens/shared/market-ref'
import type { Timeframe } from '@pairlens/shared/types'

export const MEMORY_KEY = 'assistant.memory'

/** One sentence. A longer thought belongs in the notes. */
export const MEMORY_TEXT_LIMIT = 140

/** All of it goes along with a question, so it has to stay a short list. */
export const MEMORY_COUNT_LIMIT = 60

/** An idea nobody renews is over: a month-old plan is not a plan. */
export const IDEA_LIFE_MS = 30 * 24 * 60 * 60_000

/** How long a forgotten one is remembered as gone, for the other devices. */
const GONE_LIFE_MS = 90 * 24 * 60 * 60_000
const DECLINED_LIMIT = 100
const WITHOUT_LIMIT = 50

export type MemoryKind = 'rule' | 'answer' | 'idea'

/** The place in a conversation where the user said it. */
export type MemorySource = {
  conversationId: string
  messageId: string
}

type MemoryBase = {
  id: string
  text: string
  /** The question card it was kept from, or null when typed into the list. */
  ask: string | null
  source: MemorySource | null
  createdAt: number
  updatedAt: number
}

/** The limits of the terminal that a rule can say in other words. */
export const LIMIT_KINDS = ['daily_loss_percent', 'trades_per_day'] as const

export type RuleLimit = { kind: (typeof LIMIT_KINDS)[number]; value: number }

export type TextMemory = MemoryBase & {
  kind: 'rule' | 'answer'
  /**
   * Whether the rule became a real limit too. `reminds` is somebody who was
   * asked and wanted the words only; null is somebody who was not asked.
   * The limit itself lives in the risk settings, and this never sets it.
   */
  limit: RuleLimit | 'reminds' | null
}

/**
 * Waiting for its price, on, or proven wrong. An idea that somebody already
 * has a position on starts out on.
 */
export type IdeaState = 'waiting' | 'on' | 'wrong'

export type Idea = {
  /** `spot:bitget:SOL-USDT`, the instrument it was said about. */
  ref: string
  symbol: string
  side: 'long' | 'short'
  /** The price that turns it on, or null when it is on already. */
  startsAt: { price: number; when: 'above' | 'below' } | null
  /** A close beyond this proves it wrong: below for a long, above for a short. */
  wrongAt: number
  /** Whose closes count. */
  timeframe: Timeframe
  until: number
  /** Tell the user when either price is reached. */
  tell: boolean
}

export type IdeaMemory = MemoryBase & {
  kind: 'idea'
  idea: Idea
  state: IdeaState
  /** The close that brought it there. */
  turned: { at: number; close: number } | null
  /** Candles that closed up to here have been looked at. */
  checkedTo: number
  /** It turned, they wanted to hear of it, and have not seen it yet. */
  news: boolean
}

export type Memory = TextMemory | IdeaMemory

export type AssistantMemory = {
  on: boolean
  items: Array<Memory>
  /**
   * Cards that are done with. The ones answered with no keep what they asked,
   * so it is not asked again.
   */
  declined: Array<{ ask: string; words: string }>
  /** Forgotten ones, so that another device does not bring them back. */
  gone: Array<{ id: string; at: number }>
  /** Conversations that were started without any of it. */
  without: Array<string>
}

export const NO_MEMORY: AssistantMemory = {
  on: true,
  items: [],
  declined: [],
  gone: [],
  without: [],
}

// ── Reading what was stored ──────────────────────────────────────────

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isPrice = (value: unknown): value is number =>
  isNumber(value) && value > 0

const listOf = (value: unknown): Array<Record<string, unknown>> =>
  Array.isArray(value)
    ? value.filter((entry) => typeof entry === 'object' && entry !== null)
    : []

/**
 * An idea that makes sense, or null. The two prices have to be on the right
 * sides of each other, or it would be proven wrong the moment it starts.
 */
export function readIdea(value: unknown): Idea | null {
  const raw = (value ?? {}) as Partial<Idea>
  const { ref, symbol, side, startsAt, wrongAt, timeframe, until, tell } = raw
  if (typeof ref !== 'string' || !parseMarketRef(ref)) return null
  if (side !== 'long' && side !== 'short') return null
  if (!isPrice(wrongAt) || !isTimeframe(timeframe) || !isNumber(until))
    return null
  if (startsAt) {
    const { price, when } = startsAt
    if (!isPrice(price) || (when !== 'above' && when !== 'below')) return null
    if (side === 'long' ? price <= wrongAt : price >= wrongAt) return null
  }
  return {
    ref,
    symbol: typeof symbol === 'string' ? symbol.slice(0, 24) : '',
    side,
    startsAt: startsAt ? { price: startsAt.price, when: startsAt.when } : null,
    wrongAt,
    timeframe,
    until,
    tell: tell === true,
  }
}

export function readLimit(value: unknown): RuleLimit | null {
  const { kind, value: at } = (value ?? {}) as Partial<RuleLimit>
  const known = LIMIT_KINDS.find((one) => one === kind)
  return known && isPrice(at) ? { kind: known, value: at } : null
}

function readItem(raw: Record<string, unknown>): Memory | null {
  const { id, kind, createdAt, updatedAt, ask } = raw
  if (typeof id !== 'string' || !id || !isNumber(createdAt)) return null
  const text = cleanText(raw['text'])
  if (!text) return null
  const source = raw['source'] as Partial<MemorySource> | null | undefined
  const base: MemoryBase = {
    id,
    text,
    ask: typeof ask === 'string' ? ask : null,
    source:
      typeof source?.conversationId === 'string' &&
      typeof source.messageId === 'string'
        ? {
            conversationId: source.conversationId,
            messageId: source.messageId,
          }
        : null,
    createdAt,
    updatedAt: isNumber(updatedAt) ? updatedAt : createdAt,
  }
  if (kind === 'rule' || kind === 'answer') {
    const limit = raw['limit'] === 'reminds' ? 'reminds' : null
    return { ...base, kind, limit: limit ?? readLimit(raw['limit']) }
  }
  if (kind !== 'idea') return null
  const idea = readIdea(raw['idea'])
  if (!idea) return null
  const turned = raw['turned'] as Partial<{ at: number; close: number }> | null
  const state = raw['state']
  return {
    ...base,
    kind,
    idea,
    state:
      state === 'on' || state === 'wrong'
        ? state
        : idea.startsAt
          ? 'waiting'
          : 'on',
    turned:
      isNumber(turned?.at) && isNumber(turned.close)
        ? { at: turned.at, close: turned.close }
        : null,
    checkedTo: isNumber(raw['checkedTo']) ? raw['checkedTo'] : createdAt,
    news: raw['news'] === true,
  }
}

/** What was stored, made safe to use: another version or device wrote it. */
export function readMemory(stored: unknown): AssistantMemory {
  const raw = (stored ?? {}) as Partial<Record<keyof AssistantMemory, unknown>>
  const seen = new Set<string>()
  const items: Array<Memory> = []
  for (const entry of listOf(raw.items)) {
    const item = readItem(entry)
    if (!item || seen.has(item.id)) continue
    seen.add(item.id)
    items.push(item)
  }
  return {
    on: raw.on !== false,
    items: items.slice(0, MEMORY_COUNT_LIMIT),
    declined: listOf(raw.declined).flatMap(({ ask, words }) =>
      typeof ask === 'string' && typeof words === 'string'
        ? [{ ask, words }]
        : [],
    ),
    gone: listOf(raw.gone).flatMap(({ id, at }) =>
      typeof id === 'string' && isNumber(at) ? [{ id, at }] : [],
    ),
    without: Array.isArray(raw.without)
      ? raw.without.filter((id) => typeof id === 'string')
      : [],
  }
}

/** One line of at most a sentence, or null when there is nothing in it. */
export function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const line = value.replace(/\s+/g, ' ').trim()
  return line ? Array.from(line).slice(0, MEMORY_TEXT_LIMIT).join('') : null
}

/** Two sentences that say the same thing, give or take case and dots. */
export function sameWords(a: string, b: string): boolean {
  return bareWords(a) === bareWords(b)
}

export function bareWords(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}%]+/gu, ' ')
    .trim()
}

// ── Changing it ──────────────────────────────────────────────────────
//
// Each takes the memory and answers the next one. Nothing here reads the
// clock or the storage, so the same steps give the same list everywhere.

/** Short enough for a model to copy without a mistake. */
export function newMemoryId(
  { items, gone }: AssistantMemory,
  random: () => number = Math.random,
): string {
  const taken = new Set([...items, ...gone].map(({ id }) => id))
  for (;;) {
    const id = `m${Math.floor(random() * 36 ** 4)
      .toString(36)
      .padStart(4, '0')}`
    if (!taken.has(id)) return id
  }
}

export type NewMemory = {
  text: string
  ask?: string | null
  source?: MemorySource | null
} & ({ kind: 'rule' | 'answer' } | { kind: 'idea'; idea: Idea })

/**
 * Keep something. With `replaces` it takes that one's place, id and all, so a
 * conversation that names the old one finds the new. Answers the same memory
 * when it does not fit any more or makes no sense.
 */
export function keep(
  memory: AssistantMemory,
  entry: NewMemory,
  now: number,
  replaces?: string,
  random?: () => number,
): AssistantMemory {
  const text = cleanText(entry.text)
  if (!text) return memory
  const old = memory.items.find(({ id }) => id === replaces)
  if (!old && memory.items.length >= MEMORY_COUNT_LIMIT) return memory
  const base: MemoryBase = {
    id: old?.id ?? newMemoryId(memory, random),
    text,
    ask: entry.ask ?? null,
    source: entry.source ?? null,
    createdAt: now,
    updatedAt: now,
  }
  let next: Memory
  if (entry.kind === 'idea') {
    const idea = readIdea(entry.idea)
    if (!idea) return memory
    next = {
      ...base,
      kind: 'idea',
      idea,
      state: idea.startsAt ? 'waiting' : 'on',
      turned: null,
      checkedTo: now,
      news: false,
    }
  } else next = { ...base, kind: entry.kind, limit: null }
  return {
    ...memory,
    declined: settled(memory.declined, old),
    items: old
      ? memory.items.map((item) => (item === old ? next : item))
      : [...memory.items, next],
  }
}

/** The card something was kept from says nothing more once it is gone. */
function settled(
  declined: AssistantMemory['declined'],
  ...items: ReadonlyArray<Memory | undefined>
): AssistantMemory['declined'] {
  const done = items.flatMap((item) =>
    item?.ask ? [{ ask: item.ask, words: '' }] : [],
  )
  return done.length > 0
    ? [...declined, ...done].slice(-DECLINED_LIMIT)
    : declined
}

export function forget(
  memory: AssistantMemory,
  ids: ReadonlyArray<string>,
  now: number,
): AssistantMemory {
  const leaving = memory.items.filter(({ id }) => ids.includes(id))
  if (leaving.length === 0) return memory
  return {
    ...memory,
    items: memory.items.filter((item) => !leaving.includes(item)),
    declined: settled(memory.declined, ...leaving),
    gone: [
      ...memory.gone.filter(({ at }) => now - at < GONE_LIFE_MS),
      ...leaving.map(({ id }) => ({ id, at: now })),
    ],
  }
}

/**
 * Take back a yes: what was kept is gone, what it replaced is there again, and
 * the card asks once more.
 */
export function unkeep(
  memory: AssistantMemory,
  id: string,
  replaced: Memory | undefined,
  now: number,
): AssistantMemory {
  if (replaced) return restore(memory, replaced, now)
  const { declined } = memory
  return { ...forget(memory, [id], now), declined }
}

/**
 * Put back exactly what was there: Undo, right after keeping or forgetting.
 * `order` is the list as it was, so that it goes back to its own place.
 */
export function restore(
  memory: AssistantMemory,
  back: Memory | ReadonlyArray<Memory>,
  now: number,
  order: ReadonlyArray<string> = [],
): AssistantMemory {
  const returning = new Map(
    [back].flat().map((item) => [item.id, { ...item, updatedAt: now }]),
  )
  const items = new Map(memory.items.map((item) => [item.id, item]))
  for (const [id, item] of returning) items.set(id, item)
  const place = (id: string) => {
    const at = order.indexOf(id)
    return at < 0 ? Infinity : at
  }
  const asks = new Set([...returning.values()].map(({ ask }) => ask))
  return {
    ...memory,
    items: [...items.values()].sort((a, b) => {
      const [first, second] = [place(a.id), place(b.id)]
      return first === second ? 0 : first - second
    }),
    declined: memory.declined.filter(({ ask }) => !asks.has(ask)),
    gone: memory.gone.filter(({ id }) => !returning.has(id)),
  }
}

export function decline(
  memory: AssistantMemory,
  ask: string,
  words: string,
): AssistantMemory {
  return {
    ...memory,
    declined: [
      ...memory.declined.filter((entry) => entry.ask !== ask),
      { ask, words: bareWords(words) },
    ].slice(-DECLINED_LIMIT),
  }
}

/** What they said to "remind you, or stop you?". */
export function answerLimit(
  memory: AssistantMemory,
  id: string,
  limit: RuleLimit | 'reminds',
  now: number,
): AssistantMemory {
  return {
    ...memory,
    items: memory.items.map((item) =>
      item.id === id && item.kind !== 'idea'
        ? { ...item, limit, updatedAt: now }
        : item,
    ),
  }
}

/** Other words for the same thing. */
export function reword(
  memory: AssistantMemory,
  id: string,
  words: string,
  now: number,
): AssistantMemory {
  const text = cleanText(words)
  if (!text) return memory
  return {
    ...memory,
    items: memory.items.map((item) =>
      item.id === id && item.text !== text
        ? { ...item, text, updatedAt: now }
        : item,
    ),
  }
}

/** Give an idea another month. */
export function renew(
  memory: AssistantMemory,
  id: string,
  now: number,
): AssistantMemory {
  return changeIdea(memory, id, now, (item) => ({
    ...item,
    idea: { ...item.idea, until: now + IDEA_LIFE_MS },
  }))
}

export function changeIdea(
  memory: AssistantMemory,
  id: string,
  now: number,
  change: (item: IdeaMemory) => IdeaMemory,
): AssistantMemory {
  return {
    ...memory,
    items: memory.items.map((item) =>
      item.id === id && item.kind === 'idea'
        ? { ...change(item), updatedAt: now }
        : item,
    ),
  }
}

/** Other prices are another idea: it starts waiting again from here. */
export function reviseIdea(
  memory: AssistantMemory,
  id: string,
  idea: Idea,
  text: string,
  now: number,
): AssistantMemory {
  const next = readIdea(idea)
  if (!next) return memory
  return changeIdea(memory, id, now, (item) => ({
    ...item,
    text: cleanText(text) ?? item.text,
    idea: next,
    state: next.startsAt ? 'waiting' : 'on',
    turned: null,
    checkedTo: now,
    news: false,
  }))
}

/** They have seen what the price did. */
export function seen(
  memory: AssistantMemory,
  ids: ReadonlyArray<string>,
  now: number,
): AssistantMemory {
  if (!ideasIn(memory).some(({ id, news }) => news && ids.includes(id)))
    return memory
  return {
    ...memory,
    items: memory.items.map((item) =>
      item.kind === 'idea' && item.news && ids.includes(item.id)
        ? { ...item, news: false, updatedAt: now }
        : item,
    ),
  }
}

/** Start a conversation without any of it, or bring it in after all. */
export function setWithout(
  memory: AssistantMemory,
  conversationId: string,
  without: boolean,
): AssistantMemory {
  const others = memory.without.filter((id) => id !== conversationId)
  return {
    ...memory,
    without: without
      ? [...others, conversationId].slice(-WITHOUT_LIMIT)
      : others,
  }
}

// ── Asking it ────────────────────────────────────────────────────────

/** Does this conversation get to know any of it? */
export function isUsedIn(
  { on, without }: AssistantMemory,
  conversationId: string,
): boolean {
  return on && !without.includes(conversationId)
}

export function ideasIn({ items }: AssistantMemory): Array<IdeaMemory> {
  return items.filter((item) => item.kind === 'idea')
}

/** The last idea whose price was reached without them having seen it. */
export function newsIn(memory: AssistantMemory): IdeaMemory | null {
  if (!memory.on) return null
  const at = ({ turned }: IdeaMemory) => turned?.at ?? 0
  return ideasIn(memory)
    .filter(({ news }) => news)
    .reduce<IdeaMemory | null>(
      (last, item) => (last && at(last) >= at(item) ? last : item),
      null,
    )
}

/** Still worth looking at: neither proven wrong nor past its month. */
export function isInPlay({ state, idea }: IdeaMemory, now: number): boolean {
  return state !== 'wrong' && now < idea.until
}

/**
 * The sizes of bar an idea can wait for, out of what its venue has. Under a
 * quarter of an hour every wick is a close, and over a day the answer comes a
 * week late.
 */
export function ideaTimeframes(
  served: ReadonlyArray<string> = [],
): Array<Timeframe> {
  const length = (timeframe: Timeframe) => TIMEFRAME_TO_MS[timeframe]
  return (served.length > 0 ? served : TIMEFRAMES)
    .filter(isTimeframe)
    .filter(
      (one) => length(one) >= length('15m') && length(one) <= length('1d'),
    )
    .sort((a, b) => length(a) - length(b))
}

/** The one that is closest to the chart it was said over. */
export function ideaTimeframe(
  chart: string | null | undefined,
  served?: ReadonlyArray<string>,
): Timeframe {
  const usable = ideaTimeframes(served)
  const wanted = TIMEFRAME_TO_MS[isTimeframe(chart) ? chart : '4h']
  return (
    usable.find((one) => TIMEFRAME_TO_MS[one] >= wanted) ??
    usable.at(-1) ??
    '1d'
  )
}

/**
 * One memory out of two devices, the newer copy second. The later change to
 * each line wins, and what was forgotten on either stays forgotten unless it
 * was kept again since. The newer copy comes back as it is when the older one
 * has nothing to add.
 */
export function mergeMemory(older: unknown, newer: unknown): AssistantMemory {
  const from = readMemory(older)
  const into = readMemory(newer)
  const gone = new Map(into.gone.map(({ id, at }) => [id, at]))
  for (const { id, at } of from.gone)
    gone.set(id, Math.max(at, gone.get(id) ?? 0))
  const items = new Map(into.items.map((item) => [item.id, item]))
  for (const item of from.items)
    if (item.updatedAt > (items.get(item.id)?.updatedAt ?? 0))
      items.set(item.id, item)
  const declined = new Map(into.declined.map((entry) => [entry.ask, entry]))
  for (const entry of from.declined)
    if (!declined.has(entry.ask)) declined.set(entry.ask, entry)
  return {
    on: into.on,
    items: [...items.values()]
      .filter(({ id, updatedAt }) => updatedAt > (gone.get(id) ?? 0))
      .slice(0, MEMORY_COUNT_LIMIT),
    declined: [...declined.values()].slice(0, DECLINED_LIMIT),
    gone: [...gone].map(([id, at]) => ({ id, at })),
    without: [...new Set([...into.without, ...from.without])].slice(
      0,
      WITHOUT_LIMIT,
    ),
  }
}
