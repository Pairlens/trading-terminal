// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the model is told about the user's memory, and how it points back.
 *
 * It travels in front of a question, not in the system prompt: keeping
 * something halfway a conversation must not make a provider read all of it
 * again. See conversation-prefix.ts.
 */
import {
  isTokenAddress,
  isVenueBoundClass,
  parseMarketRef,
} from '@pairlens/shared/market-ref'
import { ideasIn, isInPlay } from './memory'
import type { AssistantMemory, IdeaMemory, Memory } from './memory'
import { noteBlock } from '@/lib/ai/trader-notes'

/** The element it travels in, named so that the prompt can explain it. */
export const MEMORY_TAG = 'remembered'

/** After the last one was forgotten: the list further up no longer counts. */
export const NOTHING_REMEMBERED = `<${MEMORY_TAG}>\nNothing any more.\n</${MEMORY_TAG}>`

/** An idea that just failed is still worth talking about for a while. */
const STILL_FRESH_MS = 7 * 24 * 60 * 60_000

const MEMORY_LINK = '#memory/'

/**
 * How an answer says that a sentence leaned on a memory: a link with nothing
 * in it, which the chat draws as a small mark.
 */
export const memoryMark = (id: string) => `[·](${MEMORY_LINK}${id})`

/** The memory a link in an answer points at, if it is that kind of link. */
export function memoryLinked(href: string | undefined): string | null {
  if (!href?.startsWith(MEMORY_LINK)) return null
  const id = href.slice(MEMORY_LINK.length)
  return /^m[a-z0-9]{4}$/.test(id) ? id : null
}

/**
 * The same coin, whoever lists it and against whichever dollar. A token, an
 * outcome and a collection are only themselves on their own chain or venue.
 */
export function sameInstrument(a: string, b: string): boolean {
  const [one, other] = [parseMarketRef(a), parseMarketRef(b)]
  if (!one || !other) return false
  if (isVenueBoundClass(one.cls) || isVenueBoundClass(other.cls))
    return one.market === other.market && tokenOf(one.id) === tokenOf(other.id)
  const stocks = [one, other].filter(({ cls }) => cls === 'stocks')
  return stocks.length !== 1 && baseOf(one.id) === baseOf(other.id)
}

const baseOf = (id: string) => id.split('-')[0]

/** A token without what it is priced in. Any other id is one name. */
const tokenOf = (id: string) => {
  const token = id.slice(0, id.lastIndexOf('-'))
  return isTokenAddress(token) ? token : id
}

/** The ideas about what is on screen, in play or only just proven wrong. */
export function ideasFor(
  memory: AssistantMemory,
  ref: string | null,
  now: number,
): Array<IdeaMemory> {
  if (!ref) return []
  return ideasIn(memory).filter(
    (item) => sameInstrument(item.idea.ref, ref) && isTalkedAbout(item, now),
  )
}

const isTalkedAbout = (item: IdeaMemory, now: number): boolean =>
  isInPlay(item, now) ||
  (item.turned !== null && now - item.turned.at < STILL_FRESH_MS)

const day = (at: number) => new Date(at).toISOString().slice(0, 10)

const KIND_NAMES: Record<Memory['kind'], string> = {
  rule: 'rule',
  answer: 'how to answer',
  idea: 'idea',
}

/** One memory in one line, for the model. */
export function memoryLine(item: Memory, now: number): string {
  const line = `- ${item.id} (${KIND_NAMES[item.kind]}, ${day(item.createdAt)}): ${item.text}`
  if (item.kind !== 'idea') return line
  const { idea, state, turned } = item
  const market = parseMarketRef(idea.ref)
  const facts = [
    `${idea.side} ${idea.symbol || market?.id} on ${market?.market} ${market?.id}`,
    idea.startsAt
      ? `starts on a ${idea.timeframe} close ${idea.startsAt.when} ${idea.startsAt.price}`
      : 'they already hold it',
    `proven wrong by a ${idea.timeframe} close ${idea.side === 'long' ? 'below' : 'above'} ${idea.wrongAt}`,
    state === 'wrong' && turned
      ? `WRONG since ${new Date(turned.at).toISOString()}, closed at ${turned.close}`
      : now >= idea.until
        ? 'ended, nobody renewed it'
        : state === 'on' && turned
          ? `ON since ${new Date(turned.at).toISOString()}, closed at ${turned.close}`
          : state === 'waiting'
            ? 'still waiting for its price'
            : null,
    `runs until ${day(idea.until)}`,
  ]
  return `${line} [${facts.filter((fact) => fact !== null).join('; ')}]`
}

/**
 * Everything worth knowing for a question asked over this screen, or null
 * when there is nothing. An idea about another coin is only counted: it is
 * noise here, and it can be read when the user asks about it.
 */
export function buildMemoryBlock(
  memory: AssistantMemory,
  ref: string | null,
  now: number,
): string | null {
  const here = ideasFor(memory, ref, now)
  const always = memory.items.filter(({ kind }) => kind !== 'idea')
  const elsewhere = ideasIn(memory).flatMap((item) =>
    isTalkedAbout(item, now) && !here.includes(item) ? [item.idea.symbol] : [],
  )
  const lines = [...always, ...here].map((item) => memoryLine(item, now))
  const others = [...new Set(elsewhere.filter(Boolean))]
  if (others.length > 0)
    lines.push(
      `- They also have ideas about ${others.join(', ')}. read_memory has them, if they ask.`,
    )
  return noteBlock(MEMORY_TAG, lines.join('\n'))
}
