// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, describe, expect, test } from 'bun:test'
import {
  chatgptInferenceManifest,
  createChatgptInferencePlugin,
  listChatGptModels,
} from '../chatgpt-inference'
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4StreamPart,
} from '@ai-sdk/provider'

// What ChatGPT plan usage accepts is narrower than the Responses API an API
// key gets, and every difference is a refusal at run time with a real account.
// So these read the request that actually leaves, through the real SDK.

const realFetch = globalThis.fetch
type Sent = { url: string; auth: string | null; body: Record<string, any> }
let sent: Array<Sent> = []

function respondWith(...responses: Array<() => Response>): void {
  sent = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({
      url: String(input),
      auth: new Headers(init?.headers).get('authorization'),
      body: init?.body ? JSON.parse(String(init.body)) : {},
    })
    return responses[Math.min(sent.length, responses.length) - 1]()
  }) as typeof fetch
}
afterEach(() => {
  globalThis.fetch = realFetch
})

function sse(events: Array<Record<string, unknown>>): Response {
  return new Response(
    events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
    { headers: { 'Content-Type': 'text/event-stream' } },
  )
}

const created = {
  type: 'response.created',
  response: { id: 'resp_1', created_at: 1, model: 'gpt-test' },
}
const completed = {
  type: 'response.completed',
  response: { usage: { input_tokens: 3, output_tokens: 2 } },
}
const answer = () =>
  sse([
    created,
    {
      type: 'response.output_item.added',
      output_index: 0,
      item: { type: 'message', id: 'msg_1' },
    },
    { type: 'response.output_text.delta', item_id: 'msg_1', delta: 'Hello' },
    { type: 'response.output_text.delta', item_id: 'msg_1', delta: ' there' },
    {
      type: 'response.output_item.done',
      output_index: 0,
      item: { type: 'message', id: 'msg_1' },
    },
    completed,
  ])

const refusal = (status: number, body: unknown) => () =>
  new Response(JSON.stringify(body), { status })

async function model(
  accessToken: (options?: { force?: boolean }) => Promise<string> = async () =>
    'token-1',
): Promise<LanguageModelV4> {
  const plugin = createChatgptInferencePlugin(chatgptInferenceManifest)
  await plugin.initialize?.({ accessToken, model: 'some-new-model' })
  return (await plugin.getLanguageModel?.()) as LanguageModelV4
}

async function read(
  llm: LanguageModelV4,
  options: LanguageModelV4CallOptions,
): Promise<Array<LanguageModelV4StreamPart>> {
  const parts: Array<LanguageModelV4StreamPart> = []
  const reader = (await llm.doStream(options)).stream.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return parts
    parts.push(value)
  }
}

async function failure(
  work: PromiseLike<unknown>,
): Promise<(Error & { isRetryable?: boolean }) | null> {
  try {
    await work
    return null
  } catch (err) {
    return err as Error & { isRetryable?: boolean }
  }
}

const question: LanguageModelV4CallOptions = {
  prompt: [
    { role: 'system', content: 'Be brief.' },
    { role: 'user', content: [{ type: 'text', text: 'Hi' }] },
  ],
}

describe('ChatGPT plan requests', () => {
  test('never stored, always streamed, no settings the plan refuses', async () => {
    respondWith(answer)
    await read(await model(), {
      ...question,
      maxOutputTokens: 32,
      temperature: 0.2,
      topP: 0.9,
      topK: 4,
      seed: 1,
      presencePenalty: 1,
      frequencyPenalty: 1,
    })
    const [{ url, auth, body }] = sent
    expect(url).toBe('https://api.openai.com/v1/responses')
    expect(auth).toBe('Bearer token-1')
    expect(body['store']).toBe(false)
    expect(body['stream']).toBe(true)
    expect(Array.isArray(body['input'])).toBe(true)
    for (const key of [
      'max_output_tokens',
      'temperature',
      'top_p',
      'truncation',
      'user',
      'metadata',
      'previous_response_id',
      'conversation',
      'safety_identifier',
      'prompt_cache_retention',
      'top_logprobs',
      'max_tool_calls',
      'background',
    ]) {
      expect(body).not.toHaveProperty(key)
    }
  })

  test('instructions travel as a developer message, even for an unknown model', async () => {
    respondWith(answer)
    await read(await model(), question)
    expect(sent[0].body['input'][0]['role']).toBe('developer')
    expect(JSON.stringify(sent[0].body)).not.toContain('"system"')
  })

  test('tools go in a namespace, and so do calls another provider made', async () => {
    respondWith(answer)
    await read(await model(), {
      prompt: [
        ...question.prompt,
        {
          role: 'assistant',
          content: [
            {
              type: 'tool-call',
              toolCallId: 'call_1',
              toolName: 'get_screen',
              input: {},
            },
          ],
        },
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result',
              toolCallId: 'call_1',
              toolName: 'get_screen',
              output: { type: 'text', value: 'a chart' },
            },
          ],
        },
      ],
      tools: ['get_screen', 'get_candles'].map((name) => ({
        type: 'function' as const,
        name,
        description: name,
        inputSchema: { type: 'object' as const, properties: {} },
      })),
    })
    const { body } = sent[0]
    expect(body['tools']).toHaveLength(1)
    expect(body['tools'][0]).toMatchObject({
      type: 'namespace',
      name: 'pairlens',
    })
    expect(
      body['tools'][0]['tools'].map((tool: { name: string }) => tool.name),
    ).toEqual(['get_screen', 'get_candles'])
    const call = body['input'].find(
      (item: { type?: string }) => item.type === 'function_call',
    )
    expect(call).toMatchObject({ name: 'get_screen', namespace: 'pairlens' })
  })

  test('a one-shot completion is a stream read to its end', async () => {
    respondWith(answer)
    const result = await (await model()).doGenerate(question)
    expect(sent[0].body['stream']).toBe(true)
    expect(result.content).toMatchObject([
      { type: 'text', text: 'Hello there' },
    ])
    expect(result.usage.inputTokens.total).toBe(3)
  })
})

describe('ChatGPT plan refusals', () => {
  test('a 401 gets one fresh token, then is an answer', async () => {
    const asked: Array<boolean> = []
    const token = async (options?: { force?: boolean }) => {
      asked.push(options?.force === true)
      return options?.force ? 'token-2' : 'token-1'
    }
    respondWith(refusal(401, { detail: 'expired' }), answer)
    await read(await model(token), question)
    expect(sent.map((request) => request.auth)).toEqual([
      'Bearer token-1',
      'Bearer token-2',
    ])

    respondWith(refusal(401, { detail: 'expired' }))
    await expect((await model(token)).doStream(question)).rejects.toThrow()
    expect(sent).toHaveLength(2)
  })

  test("a usage limit keeps OpenAI's code and is not retried", async () => {
    respondWith(
      refusal(429, {
        error: {
          code: 'subscription_sharing_usage_limit_exceeded',
          message: 'Limit reached',
        },
      }),
    )
    const error = await failure((await model()).doStream(question))
    expect(error?.message).toContain(
      'subscription_sharing_usage_limit_exceeded',
    )
    expect(error?.isRetryable).not.toBe(true)
  })

  test('a usage limit that arrives inside the stream keeps it too', async () => {
    const code = 'subscription_sharing_usage_limit_exceeded'
    const failed = {
      type: 'response.failed',
      sequence_number: 9,
      response: { error: { code, message: 'Limit reached' } },
    }
    // First thing in the stream: the SDK throws it.
    respondWith(() => sse([created, failed]))
    const early = await failure(read(await model(), question))
    expect(early?.message).toContain(code)

    // After some text: the SDK emits it.
    respondWith(() =>
      sse([
        created,
        {
          type: 'response.output_item.added',
          output_index: 0,
          item: { type: 'message', id: 'msg_1' },
        },
        { type: 'response.output_text.delta', item_id: 'msg_1', delta: 'He' },
        failed,
      ]),
    )
    const late = (await read(await model(), question)).find(
      (part) => part.type === 'error',
    )
    expect(String(late?.type === 'error' && late.error)).toContain(code)
  })

  test('a temporary refusal is left for the SDK to retry', async () => {
    respondWith(
      refusal(503, {
        error: { code: 'subscription_sharing_usage_unavailable' },
      }),
    )
    const error = await failure((await model()).doStream(question))
    expect(error?.isRetryable).toBe(true)
  })

  test('without a sign-in the plugin refuses to start', async () => {
    const plugin = createChatgptInferencePlugin(chatgptInferenceManifest)
    await expect(plugin.initialize?.({ model: 'x' })).rejects.toThrow()
  })
})

describe('ChatGPT models', () => {
  test("keeps OpenAI's order and leaves out what it hides", async () => {
    respondWith(
      refusal(200, {
        models: [
          { slug: 'b', display_name: 'Model B', visibility: 'list' },
          { slug: 'hidden', display_name: 'No', visibility: 'hide' },
          { slug: 'a', visibility: 'list' },
          null,
        ],
      }),
    )
    expect(await listChatGptModels('t')).toEqual([
      { slug: 'b', name: 'Model B' },
      { slug: 'a', name: 'a' },
    ])
  })
})

// OpenAI's answers to a plan's token carry no CORS header the packaged app's
// webview accepts, so nothing here may leave through the webview's own fetch.
describe('ChatGPT in the desktop app', () => {
  // In its own process: `restFetch` resolves the Rust side once and keeps it,
  // so a desktop window here would follow every test that runs after it.
  test('the model list and the answers go through Rust', async () => {
    const run = Bun.spawn(
      [process.execPath, `${import.meta.dir}/chatgpt-desktop-fixture.ts`],
      { stdout: 'pipe', stderr: 'pipe' },
    )
    const [out, err] = await Promise.all([
      new Response(run.stdout).text(),
      new Response(run.stderr).text(),
    ])
    expect(err).toBe('')
    expect(JSON.parse(out)).toEqual({
      viaRust: [
        'https://api.openai.com/v1/models',
        'https://api.openai.com/v1/responses',
      ],
      viaWebview: [],
      models: [{ slug: 'a', name: 'a' }],
      text: 'Hello',
    })
  })

  test('the app is allowed to reach OpenAI that way', async () => {
    const capabilities = await Bun.file(
      new URL(
        '../../../../apps/desktop/src-tauri/capabilities/default.json',
        import.meta.url,
      ),
    ).text()
    expect(capabilities).toContain('"https://api.openai.com/v1/*"')
  })
})
