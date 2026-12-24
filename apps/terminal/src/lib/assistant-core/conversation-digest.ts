// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What an earlier conversation was about, read out of the conversation.
 *
 * The list of conversations shows a tile per row (a coin, a bot, an alert),
 * finds words in everything that was said, and marks the ones that still wait
 * for an answer. All three come from the stored messages, so nothing new is
 * saved and nothing new is synced: an old thread gets its tile too.
 */
import type { UIMessage } from 'ai'

import type { ColouredSection } from '@/components/chrome/rail-chrome'
import { asToolPart } from '@/components/copilot/tool-part'

export type ConversationTopic =
  | { kind: 'pair'; pair: string; market: string | undefined }
  | { kind: 'section'; section: ColouredSection }
  | { kind: 'talk' }

export type ConversationDigest = {
  topic: ConversationTopic
  /** Everything both sides wrote, for the search. Tool chatter is not in it. */
  text: string
  /** The run stopped on a question or an approval nobody has answered. */
  waiting: boolean
}

/** Tools that MAKE something: what they make is what the thread was about. */
const MAKES: ReadonlyArray<[RegExp, ColouredSection]> = [
  // Not `add_indicator`: putting one on a chart is about the pair.
  [/_(script|backtest|strategy)(_|$)/, 'indicators'],
  [/_bot(_|$)/, 'bots'],
  [/_workflow(_|$)/, 'workflows'],
  [/_alert(_|$)/, 'notifications'],
  [/_(workspace|board_layout|pane)(_|$)/, 'workspaces'],
]

/** Reading a list is not building one. */
const ONLY_READS = /^(list|get|search|open)_/

/** Ways a message or a tool can name a pair: BTC-USDT, eth/usdc. */
const PAIR = /\b([A-Z0-9]{2,12})[-/](USDT|USDC|USD|EUR|BTC|ETH|SOL)\b/i

function pairIn(input: Record<string, unknown> | undefined): string | null {
  for (const key of ['pair', 'symbol', 'id']) {
    const value = input?.[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return null
}

export function digestConversation(
  messages: ReadonlyArray<UIMessage>,
): ConversationDigest {
  const said: Array<string> = []
  let made: ColouredSection | null = null
  let traded: ConversationTopic | null = null
  let looked: ConversationTopic | null = null
  let named: ConversationTopic | null = null

  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type === 'text') {
        said.push(part.text)
        const match: RegExpExecArray | null = named
          ? null
          : PAIR.exec(part.text)
        if (match)
          named = {
            kind: 'pair',
            pair: `${match[1]}-${match[2]}`.toUpperCase(),
            market: undefined,
          }
        continue
      }
      const tool = asToolPart(part)
      if (!tool) continue
      if (!made && !ONLY_READS.test(tool.toolName)) {
        made = MAKES.find(([name]) => name.test(tool.toolName))?.[1] ?? null
      }
      const pair = pairIn(tool.input)
      if (!pair) continue
      const market = tool.input?.['market'] ?? tool.input?.['venue']
      const topic: ConversationTopic = {
        kind: 'pair',
        pair,
        market: typeof market === 'string' ? market : undefined,
      }
      if (tool.toolName === 'place_order') traded ??= topic
      else looked ??= topic
    }
  }

  const last = messages[messages.length - 1]
  return {
    topic: traded ??
      (made ? { kind: 'section', section: made } : null) ??
      looked ??
      named ?? { kind: 'talk' },
    text: said.join(' ').replace(/\s+/g, ' ').trim(),
    waiting:
      last?.role === 'assistant' &&
      last.parts.some((part) => asToolPart(part)?.state === 'input-available'),
  }
}

/** The words around a match, for the second line of a row. */
export function excerptAround(
  text: string,
  query: string,
): { before: string; match: string; after: string } | null {
  const at = text.toLowerCase().indexOf(query.toLowerCase())
  if (!query || at < 0) return null
  const start = Math.max(0, text.lastIndexOf(' ', Math.max(0, at - 14)))
  const end = at + query.length
  return {
    before: (start > 0 ? '...' : '') + text.slice(start, at).trimStart(),
    match: text.slice(at, end),
    after: text.slice(end, end + 60),
  }
}
