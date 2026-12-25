// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── Remembering ──────────────────────────────────────────────────────
//
// `remember` keeps nothing. It checks what the model proposes and answers
// with a question the user sees as a card; only their tap writes it down.
// The check that matters is the quote: it has to be in something the user
// typed, so that a page the model has read can not put a word in their
// mouth. See lib/assistant-memory/own-words.ts.

import { getToolName, isToolUIPart, tool } from 'ai'
import { z } from 'zod'
import {
  formatMarketRef,
  normalizeInstrumentId,
  parseMarketRef,
} from '@pairlens/shared/market-ref'
import type { MarketRef } from '@pairlens/shared/market-ref'
import type { UIMessage } from 'ai'
import type { AssistantDeps } from './tool-deps'
import type {
  Idea,
  MemoryKind,
  MemorySource,
} from '@/lib/assistant-memory/memory'
import type { OwnWords } from '@/lib/assistant-memory/own-words'
import {
  IDEA_LIFE_MS,
  MEMORY_COUNT_LIMIT,
  MEMORY_TEXT_LIMIT,
  bareWords,
  cleanText,
  forget,
  ideaTimeframe,
  readIdea,
  sameWords,
} from '@/lib/assistant-memory/memory'
import {
  findOwnWords,
  isTypedByUser,
  looksLikeSecret,
  saysNumber,
  textOfMessage,
} from '@/lib/assistant-memory/own-words'
import { memoryLine } from '@/lib/assistant-memory/memory-block'
import { timeframeSchema } from '@/lib/copilot/tool-deps'
import { track } from '@/lib/analytics-events'
import {
  storedMemory,
  useAssistantMemoryStore,
} from '@/stores/assistant-memory-store'

export const REMEMBER = 'remember'

export const MEMORY_TOOL_NAMES = [REMEMBER, 'read_memory', 'forget'] as const

/** A real limit that says the same as a rule. Only a tap may set it. */
export const LIMIT_KINDS = [
  'daily_loss_percent',
  'daily_loss_amount',
  'trades_per_day',
  'position_amount',
] as const

export type RuleLimit = { kind: (typeof LIMIT_KINDS)[number]; value: number }

/** What the card asks. Saved with the conversation, so it is small. */
export type MemoryQuestion = {
  kind: MemoryKind
  text: string
  source: MemorySource & Pick<OwnWords, 'start' | 'end'>
  /** The memory it would take the place of. */
  replaces: string | null
  idea: Idea | null
  /** Prices the user did not say: the assistant worked them out. */
  workedOut: Array<number>
  limit: RuleLimit | null
}

export type RememberOutput = { ask: MemoryQuestion } | { notAsked: string }

/** The question a `remember` call put to the user, or null when it did not. */
export function readMemoryQuestion(output: unknown): MemoryQuestion | null {
  const ask = (output as { ask?: Partial<MemoryQuestion> } | null | undefined)
    ?.ask
  if (!ask || !ask.source || !cleanText(ask.text)) return null
  if (ask.kind !== 'rule' && ask.kind !== 'answer' && ask.kind !== 'idea')
    return null
  const idea = readIdea(ask.idea)
  if (ask.kind === 'idea' && !idea) return null
  return { ...(ask as MemoryQuestion), idea }
}

const rememberSchema = z.object({
  kind: z
    .enum(['rule', 'answer', 'idea'])
    .describe(
      'rule: how they trade, always. answer: how they like your answers. idea: a trade they are watching or holding, on one instrument.',
    ),
  text: z
    .string()
    .max(MEMORY_TEXT_LIMIT)
    .describe(
      'What to remember, in their language and as close to their words as it can be. One short sentence that makes sense on its own in a month: "Never risk more than 1% on a trade".',
    ),
  quote: z
    .string()
    .describe(
      'The words of theirs it comes from, copied exactly from one of their messages. It is looked up; a paraphrase is refused.',
    ),
  replaces: z
    .string()
    .nullish()
    .describe('The id of a memory this changes, when they changed their mind.'),
  idea: z
    .object({
      side: z.enum(['long', 'short']),
      starts_at: z
        .number()
        .positive()
        .nullish()
        .describe(
          'The price they wait for. Leave out when they hold it already.',
        ),
      starts_when: z
        .enum(['above', 'below'])
        .nullish()
        .describe('Which side of that price turns it on.'),
      wrong_at: z
        .number()
        .positive()
        .describe('The price that proves them wrong. Never make one up.'),
      timeframe: timeframeSchema
        .nullish()
        .describe('Whose closes count. Leave out for the one on their chart.'),
      market: z.string().nullish(),
      pair: z
        .string()
        .nullish()
        .describe('Leave out for the instrument on screen.'),
      symbol: z.string().nullish().describe('What people call it: SOL.'),
    })
    .nullish()
    .describe(
      'Only for an idea, and only when they named the price that proves it wrong or asked you to find it.',
    ),
  limit: z
    .object({ kind: z.enum(LIMIT_KINDS), value: z.number().positive() })
    .nullish()
    .describe(
      'Only for a rule with a number that is a limit for the whole day or for every order. Risk per trade is not one of them.',
    ),
})

type RememberInput = z.infer<typeof rememberSchema>

/** The instrument in the address, which every instrument page has. */
export function refOnScreen({
  registry,
}: Pick<AssistantDeps, 'registry'>): MarketRef | null {
  for (const { surfaceId, detail } of registry.getContexts()) {
    if (surfaceId !== 'route' || !detail) continue
    const { assetClass, venue, instrument } = detail
    if (typeof venue !== 'string' || typeof instrument !== 'string') continue
    return parseMarketRef(`${String(assetClass)}:${venue}:${instrument}`)
  }
  return null
}

/** The instrument an idea is about: the one named, or the one on screen. */
function ideaRef(
  deps: MemoryDeps,
  { market, pair }: NonNullable<RememberInput['idea']>,
): MarketRef | null {
  const screen = refOnScreen(deps)
  const focus = deps.getFocus()
  const id = pair ?? screen?.id ?? focus.pair
  const venue = (market ?? screen?.market ?? focus.market)?.toLowerCase()
  if (!id || !venue) return null
  // The page is the only thing that says spot or perp, token or stock.
  const cls = screen?.market === venue ? screen.cls : 'spot'
  return { cls, market: venue, id: normalizeInstrumentId(cls, id) }
}

/** Every number written in a sentence, for checking them one by one. */
const numbersIn = (text: string) =>
  [...text.matchAll(/\d+(?:[.,]\d+)*/g)].map(([digits]) => digits)

const refuse = (notAsked: string): RememberOutput => ({ notAsked })

const NOT_THEIR_WORDS =
  'The user never typed that, so it can not become a memory. Copy their own words exactly, or leave it.'

export type MemoryDeps = Pick<
  AssistantDeps,
  'registry' | 'getFocus' | 'getMarketData'
> & {
  conversationId: string
  /** The conversation as it stands, with the question being answered. */
  messages: ReadonlyArray<UIMessage>
}

/** What `remember` checks. Apart from the tool, so it can be read as a list. */
export function askToRemember(
  input: RememberInput,
  deps: MemoryDeps,
  now: number,
): RememberOutput {
  const memory = storedMemory()
  const text = cleanText(input.text)
  if (!text) return refuse('There is nothing in it.')
  if (looksLikeSecret(text) || looksLikeSecret(input.quote))
    return refuse(
      'That looks like a key, a password or an address. Those are never kept here.',
    )
  const words = findOwnWords(deps.messages, input.quote)
  if (!words) return refuse(NOT_THEIR_WORDS)

  // The same words again, after they answered: they answered.
  const asked = deps.messages.flatMap(questionsIn)
  if (
    asked.some(
      ({ source }) =>
        source.messageId === words.messageId &&
        source.start < words.end &&
        words.start < source.end,
    )
  )
    return refuse('You asked them about these words already.')
  const old = memory.items.find(({ id }) => id === input.replaces)
  if (input.replaces && !old)
    return refuse(`There is no memory ${input.replaces}. See read_memory.`)
  if (memory.items.some((item) => item !== old && sameWords(item.text, text)))
    return refuse('It is remembered already.')
  if (memory.declined.some((entry) => entry.words === bareWords(text)))
    return refuse('They were asked this before and said no.')
  if (!old && memory.items.length >= MEMORY_COUNT_LIMIT)
    return refuse(
      `The list is full at ${MEMORY_COUNT_LIMIT}. They can forget some of it in Settings, Assistant.`,
    )

  const typed = deps.messages
    .filter(isTypedByUser)
    .map(textOfMessage)
    .join('\n')
  let idea: Idea | null = null
  let workedOut: Array<number> = []
  if (input.kind === 'idea') {
    if (!input.idea)
      return refuse('An idea needs a side and the price that proves it wrong.')
    const ref = ideaRef(deps, input.idea)
    if (!ref) return refuse('Say which market and pair the idea is about.')
    const { side, starts_at: price, wrong_at: wrongAt } = input.idea
    idea = readIdea({
      ref: formatMarketRef(ref),
      symbol: input.idea.symbol ?? ref.id.split('-')[0],
      side,
      startsAt: price
        ? {
            price,
            when:
              input.idea.starts_when ?? (side === 'long' ? 'above' : 'below'),
          }
        : null,
      wrongAt,
      timeframe: ideaTimeframe(
        input.idea.timeframe ?? deps.getFocus().timeframe,
        deps.getMarketData()?.getTimeframes(ref.market),
      ),
      until: now + IDEA_LIFE_MS,
      tell: true,
    })
    if (!idea)
      return refuse(
        'Those prices do not fit together. A long is proven wrong below the price it starts at, a short above it.',
      )
    workedOut = [price, wrongAt].filter(
      (value) => typeof value === 'number' && !saysNumber(typed, value),
    ) as Array<number>
  }

  // A number that nobody typed is the assistant's own, and has to say so.
  const strange = numbersIn(text).filter(
    (digits) =>
      !saysNumber(typed, Number(digits.replaceAll(',', ''))) &&
      !saysNumber(digits, workedOut[0] ?? NaN) &&
      !saysNumber(digits, workedOut[1] ?? NaN),
  )
  if (strange.length > 0)
    return refuse(`They never said ${strange.join(' or ')}. Use their numbers.`)

  const limit =
    input.kind === 'rule' &&
    input.limit &&
    saysNumber(input.quote, input.limit.value)
      ? input.limit
      : null
  return {
    ask: {
      kind: input.kind,
      text,
      source: { conversationId: deps.conversationId, ...words },
      replaces: old?.id ?? null,
      idea,
      workedOut,
      limit,
    },
  }
}

/** The questions an answer has already put to the user. */
function questionsIn({ parts }: UIMessage): Array<MemoryQuestion> {
  return parts.flatMap((part) => {
    if (part.type !== `tool-${REMEMBER}` || !('output' in part)) return []
    return readMemoryQuestion(part.output) ?? []
  })
}

export function buildMemoryTools(deps: MemoryDeps) {
  const last = deps.messages.at(-1)
  // One card under an answer. Picked up after another card, it is still that
  // answer.
  let asked = last?.role === 'assistant' && questionsIn(last).length > 0

  return {
    [REMEMBER]: tool({
      description:
        'Ask the user whether to remember something they said, for every conversation from now on. They see a card and decide; nothing is kept until they tap yes. At most once per answer, after the answer itself.',
      inputSchema: rememberSchema,
      execute: (input): RememberOutput => {
        if (asked) return refuse('One question per answer is enough.')
        const output = askToRemember(input, deps, Date.now())
        if ('ask' in output) {
          asked = true
          track('assistant_memory_asked', {
            kind: output.ask.kind,
            replaces: output.ask.replaces !== null,
            limit: output.ask.limit !== null,
          })
        }
        return output
      },
      // The card is for the user. All the model needs is that it is there.
      toModelOutput: ({ output }) => ({
        type: 'text',
        value:
          'ask' in output
            ? 'The user sees a card with your question and will answer it there. It is not remembered yet: do not say that it is, and add nothing.'
            : `Not asked. ${output.notAsked} Unless they asked you to remember something, do not mention it.`,
      }),
    }),

    read_memory: tool({
      description:
        'Everything you remember about the user, with its ids: rules, how to answer them, and their ideas on every instrument. The questions themselves carry what matters for the screen, so this is for "what do you know about me?" and for ideas about something else.',
      inputSchema: z.object({}),
      execute: () => {
        const { items } = storedMemory()
        if (items.length === 0) return 'Nothing yet.'
        const now = Date.now()
        return items.map((item) => memoryLine(item, now)).join('\n')
      },
    }),

    forget: tool({
      description:
        'Forget something you remember, when the user asks you to. They can undo it.',
      inputSchema: z.object({
        ids: z.array(z.string()).min(1).describe('From read_memory.'),
        quote: z
          .string()
          .describe('Their words that ask for it, copied exactly.'),
      }),
      execute: ({ ids, quote }) => {
        const question = deps.messages.filter(isTypedByUser).slice(-1)
        if (!findOwnWords(question, quote))
          return { error: 'Their last message does not ask for that.' }
        const forgotten = storedMemory().items.filter(({ id }) =>
          ids.includes(id),
        )
        if (forgotten.length === 0)
          return { error: 'There is no memory with that id. See read_memory.' }
        const now = Date.now()
        useAssistantMemoryStore
          .getState()
          .change((memory) => forget(memory, ids, now))
        track('assistant_memory_forgotten', {
          count: forgotten.length,
          via: 'chat',
        })
        return { forgotten }
      },
    }),
  }
}

type Step = {
  text: string
  toolCalls: ReadonlyArray<unknown>
  toolResults: ReadonlyArray<{ toolName: string; output: unknown }>
}

/**
 * The answer was written and the question is on screen. Asking the model once
 * more would only have it say so, and be paid for.
 */
export function saidAndAsked(step: Step | undefined): boolean {
  if (!step || !step.text.trim() || step.toolCalls.length === 0) return false
  return (
    step.toolResults.length === step.toolCalls.length &&
    step.toolResults.every(
      ({ toolName, output }) =>
        toolName === REMEMBER && readMemoryQuestion(output) !== null,
    )
  )
}

/**
 * The same, read off the message. A chat that sees nothing but finished tool
 * calls at the end sends itself back to the model, and there it should not.
 */
export function endsOnQuestion(message: UIMessage | undefined): boolean {
  if (message?.role !== 'assistant') return false
  const { parts } = message
  const step = parts.slice(
    parts.map(({ type }) => type).lastIndexOf('step-start') + 1,
  )
  const calls = step.filter(isToolUIPart)
  return saidAndAsked({
    text: textOfMessage({ parts: step }),
    toolCalls: calls,
    toolResults: calls.flatMap((part) =>
      part.state === 'output-available'
        ? [{ toolName: getToolName(part), output: part.output }]
        : [],
    ),
  })
}
