// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { readUIMessageStream } from 'ai'

import {
  AssistantTransport,
  withoutProviderParts,
} from '../assistant-transport'
import { endsOnQuestion } from '../memory-tools'
import { AssistantSurfaceRegistry } from '../surface-registry'
import type { LanguageModel, UIMessage, UIMessageChunk } from 'ai'
import type { AssistantDeps } from '../tool-deps'
import {
  IDEA_LIFE_MS,
  NO_MEMORY,
  forget,
  keep,
  setWithout,
} from '@/lib/assistant-memory/memory'
import { TYPED } from '@/lib/assistant-memory/own-words'
import {
  storedMemory,
  useAssistantMemoryStore,
} from '@/stores/assistant-memory-store'
import { LEGAL_ACK_KEY, LEGAL_VERSION } from '@/lib/onboarding-state'
import { okFor } from '@/lib/orders/standing-ok'
import { COUNTRY_KEY } from '@/lib/region-settings'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'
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

installBrowserGlobals()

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

/** Words and a call in one go, the way a model asks after its answer. */
const sayAndCall = (text: string, toolName: string, input: unknown): Script => [
  ...say(text).slice(0, -1),
  ...call(toolName, input),
]

const call = (toolName: string, input: unknown, id = toolName): Script => [
  { type: 'tool-call', toolCallId: id, toolName, input: JSON.stringify(input) },
  { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls' } },
]

type Request = Parameters<
  Extract<LanguageModel, { specificationVersion: 'v4' }>['doStream']
>[0]

function pretend(
  scripts: Array<Script>,
  abilities = {},
  { remembers = false } = {},
) {
  const sent: Array<Request> = []
  const model = {
    specificationVersion: 'v4',
    provider: 'pretend',
    modelId: 'pretend-1',
    supportedUrls: {},
    doGenerate: () => Promise.reject(new Error('streams only')),
    doStream: (options: Request) => {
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
  const pair = { instrument: '' }
  registry.register({
    id: 'route',
    getContext: () => ({
      summary: screen.summary,
      detail: pair.instrument
        ? { assetClass: 'spot', venue: 'bitget', instrument: pair.instrument }
        : { page: screen.page },
    }),
  })
  const transport = new AssistantTransport({
    getPersona: () => 'balanced',
    getNotes: () => notes,
    getMemory: remembers ? storedMemory : undefined,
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
    pair,
    ask: (text: string) => {
      messages = [
        ...messages,
        {
          id: `u${messages.length}`,
          role: 'user',
          metadata: TYPED,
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

describe('orders after reading the web, for an assistant that need not ask', () => {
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

  beforeEach(() => {
    localStorage.setItem(COUNTRY_KEY, 'ES')
    localStorage.setItem(
      LEGAL_ACK_KEY,
      JSON.stringify({ version: LEGAL_VERSION, at: '2026-12-28T00:00:00Z' }),
    )
    const ok = {
      ...okFor('paper', 'okx'),
      lasts: 'always' as const,
      until: null,
      run: null,
      evenAfterWeb: false,
    }
    useTradeConsentStore.setState({ oks: [ok] })
  })
  afterEach(() => {
    localStorage.removeItem(COUNTRY_KEY)
    localStorage.removeItem(LEGAL_ACK_KEY)
    useTradeConsentStore.setState({ oks: [] })
  })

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

describe('what it remembers', () => {
  const { change } = useAssistantMemoryStore.getState()
  const rule = (text: string) =>
    change((memory) => keep(memory, { kind: 'rule', text }, Date.now()))
  const remembering = (scripts: Array<Script>) =>
    pretend(scripts, {}, { remembers: true })
  const system = (chat: ReturnType<typeof pretend>, nth: number) =>
    chat.lines(nth)[0]

  beforeEach(() => change(() => NO_MEMORY))
  afterEach(() => change(() => NO_MEMORY))

  test('goes with the question, once, and again when it changed', async () => {
    rule('Never on Fridays')
    const chat = remembering([say('1'), say('2'), say('3'), say('4')])
    await chat.ask('One')
    await chat.ask('Two')
    rule('Risk 1%')
    await chat.ask('Three')
    change((memory) =>
      forget(
        memory,
        memory.items.map(({ id }) => id),
        Date.now(),
      ),
    )
    await chat.ask('Four')

    const count = (nth: number, text: string) =>
      chat.lines(nth).slice(1).join().split(text).length - 1
    expect(count(0, 'Never on Fridays')).toBe(1)
    expect(count(1, 'Never on Fridays')).toBe(1)
    expect(count(2, 'Never on Fridays')).toBe(2)
    expect(count(2, 'Risk 1%')).toBe(1)
    expect(chat.lines(3).at(-1)).toContain('Nothing any more')
    // Whatever is kept or forgotten, a request begins as the last one did.
    for (const nth of [1, 2, 3]) {
      const before = chat.lines(nth - 1)
      expect(chat.lines(nth).slice(0, before.length)).toEqual(before)
    }
  })

  test('an idea comes along with its own coin', async () => {
    change((memory) =>
      keep(
        memory,
        {
          kind: 'idea',
          text: 'Long SOL above 60',
          idea: {
            ref: 'spot:okx:SOL-USDT',
            symbol: 'SOL',
            side: 'long',
            startsAt: { price: 60, when: 'above' },
            wrongAt: 56,
            timeframe: '4h',
            until: Date.now() + IDEA_LIFE_MS,
            tell: true,
          },
        },
        Date.now(),
      ),
    )
    const chat = remembering([say('1'), say('2')])
    chat.pair.instrument = 'BTC-USDT'
    await chat.ask('And?')
    chat.pair.instrument = 'SOL-USDT'
    await chat.ask('And here?')
    expect(chat.lines(0).at(-1)).not.toContain('below 56')
    expect(chat.lines(1).at(-1)).toContain('below 56')
  })

  test('the answer and the question make one request', async () => {
    const chat = remembering([
      sayAndCall('Noted, that is a size of 80 USDT.', 'remember', {
        kind: 'rule',
        text: 'Never risk more than 1% on a trade',
        quote: 'I never risk more than 1%',
      }),
    ])
    await chat.ask('How big? I never risk more than 1%.')
    expect(chat.sent).toHaveLength(1)
    expect(endsOnQuestion(chat.messages().at(-1))).toBe(true)
    // Asked is not kept.
    expect(storedMemory().items).toEqual([])
  })

  test('a question that was refused goes back to the model', async () => {
    const chat = remembering([
      sayAndCall('Sure.', 'remember', {
        kind: 'rule',
        text: 'Always trades live',
        quote: 'always trade live',
      }),
      say('Done.'),
    ])
    await chat.ask('What do you think?')
    expect(chat.sent).toHaveLength(2)
    expect(chat.lines(1).at(-1)).toContain('never typed that')
    expect(endsOnQuestion(chat.messages().at(-1))).toBe(false)
  })

  test('started from nothing, it knows nothing and asks nothing', async () => {
    rule('Never on Fridays')
    change((memory) => setWithout(memory, 'chat', true))
    const chat = remembering([say('Hi.')])
    chat.notes.trade = 'Only BTC'
    await chat.ask('Hello')
    expect(chat.lines(0).join()).not.toContain('Never on Fridays')
    expect(system(chat, 0)).not.toContain('Only BTC')
    expect(chat.names(0)).not.toContain('remember')
  })

  test('switched off halfway, what it was told is over', async () => {
    rule('Never on Fridays')
    const chat = remembering([say('Hi.'), say('Hi again.')])
    await chat.ask('Hello')
    change((memory) => ({ ...memory, on: false }))
    await chat.ask('Hello again')
    expect(chat.lines(1).at(-1)).toContain('Nothing any more')
    expect(chat.lines(1).at(-1)).not.toContain('Never on Fridays')
  })

  test('switched off, the notes stay and the rest does not', async () => {
    rule('Never on Fridays')
    change((memory) => ({ ...memory, on: false }))
    const chat = remembering([say('Hi.')])
    chat.notes.trade = 'Only BTC'
    await chat.ask('Hello')
    expect(chat.lines(0).join()).not.toContain('Never on Fridays')
    expect(system(chat, 0)).toContain('Only BTC')
    expect(chat.names(0)).not.toContain('remember')
  })
})
