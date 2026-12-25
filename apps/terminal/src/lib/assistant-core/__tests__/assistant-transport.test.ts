// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { readUIMessageStream } from 'ai'

import {
  AssistantTransport,
  withoutProviderParts,
} from '../assistant-transport'
import { AssistantSurfaceRegistry } from '../surface-registry'
import type { LanguageModelV4CallOptions } from '@ai-sdk/provider'
import type { UIMessage, UIMessageChunk } from 'ai'
import type { AssistantDeps } from '../tool-deps'
import { useTradeConsentStore } from '@/stores/trade-consent-store'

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

// ── What goes out, request by request ────────────────────────────────
//
// Read off a pretend model, because the rule is about bytes: every request
// has to begin with the whole request before it, or a provider reads (and
// charges for) the conversation from the start again.

type Script = Array<Record<string, unknown>>

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
}

const say = (text: string): Script => [
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: text },
  { type: 'text-end', id: 't' },
  { type: 'finish', usage: USAGE, finishReason: { unified: 'stop' } },
]

const call = (toolName: string, input: unknown, id = toolName): Script => [
  { type: 'tool-call', toolCallId: id, toolName, input: JSON.stringify(input) },
  { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls' } },
]

function pretend(scripts: Array<Script>, abilities = {}) {
  const sent: Array<LanguageModelV4CallOptions> = []
  const model = {
    specificationVersion: 'v4',
    provider: 'pretend',
    modelId: 'pretend-1',
    supportedUrls: {},
    doGenerate: () => Promise.reject(new Error('streams only')),
    doStream: (options: LanguageModelV4CallOptions) => {
      sent.push(structuredClone({ ...options, abortSignal: undefined }))
      const parts = scripts.shift() ?? say('…')
      return Promise.resolve({
        stream: new ReadableStream({
          start(controller) {
            for (const part of [
              { type: 'stream-start', warnings: [] },
              ...parts,
            ])
              controller.enqueue(part)
            controller.close()
          },
        }),
      })
    },
  }
  const plugin = {
    manifest: {
      id: 'pretend-inference',
      capabilities: [{ id: 'ai:inference' }],
    },
    getLanguageModel: () => Promise.resolve(model),
    ...abilities,
  }
  const registry = new AssistantSurfaceRegistry()
  const screen = { summary: 'BTC-USDT at 67,000.', page: 'discovery' }
  const notes = { trade: '', answer: '' }
  registry.register({
    id: 'route',
    getContext: () => ({
      summary: screen.summary,
      detail: { page: screen.page },
    }),
  })
  const transport = new AssistantTransport({
    getPersona: () => 'balanced',
    getNotes: () => notes,
    getDeps: () => ({
      pluginManager: {
        getActivePlugins: () => [plugin],
        getPluginForCapability: (capability: string) =>
          capability === 'ai:inference' ? plugin : null,
      } as unknown as AssistantDeps['pluginManager'],
      getMarketData: () => null,
      getChart: () => null,
      getWorkbench: () => null,
      getFocus: () => ({}),
      navigate: () => {},
      registry,
    }),
  })

  let messages: Array<UIMessage> = []
  async function run(trigger: 'submit-message' | 'regenerate-message') {
    const stream = await transport.sendMessages({
      chatId: 'chat',
      messageId: undefined,
      messages,
      trigger,
      abortSignal: undefined,
    })
    let answer: UIMessage | undefined
    const last = messages.at(-1)
    const going = last?.role === 'assistant' ? last : undefined
    for await (const message of readUIMessageStream({
      stream,
      message: going && structuredClone(going),
    }))
      answer = message
    if (going) messages = messages.slice(0, -1)
    if (answer)
      messages = [...messages, { ...answer, id: `a${messages.length}` }]
  }
  return {
    sent,
    screen,
    notes,
    ask: (text: string) => {
      messages = [
        ...messages,
        {
          id: `u${messages.length}`,
          role: 'user',
          parts: [{ type: 'text', text }],
        },
      ]
      return run('submit-message')
    },
    askAgain: () => {
      messages = messages.slice(0, -1)
      return run('regenerate-message')
    },
    /** The run parks on a card; the answer goes in and it carries on. */
    answerCard: (output: unknown) => {
      messages = messages.map((message, nth) =>
        nth < messages.length - 1
          ? message
          : {
              ...message,
              parts: message.parts.map((part) =>
                'toolCallId' in part && part.state === 'input-available'
                  ? ({ ...part, state: 'output-available', output } as never)
                  : part,
              ),
            },
      )
      return run('submit-message')
    },
    messages: () => messages,
    /** The oldest go first when a thread outgrows its budget. */
    forget: (count: number) => {
      messages = messages.slice(count)
    },
    names: (nth: number) => sent[nth].tools?.map(({ name }) => name) ?? [],
    /** A request's messages, without the marks a provider's SDK leaves. */
    lines: (nth: number) =>
      sent[nth].prompt.map((message) =>
        JSON.stringify(message, (key, value) =>
          key === 'providerOptions' ? undefined : value,
        ),
      ),
  }
}

describe('a conversation begins the same way every time', () => {
  test('across the steps of a run, and across turns on a moving screen', async () => {
    const chat = pretend([
      call('list_markets', {}),
      say('Two venues.'),
      say('It went up.'),
    ])
    await chat.ask('Which venues?')
    chat.screen.summary = 'BTC-USDT at 68,000.'
    await chat.ask('And now?')

    expect(chat.sent).toHaveLength(3)
    const [first, second, third] = [0, 1, 2].map(chat.lines)
    expect(second.slice(0, first.length)).toEqual(first)
    expect(third.slice(0, second.length)).toEqual(second)
    expect(chat.names(1)).toEqual(chat.names(0))
    expect(chat.names(2)).toEqual(chat.names(0))

    // Each question keeps the screen it was asked over.
    expect(third.filter((line) => line.includes('67,000'))).toHaveLength(1)
    expect(third.at(-1)).toContain('68,000')
    expect(third.at(-1)).toContain('And now?')
    expect(third[0]).not.toContain('68,000')
  })

  test('a question asked again gets the screen as it is now', async () => {
    const chat = pretend([say('67.'), say('68.')])
    await chat.ask('Price?')
    chat.screen.summary = 'BTC-USDT at 68,000.'
    await chat.askAgain()
    expect(chat.lines(1).join()).toContain('68,000')
    expect(chat.lines(1).join()).not.toContain('67,000')
  })
})

test('the notes about the user go along, as they are when the question is asked', async () => {
  const chat = pretend([say('Hi.'), say('Hi again.')])
  await chat.ask('Hello')
  chat.notes.trade = 'Only BTC, on the 4h.'
  await chat.ask('Hello again')
  expect(chat.lines(0)[0]).not.toContain('Only BTC')
  expect(chat.lines(1)[0]).toContain('Only BTC, on the 4h.')
})

describe('what an answer used', () => {
  const used = (message: UIMessage) =>
    (message.metadata as { usage?: { requests: number; read: number } }).usage

  test('adds up over its requests, and starts again with the next', async () => {
    const chat = pretend([
      call('list_markets', {}),
      say('Two venues.'),
      say('It went up.'),
    ])
    await chat.ask('Which venues?')
    await chat.ask('And now?')
    expect(used(chat.messages()[1])).toMatchObject({ requests: 2, read: 2 })
    expect(used(chat.messages()[3])).toMatchObject({ requests: 1, read: 1 })
  })

  test('goes on counting once a card is answered', async () => {
    const chat = pretend([
      call('ask_user', {
        question: 'Which?',
        options: [{ label: 'BTC' }, { label: 'ETH' }],
      }),
      say('BTC it is.'),
    ])
    await chat.ask('Pick one')
    expect(used(chat.messages()[1])?.requests).toBe(1)
    await chat.answerCard({ choice: 'BTC' })
    expect(used(chat.messages()[1])?.requests).toBe(2)
  })
})

describe("orders after reading the web, with don't ask again on", () => {
  type Proposal = {
    readOutside: boolean
    autoApproval: { paper: boolean; live: boolean }
    message: string
  }
  const proposals = (messages: Array<UIMessage>) =>
    messages.flatMap(({ parts }) =>
      parts.flatMap((part) =>
        part.type === 'tool-place_order' && 'output' in part
          ? [part.output as Proposal]
          : [],
      ),
    )
  const order = (id: string) =>
    call(
      'place_order',
      { market: 'okx', pair: 'BTC-USDT', side: 'buy', size: 0.01 },
      id,
    )
  const page = { results: [{ title: 'BTC', url: 'https://x.test', text: '' }] }

  beforeEach(() => useTradeConsentStore.setState({ paper: true }))
  afterEach(() => useTradeConsentStore.setState({ paper: false }))

  test('one that came before runs by itself, one that came after waits', async () => {
    const chat = pretend(
      [
        order('before'),
        call('web_search', { query: 'btc' }),
        order('after'),
        say('Both are ready.'),
      ],
      { searchWeb: () => Promise.resolve(page) },
    )
    await chat.ask('Buy, read the news, buy')

    const [before, after] = proposals(chat.messages())
    expect(before.autoApproval.paper).toBe(true)
    expect(before.readOutside).toBe(false)
    expect(after.autoApproval.paper).toBe(false)
    expect(after.readOutside).toBe(true)
    expect(after.message).toContain('paused')
  })

  test('it stays that way when the message with the page is gone', async () => {
    const chat = pretend(
      [
        call('web_search', { query: 'btc' }),
        say('It is up.'),
        say('Sure.'),
        order('later'),
        say('Ready.'),
      ],
      { searchWeb: () => Promise.resolve(page) },
    )
    await chat.ask('Any news?')
    await chat.ask('Thanks')
    chat.forget(2)
    await chat.ask('Buy')
    expect(proposals(chat.messages())[0].readOutside).toBe(true)
  })

  test('a search that found no way to search changes nothing', async () => {
    const chat = pretend([
      call('web_search', { query: 'btc' }),
      order('after'),
      say('Ready.'),
    ])
    await chat.ask('Any news? Buy anyway')
    expect(proposals(chat.messages())[0].autoApproval.paper).toBe(true)
  })
})

describe('tools that arrive when a job needs them', () => {
  test('a set is asked for, used, and still there next time', async () => {
    const chat = pretend([
      call('open_tools', { sets: ['automation'] }),
      call('list_workflows', {}),
      say('None yet.'),
      say('Still none.'),
    ])
    await chat.ask('Which workflows do I have?')
    await chat.ask('Sure?')

    expect(chat.names(0)).not.toContain('list_workflows')
    expect(chat.names(1)).toContain('list_workflows')
    expect(chat.names(3)).toEqual(chat.names(1))
    // The guide comes once, with the tools it explains.
    const guides = chat
      .lines(3)
      .join()
      .match(/## What an alert is/g)
    expect(guides).toHaveLength(1)
  })

  test('the screen brings its own, guide included', async () => {
    const chat = pretend([say('Hi.'), say('Hi again.')])
    chat.screen.page = 'workflows'
    await chat.ask('Hello')
    await chat.ask('Hello again')
    expect(chat.names(0)).toContain('create_workflow')
    const guides = chat
      .lines(1)
      .join()
      .match(/## What a workflow is/g)
    expect(guides).toHaveLength(1)
  })

  test('a call to a tool it was not told about still lands', async () => {
    const chat = pretend([call('list_workflows', {}), say('None.')])
    await chat.ask('Workflows?')
    expect(chat.names(0)).not.toContain('list_workflows')
    expect(chat.lines(1).at(-1)).not.toContain('error-text')
    expect(chat.names(1)).toContain('list_workflows')
  })
})
