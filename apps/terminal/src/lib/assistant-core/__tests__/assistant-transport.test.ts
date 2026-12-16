// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { withoutProviderParts } from '../assistant-transport'
import type { UIMessageChunk } from 'ai'

async function collect(
  chunks: Array<UIMessageChunk>,
): Promise<Array<UIMessageChunk>> {
  const out: Array<UIMessageChunk> = []
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  }).pipeThrough(withoutProviderParts())
  for await (const chunk of stream) out.push(chunk)
  return out
}

describe('withoutProviderParts', () => {
  test('drops the custom parts a provider forwards, keeps the rest in order', async () => {
    // What an Anthropic step looks like under AI SDK 7: a custom part with
    // the message id and raw usage before the text.
    const chunks: Array<UIMessageChunk> = [
      { type: 'start' },
      { type: 'start-step' },
      {
        type: 'custom',
        kind: 'anthropic.message_start',
        providerMetadata: { anthropic: { id: 'msg_1', model: 'claude' } },
      },
      { type: 'text-start', id: '0' },
      { type: 'text-delta', id: '0', delta: 'Done.' },
      { type: 'text-end', id: '0' },
      { type: 'finish-step' },
      { type: 'finish', finishReason: 'stop' },
    ]

    const out = await collect(chunks)

    expect(out.map((chunk) => chunk.type)).toEqual([
      'start',
      'start-step',
      'text-start',
      'text-delta',
      'text-end',
      'finish-step',
      'finish',
    ])
  })
})
