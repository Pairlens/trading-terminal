// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { currentTool, isEmptyWork, thoughtPieces, toolSubject } from '../work'
import type { WorkItem } from '../work'
import type { NormalizedToolPart } from '@/components/copilot/tool-part'
import type { UIMessage } from 'ai'
import {
  endsInWork,
  toMessageBlocks,
} from '@/components/copilot/copilot-chat-message'
import { deriveRunStatus } from '@/lib/assistant-core/run-status'

const call = (
  toolName: string,
  state: string,
  input?: Record<string, unknown>,
): NormalizedToolPart => ({
  toolName,
  toolCallId: `${toolName}-${state}`,
  state,
  input,
  output: undefined,
  errorText: undefined,
})
const tool = (...args: Parameters<typeof call>): WorkItem => ({
  kind: 'tool',
  tool: call(...args),
})
const thought = (text: string): WorkItem => ({ kind: 'reasoning', text })

describe('what the live line says', () => {
  test('the newest call with no result yet', () => {
    expect(
      currentTool([
        thought('Let me look.'),
        tool('get_ticker', 'input-available'),
        tool('get_orderbook', 'input-available'),
        tool('get_news', 'output-available'),
      ])?.toolName,
    ).toBe('get_orderbook')
  })

  test('a call that is back, for as long as nothing follows it', () => {
    expect(
      currentTool([tool('get_ticker', 'output-available')])?.toolName,
    ).toBe('get_ticker')
  })

  test('no call at all once the model is thinking again', () => {
    expect(
      currentTool([tool('get_ticker', 'input-available'), thought('Hm.')]),
    ).toBeNull()
    expect(currentTool([])).toBeNull()
  })

  test('names what the call is about', () => {
    expect(
      toolSubject(
        call('get_orderbook', 'input-available', { pair: 'ETH-USDT' }),
      ),
    ).toBe('ETH-USDT')
    expect(
      toolSubject(
        call('web_search', 'output-available', { query: ' etf flows ' }),
      ),
    ).toBe('etf flows')
    expect(toolSubject(call('get_portfolio', 'input-available', {}))).toBeNull()
  })

  test('never spells out arguments that are still arriving', () => {
    expect(
      toolSubject(call('get_orderbook', 'input-streaming', { pair: 'ETH-U' })),
    ).toBeNull()
  })

  test('cuts a search that is a whole paragraph', () => {
    const subject = toolSubject(
      call('web_search', 'input-available', { query: 'word '.repeat(40) }),
    )
    expect(subject?.length).toBeLessThanOrEqual(61)
    expect(subject?.endsWith('…')).toBe(true)
  })
})

describe('thinking and tool calls fold into one line', () => {
  const message = (parts: Array<unknown>) =>
    ({ id: 'm', role: 'assistant', parts }) as unknown as UIMessage
  const part = (name: string, state = 'output-available') => ({
    type: `tool-${name}`,
    toolCallId: name,
    state,
    input: {},
  })
  const thinking = (text: string) => ({ type: 'reasoning', text })

  test('a whole run is one block until something is said', () => {
    const blocks = toMessageBlocks(
      message([
        { type: 'step-start' },
        thinking('First the market.'),
        part('get_ticker'),
        { type: 'step-start' },
        thinking('Then the book.'),
        part('get_orderbook'),
        { type: 'text', text: 'Not yet.' },
        part('get_news'),
      ]),
    )
    expect(blocks.map((block) => block.kind)).toEqual(['work', 'text', 'work'])
    expect(blocks[0].kind === 'work' && blocks[0].items.length).toBe(4)
  })

  test('its key does not move as the run grows, or it would close itself', () => {
    const parts = [thinking('First the market.'), part('get_ticker')]
    const before = toMessageBlocks(message(parts))
    const after = toMessageBlocks(message([...parts, part('get_orderbook')]))
    expect(after.map((block) => block.key)).toEqual(
      before.map((block) => block.key),
    )
  })

  test('fetching its own tools is not news', () => {
    const blocks = toMessageBlocks(
      message([part('open_tools'), part('list_workflows')]),
    )
    expect(blocks[0].kind === 'work' && blocks[0].items.length).toBe(1)
    expect(toMessageBlocks(message([part('open_tools')]))).toEqual([])
    const running = message([part('open_tools', 'input-available')])
    expect(deriveRunStatus([running], 'streaming').phase).toBe('thinking')
  })

  test('a card the user has to answer is not work', () => {
    const asks = message([thinking('I need to know.'), part('ask_user')])
    expect(endsInWork(asks)).toBe(true)
    expect(
      endsInWork(asks, (it) => (it.toolName === 'ask_user' ? 'card' : null)),
    ).toBe(false)
  })

  test('thinking with no words in it is not worth a line afterwards', () => {
    expect(isEmptyWork([thought(''), thought(' \n')])).toBe(true)
    expect(isEmptyWork([thought(''), tool('wait', 'output-available')])).toBe(
      false,
    )
  })
})

describe('what it thought', () => {
  const said = (text: string) =>
    thoughtPieces(text).map((piece) => [piece.as, piece.text])

  test('a title in asterisks is a title, wherever the step before it ended', () => {
    expect(
      said(
        '**Calculating the EMA**\n\nI need 20 bars.**Reading the book**\n\nIt is thin.',
      ),
    ).toEqual([
      ['title', 'Calculating the EMA'],
      ['plain', 'I need 20 bars.'],
      ['title', 'Reading the book'],
      ['plain', 'It is thin.'],
    ])
  })

  test('a word in the middle of a sentence stays in it', () => {
    expect(said('The **RSI** is at 31.')).toEqual([
      ['plain', 'The '],
      ['strong', 'RSI'],
      ['plain', ' is at 31.'],
    ])
  })

  test('nobody sees the asterisks of a title that is still arriving', () => {
    for (const text of ['It is thin.\n\n**', '**Calcul', '**Calculating*'])
      expect(JSON.stringify(said(text))).not.toContain('*')
    expect(said('2 * 3 is 6')).toEqual([['plain', '2 * 3 is 6']])
  })
})
