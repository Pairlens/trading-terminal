// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { digestConversation, excerptAround } from '../conversation-digest'
import type { UIMessage } from 'ai'

const said = (text: string): UIMessage => ({
  id: text,
  role: 'user',
  parts: [{ type: 'text', text }],
})

const did = (
  toolName: string,
  input: Record<string, unknown>,
  state = 'output-available',
): UIMessage =>
  ({
    id: toolName,
    role: 'assistant',
    parts: [
      {
        type: 'tool-' + toolName,
        toolCallId: toolName,
        state,
        input,
        output: {},
      },
    ],
  }) as unknown as UIMessage

describe('what an earlier conversation was about', () => {
  test('an order beats everything else', () => {
    const { topic } = digestConversation([
      said('Plan something on ETH-USDT'),
      did('create_alert', { pair: 'ETH-USDT' }),
      did('place_order', { pair: 'BTC-USDT', market: 'okx' }),
    ])
    expect(topic).toEqual({ kind: 'pair', pair: 'BTC-USDT', market: 'okx' })
  })

  test('what it made beats what it looked at', () => {
    const { topic } = digestConversation([
      did('get_market_snapshot', { pair: 'SOL-USDT' }),
      did('create_bot', { pair: 'SOL-USDT' }),
    ])
    expect(topic).toEqual({ kind: 'section', section: 'bots' })
  })

  test('reading a list of alerts is not making one', () => {
    expect(digestConversation([did('list_alerts', {})]).topic).toEqual({
      kind: 'talk',
    })
  })

  test('a pair somebody only wrote still names the conversation', () => {
    expect(digestConversation([said('what about eth/usdt?')]).topic).toEqual({
      kind: 'pair',
      pair: 'ETH-USDT',
      market: undefined,
    })
  })

  test('a question nobody answered is waiting', () => {
    const asked = did('ask_user', { question: 'Which?' }, 'input-available')
    expect(digestConversation([asked]).waiting).toBe(true)
    expect(digestConversation([asked, said('That one')]).waiting).toBe(false)
  })
})

describe('the words around a match', () => {
  test('starts at a word and keeps the text as it was written', () => {
    const text = 'About 0.01% every 8 hours, and Funding is paid at midnight.'
    expect(excerptAround(text, 'funding')).toEqual({
      before: '...8 hours, and ',
      match: 'Funding',
      after: ' is paid at midnight.',
    })
  })

  test('says nothing when the match is only in the title', () => {
    expect(excerptAround('Something else', 'funding')).toBeNull()
  })
})
