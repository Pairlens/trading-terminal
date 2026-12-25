// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * ChatGPT inside a pretend desktop window, run by `chatgpt-inference.test.ts`
 * in a process of its own. The real Tauri HTTP plugin is in play; only the
 * Rust side it calls is made up. Prints what left, and by which way.
 */
import {
  chatgptInferenceManifest,
  createChatgptInferencePlugin,
  listChatGptModels,
} from '../chatgpt-inference'
import type { LanguageModelV4 } from '@ai-sdk/provider'

const viaRust: Array<string> = []
const viaWebview: Array<string> = []
const bodies = new Map<number, string>()

const events = [
  {
    type: 'response.created',
    response: { id: 'resp_1', created_at: 1, model: 'a' },
  },
  {
    type: 'response.output_item.added',
    output_index: 0,
    item: { type: 'message', id: 'msg_1' },
  },
  { type: 'response.output_text.delta', item_id: 'msg_1', delta: 'Hello' },
  {
    type: 'response.output_item.done',
    output_index: 0,
    item: { type: 'message', id: 'msg_1' },
  },
  {
    type: 'response.completed',
    response: { usage: { input_tokens: 1, output_tokens: 1 } },
  },
]

function answerTo(url: string): string {
  return url.endsWith('/models')
    ? JSON.stringify({ models: [{ slug: 'a', visibility: 'list' }] })
    : events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')
}

type InvokeOptions = { headers?: Record<string, string> }

function invoke(
  command: string,
  args: { rid?: number },
  options?: InvokeOptions,
): Promise<unknown> {
  const rid = args.rid ?? 0
  switch (command) {
    case 'plugin:http|fetch': {
      const config = JSON.parse(
        decodeURIComponent(options?.headers?.['client-config'] ?? '{}'),
      ) as { url: string }
      viaRust.push(config.url)
      bodies.set(viaRust.length, answerTo(config.url))
      return Promise.resolve(viaRust.length)
    }
    case 'plugin:http|fetch_send':
      return Promise.resolve({
        status: 200,
        statusText: 'OK',
        url: viaRust[rid - 1],
        headers: [],
        rid,
      })
    case 'plugin:http|fetch_read_body': {
      // The last byte of a chunk says whether the body is over.
      const text = bodies.get(rid)
      bodies.delete(rid)
      const bytes = new TextEncoder().encode(text ?? '')
      const chunk = new Uint8Array(bytes.length + 1)
      chunk.set(bytes)
      chunk[bytes.length] = text === undefined ? 1 : 0
      return Promise.resolve(chunk.buffer)
    }
    default:
      return Promise.resolve(null)
  }
}

Object.assign(globalThis, {
  window: Object.assign(globalThis, { __TAURI_INTERNALS__: { invoke } }),
  fetch: (input: string | URL | Request) => {
    viaWebview.push(String(input))
    return Promise.reject(new TypeError('Load failed'))
  },
})

const models = await listChatGptModels('token')

const plugin = createChatgptInferencePlugin(chatgptInferenceManifest)
await plugin.initialize?.({ accessToken: async () => 'token', model: 'a' })
const llm = (await plugin.getLanguageModel?.()) as LanguageModelV4
const { stream } = await llm.doStream({
  prompt: [{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }],
})
let text = ''
const reader = stream.getReader()
for (;;) {
  const { done, value } = await reader.read()
  if (done) break
  if (value.type === 'text-delta') text += value.delta
}

console.log(JSON.stringify({ viaRust, viaWebview, models, text }))
