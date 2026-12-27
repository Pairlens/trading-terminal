// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The AI the user connected, asked to search the web: what leaves for each
// vendor, and what is made of the answer. Answers are the shapes the vendors
// document (December 2026). None of this has a real key behind it.
import { afterEach, describe, expect, test } from 'bun:test'
import {
  anthropicInferenceManifest,
  createAnthropicInferencePlugin,
} from '../anthropic-inference'
import {
  chatgptInferenceManifest,
  createChatgptInferencePlugin,
} from '../chatgpt-inference'
import {
  createDeepseekInferencePlugin,
  deepseekInferenceManifest,
} from '../deepseek-inference'
import {
  createOpenaiInferencePlugin,
  openaiInferenceManifest,
} from '../openai-inference'
import {
  createOpenrouterInferencePlugin,
  openrouterInferenceManifest,
} from '../openrouter-inference'
import {
  createXaiInferencePlugin,
  xaiInferenceManifest,
} from '../xai-inference'
import type { PluginInstance } from '@pairlens/plugin-system/types'

type Sent = {
  url: string
  headers: Headers
  body: Record<string, any>
}

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

/** Answer each request in turn, the last answer for every one after it. */
function vendor(...answers: Array<{ status?: number; body: unknown }>) {
  const sent: Array<Sent> = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const answer = answers[Math.min(sent.length, answers.length - 1)]
    sent.push({
      url: String(input),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)),
    })
    return new Response(
      typeof answer.body === 'string'
        ? answer.body
        : JSON.stringify(answer.body),
      { status: answer.status ?? 200 },
    )
  }) as typeof fetch
  return sent
}

async function connected(plugin: PluginInstance): Promise<PluginInstance> {
  await plugin.initialize?.({ apiKey: 'key', model: 'their-pick' })
  return plugin
}

const REQUEST = {
  objective: 'ETH ETF flows this week',
  search_queries: ['ethereum etf flows', 'eth etf inflows december 2026'],
}

function cited(text: string, pages: Array<[needle: string, url: string]>) {
  return {
    output: [
      { type: 'web_search_call', status: 'completed' },
      {
        type: 'message',
        content: [
          {
            type: 'output_text',
            text,
            annotations: pages.map(([needle, url], index) => ({
              type: 'url_citation',
              start_index: text.indexOf(needle),
              end_index: text.indexOf(needle) + needle.length,
              url,
              title: String(index + 1),
            })),
          },
        ],
      },
    ],
  }
}

const FLOWS = cited(
  [
    '- **23 Dec 2026**: ETH funds took in $210M ([farside.co.uk](https://farside.co.uk/eth)).',
    '- 22 Dec 2026: outflows of $40M. [[2]](https://www.theblock.co/etf_(eth))',
  ].join('\n'),
  [
    ['([farside', 'https://farside.co.uk/eth'],
    ['[[2]]', 'https://www.theblock.co/etf_(eth)'],
  ],
)

const FLOW_RESULTS = [
  {
    url: 'https://farside.co.uk/eth',
    title: 'farside.co.uk',
    excerpt: '23 Dec 2026: ETH funds took in $210M.',
    publishDate: null,
  },
  {
    url: 'https://www.theblock.co/etf_(eth)',
    title: 'theblock.co',
    excerpt: '22 Dec 2026: outflows of $40M.',
    publishDate: null,
  },
]

describe('a web search on the AI that is connected', () => {
  test('OpenAI: its smallest model, forced to search, and nothing kept', async () => {
    const sent = vendor({ body: FLOWS })
    const plugin = await connected(
      createOpenaiInferencePlugin(openaiInferenceManifest),
    )
    const { results } = await plugin.searchWeb!(REQUEST, {
      model: 'gpt-6.2-sol',
    })

    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe('https://api.openai.com/v1/responses')
    expect(sent[0].headers.get('authorization')).toBe('Bearer key')
    expect(sent[0].body).toMatchObject({
      model: 'gpt-6-luna',
      store: false,
      tools: [{ type: 'web_search' }],
      tool_choice: 'required',
      max_tool_calls: 3,
      reasoning: { effort: 'low' },
    })
    expect(sent[0].body['input'][1].content).toContain(REQUEST.objective)
    expect(sent[0].body['input'][1].content).toContain('ethereum etf flows')
    expect(results).toEqual(FLOW_RESULTS)
  })

  test('OpenRouter and xAI speak the same API with their own tool', async () => {
    const sent = vendor({ body: FLOWS })
    const openrouter = await connected(
      createOpenrouterInferencePlugin(openrouterInferenceManifest),
    )
    const xai = await connected(createXaiInferencePlugin(xaiInferenceManifest))
    expect((await openrouter.searchWeb!(REQUEST)).results).toEqual(FLOW_RESULTS)
    expect((await xai.searchWeb!(REQUEST)).results).toEqual(FLOW_RESULTS)
    expect(
      sent.map(({ url, body }) => [url, body['model'], body['tools']]),
    ).toEqual([
      [
        'https://openrouter.ai/api/v1/responses',
        'openai/gpt-6-luna',
        [{ type: 'openrouter:web_search' }],
      ],
      ['https://api.x.ai/v1/responses', 'grok-4.3', [{ type: 'web_search' }]],
    ])
  })

  test('Anthropic: a limit on the searches, and the text put back together', async () => {
    const sent = vendor({
      body: {
        stop_reason: 'end_turn',
        content: [
          { type: 'text', text: "I'll look that up." },
          { type: 'server_tool_use', id: 's1', name: 'web_search', input: {} },
          {
            type: 'web_search_tool_result',
            tool_use_id: 's1',
            content: [
              {
                type: 'web_search_result',
                url: 'https://farside.co.uk/eth',
                title: 'ETH ETF flows',
                page_age: 'December 23, 2026',
                encrypted_content: 'x',
              },
            ],
          },
          { type: 'text', text: '- 23 Dec 2026: ' },
          {
            type: 'text',
            text: 'ETH funds took in $210M',
            citations: [
              {
                type: 'web_search_result_location',
                url: 'https://farside.co.uk/eth',
                title: 'ETH ETF flows',
                cited_text: 'Total 210',
              },
            ],
          },
          { type: 'text', text: ', the most in a month.\n- Nothing else.' },
        ],
      },
    })
    const plugin = await connected(
      createAnthropicInferencePlugin(anthropicInferenceManifest),
    )
    const { results } = await plugin.searchWeb!(REQUEST)
    expect(sent[0].headers.get('x-api-key')).toBe('key')
    expect(sent[0].body).toMatchObject({
      model: 'claude-haiku-5-5',
      output_config: { effort: 'low' },
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
    })
    expect(results).toEqual([
      {
        url: 'https://farside.co.uk/eth',
        title: 'ETH ETF flows',
        excerpt: '23 Dec 2026: ETH funds took in $210M, the most in a month.',
        publishDate: 'December 23, 2026',
      },
    ])
  })

  test('Anthropic: a pause is picked up, a failed search is named', async () => {
    const paused = { type: 'server_tool_use', id: 's1', name: 'web_search' }
    const sent = vendor(
      { body: { stop_reason: 'pause_turn', content: [paused] } },
      {
        body: {
          stop_reason: 'end_turn',
          content: [
            {
              type: 'web_search_tool_result',
              content: {
                type: 'web_search_tool_result_error',
                error_code: 'too_many_requests',
              },
            },
            { type: 'text', text: 'The search failed.' },
          ],
        },
      },
    )
    const plugin = await connected(
      createAnthropicInferencePlugin(anthropicInferenceManifest),
    )
    await expect(plugin.searchWeb!(REQUEST)).rejects.toThrow(
      'too_many_requests',
    )
    await Bun.sleep(1)
    expect(sent[1].body['messages'][1]).toEqual({
      role: 'assistant',
      content: [paused],
    })
  })

  test('ChatGPT: streamed, on the model that answers, read from its items', async () => {
    const [, message] = FLOWS.output
    const sent = vendor({
      body: [
        `data: ${JSON.stringify({ type: 'response.output_item.done', item: message })}`,
        'data: {"type":"response.completed","response":{"output":[]}}',
        '',
      ].join('\n\n'),
    })
    const plugin = createChatgptInferencePlugin(chatgptInferenceManifest)
    await plugin.initialize?.({ accessToken: async () => 'plan-token' })
    const { results } = await plugin.searchWeb!(REQUEST, {
      model: 'gpt-6.3-sol',
    })
    expect(sent[0].headers.get('authorization')).toBe('Bearer plan-token')
    expect(sent[0].body).toMatchObject({
      model: 'gpt-6.3-sol',
      store: false,
      stream: true,
      tools: [{ type: 'web_search' }],
    })
    // Plan usage refuses a system item.
    expect(sent[0].body['input'][0].role).toBe('developer')
    expect(results).toEqual(FLOW_RESULTS)
  })

  test('an account closed to the small model is asked again on its own', async () => {
    const sent = vendor(
      { status: 403, body: { error: { message: 'no access to gpt-6-luna' } } },
      { body: FLOWS },
    )
    const plugin = await connected(
      createOpenaiInferencePlugin(openaiInferenceManifest),
    )
    await plugin.searchWeb!(REQUEST, { model: 'gpt-4.1' })
    expect(sent.map(({ body }) => body['model'])).toEqual([
      'gpt-6-luna',
      'gpt-4.1',
    ])
    // It may be a model that does not think.
    expect(sent[1].body).not.toHaveProperty('reasoning')
  })

  test('a refused key and an empty balance are not asked twice', async () => {
    for (const status of [401, 429]) {
      const sent = vendor({ status, body: { error: { message: 'no' } } })
      const plugin = await connected(
        createOpenaiInferencePlugin(openaiInferenceManifest),
      )
      let message = ''
      await plugin.searchWeb!(REQUEST).catch((error: Error) => {
        message = error.message
      })
      expect(message).toContain(String(status))
      expect(sent).toHaveLength(1)
    }
  })

  test('an answer with no source is an error, not an empty list', async () => {
    vendor({ body: cited('ETH funds took in $210M.', []) })
    const plugin = await connected(
      createOpenaiInferencePlugin(openaiInferenceManifest),
    )
    await expect(plugin.searchWeb!(REQUEST)).rejects.toThrow(
      'nothing it could cite',
    )
  })

  test('an AI that cannot search does not say it can', () => {
    const plugin = createDeepseekInferencePlugin(deepseekInferenceManifest)
    expect(plugin.searchWeb).toBeUndefined()
  })
})
