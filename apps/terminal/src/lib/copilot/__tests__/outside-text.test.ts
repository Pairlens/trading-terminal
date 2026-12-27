// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  OUTSIDE_TEXT_TOOLS,
  READ_WEB_PAGE,
  readOutsideText,
} from '../outside-text'
import type { UIMessage } from 'ai'
import { buildAssistantToolSet } from '@/lib/assistant-core/tools'
import { AssistantSurfaceRegistry } from '@/lib/assistant-core/surface-registry'

const answer = (part: Record<string, unknown>, metadata = {}): UIMessage =>
  ({
    id: 'a',
    role: 'assistant',
    metadata,
    parts: [part],
  }) as unknown as UIMessage

const ran = (name: string, output: unknown, state = 'output-available') =>
  answer({ type: `tool-${name}`, toolCallId: 'c', state, input: {}, output })

const words = answer({ type: 'text', text: 'I searched the web.' })

describe('text from the web', () => {
  test('is in the conversation once a page, an article or a report was read', () => {
    for (const name of OUTSIDE_TEXT_TOOLS)
      expect(readOutsideText([words, ran(name, { results: [] }), words])).toBe(
        true,
      )
  })

  test('is still there when the result itself was taken out', () => {
    expect(readOutsideText([ran('web_search', undefined)])).toBe(true)
    const marked = answer({ type: 'text', text: 'Hi' }, { readOutside: true })
    expect(readOutsideText([marked, words])).toBe(true)
  })

  test('is not there after a read that failed, or one of our own numbers', () => {
    expect(readOutsideText([])).toBe(false)
    expect(readOutsideText([words])).toBe(false)
    expect(
      readOutsideText([
        ran('web_search', { results: [], error: 'No search is connected.' }),
        ran('web_search', undefined, 'input-available'),
        ran('get_orderbook', { bids: [] }),
      ]),
    ).toBe(false)
  })

  test('comes from tools that exist', () => {
    const tools = buildAssistantToolSet({
      registry: new AssistantSurfaceRegistry(),
      getWorkbench: () => null,
    } as never)
    // A Web panel brings its own, while it has a page in it.
    for (const name of OUTSIDE_TEXT_TOOLS.filter((n) => n !== READ_WEB_PAGE))
      expect(tools).toHaveProperty(name)
  })
})
