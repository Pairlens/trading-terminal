// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ChatGPT: an ai:inference provider that runs on the user's own ChatGPT plan,
// through OpenAI's "Sign in with ChatGPT". No API key and no API billing: the
// user signs in at OpenAI and the requests count against their plan.
//
// Desktop only. The sign-in ends on a loopback address, which a browser tab
// cannot listen on, so a browser build never installs this plugin (see
// `lib/plugins/bootstrap-bundle.ts` in the terminal).
//
// The plugin never sees the session. The host signs the user in, keeps the
// refresh token in the OS keychain, and hands over `accessToken()`, which
// answers with a token that works right now. What lives here is the shape of a
// request: plan usage accepts a narrower Responses API than an API key does.
//
//   - `store: false` and `stream: true`, always. A one-shot completion is a
//     stream read to its end.
//   - No sampling or output-length settings. Sending one is a 400.
//   - Instructions and developer messages, never a `system` item.
//   - Function tools only inside a namespace, and a replayed call has to name
//     the same one. A thread begun with another provider has calls without it.
//
// Requests go through the Rust side (`restFetch`). OpenAI answers a plan's
// token without `Access-Control-Allow-Origin` for the packaged app's origin
// (seen 2026-12-25), so its webview drops the answer as "Load failed". The
// model list that ends a sign-in is the first one to go.
import { restFetch } from '@pairlens/market-engine/http'
import { chatGptModels } from '../lib/ai-models'
import { loadOpenAi } from '../lib/ai-sdk-lazy'
import {
  SEARCH_INSTRUCTIONS,
  readResponsesOutput,
  requireSources,
  searchPrompt,
  within,
} from '../lib/vendor-web-search'
import { readSearchRequest } from '../lib/web-search'
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4Content,
  LanguageModelV4GenerateResult,
  LanguageModelV4Prompt,
  LanguageModelV4StreamPart,
  LanguageModelV4StreamResult,
} from '@ai-sdk/provider'
import type { AiModel } from '@pairlens/shared/ai-models'
import type {
  InferenceMessage,
  WebSearchRequest,
  WebSearchResponse,
} from '@pairlens/shared/plugin-types'
import type {
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

export const CHATGPT_API_URL = 'https://api.openai.com/v1'

/** Where a person sees and limits what Pairlens uses of their plan. */
export const CHATGPT_USAGE_URL = 'https://chatgpt.com/settings/usage'

/**
 * The host's side of the contract. `force` asks for a new token even if the
 * current one looks fresh, for the one case where the API says otherwise.
 */
export type ChatGptAccessToken = (options?: {
  force?: boolean
}) => Promise<string>

/** First word of the error when the sign-in itself is over. */
export const CHATGPT_SIGNED_OUT = 'chatgpt_signed_out'

const TOOL_NAMESPACE = {
  name: 'pairlens',
  description:
    'Tools that read and act in the Pairlens trading terminal the user has open.',
}

export const chatgptInferenceManifest: PluginManifest = {
  id: 'chatgpt-inference',
  name: 'ChatGPT',
  version: '0.1.0',
  author: 'Pairlens',
  description:
    'Your own ChatGPT plan, through OpenAI sign-in. Requests go straight from this device to OpenAI and count against your plan.',
  homepage: 'https://chatgpt.com',
  icon: '/posters/openai-inference.png',
  metadata: { family: 'ai-byok', requiresDesktop: true },
  capabilities: [
    {
      id: 'ai:inference',
      singleton: false,
      markets: ['*'],
      priority: 10,
      streaming: false,
    },
  ],
  config: {
    session: {
      type: 'secret',
      label: 'ChatGPT sign-in',
      required: true,
      managed: true,
    },
    model: {
      type: 'string',
      label: 'Model',
      required: false,
      default: '',
    },
  },
}

// ── Models ──────────────────────────────────────────────────────────

export type ChatGptModel = { slug: string; name: string }

/**
 * The models this account may use, in OpenAI's own order. Entries OpenAI does
 * not mean to be shown are left out.
 */
export async function listChatGptModels(
  accessToken: string,
  fetchImpl: typeof fetch = restFetch as typeof fetch,
): Promise<Array<ChatGptModel>> {
  const response = await fetchImpl(`${CHATGPT_API_URL}/models`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) throw await refusalOf(response)
  const body = (await response.json().catch(() => null)) as {
    models?: unknown
  } | null
  if (!Array.isArray(body?.models)) return []
  const out: Array<ChatGptModel> = []
  for (const entry of body.models as Array<Record<string, unknown> | null>) {
    const slug = entry?.['slug']
    if (typeof slug !== 'string' || !slug) continue
    if (entry?.['visibility'] !== 'list') continue
    const name = entry['display_name']
    out.push({ slug, name: typeof name === 'string' && name ? name : slug })
  }
  return out
}

// ── Refusals ────────────────────────────────────────────────────────

/**
 * A refusal with OpenAI's code as its first word. The interface only ever
 * receives an error's message, so the code has to be in it.
 */
export class ChatGptRequestError extends Error {
  constructor(
    readonly code: string,
    readonly status: number | null,
    detail: string,
  ) {
    super(detail ? `${code}: ${detail}` : code)
    this.name = 'ChatGptRequestError'
  }
}

const PLAN_CODE = /\b(?:subscription_sharing|chatpass_v2)_[a-z_]+/

/** Codes that say "ask again in a moment". Everything else is an answer. */
const TEMPORARY = new Set([
  'subscription_sharing_usage_unavailable',
  'subscription_sharing_user_unavailable',
])

function parse(text: string): Record<string, unknown> {
  try {
    const value = JSON.parse(text) as unknown
    return typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

/**
 * Read a failed response. Two body shapes exist: the API's `error` object, and
 * a bare `detail` from the check in front of it.
 */
async function refusalOf(response: Response): Promise<ChatGptRequestError> {
  const text = await response.text().catch(() => '')
  const body = parse(text)
  const error = (body['error'] ?? {}) as Record<string, unknown>
  const code =
    typeof error['code'] === 'string' && error['code']
      ? error['code']
      : (PLAN_CODE.exec(text)?.[0] ?? `http_${response.status}`)
  const parts = [error['message'], error['param'], body['detail']].filter(
    (part): part is string => typeof part === 'string' && part !== '',
  )
  return new ChatGptRequestError(code, response.status, parts.join(' '))
}

/**
 * A usage limit can also arrive after the stream has opened. The SDK's error
 * carries OpenAI's code somewhere inside it, not in its message.
 */
function withPlanCode(error: unknown): unknown {
  if (error instanceof ChatGptRequestError) return error
  const message = error instanceof Error ? error.message : ''
  // Already readable. Left as it is, because the SDK's own error also says
  // whether the request is worth repeating.
  if (PLAN_CODE.test(message)) return error
  let code: string | undefined
  if (typeof error === 'object' && error !== null) {
    try {
      const { cause, data, responseBody } = error as Record<string, unknown>
      code = PLAN_CODE.exec(
        JSON.stringify([error, cause, data, responseBody]),
      )?.[0]
    } catch {
      // Not serialisable: there is no code to find.
    }
  }
  return code ? new ChatGptRequestError(code, null, message) : error
}

// ── Requests ────────────────────────────────────────────────────────

/**
 * `fetch` with the user's token on it. One retry with a fresh token on a 401:
 * a token can be withdrawn before its hour is up.
 */
function authorizedFetch(accessToken: ChatGptAccessToken): typeof fetch {
  const send = async (
    input: RequestInfo | URL,
    init: RequestInit | undefined,
    force: boolean,
  ): Promise<Response> => {
    const headers = new Headers(init?.headers)
    headers.set('Authorization', `Bearer ${await accessToken({ force })}`)
    return restFetch(input, { ...init, headers })
  }
  const authorized = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    let response = await send(input, init, false)
    if (response.status === 401) response = await send(input, init, true)
    if (response.ok) return response
    const refusal = await refusalOf(response)
    if (response.status < 500 && !TEMPORARY.has(refusal.code)) throw refusal
    // Handed back as a response so the SDK's own bounded retry applies.
    return new Response(
      JSON.stringify({
        error: {
          message: refusal.message,
          type: 'server_error',
          code: refusal.code,
        },
      }),
      {
        status: response.status,
        headers: { 'Content-Type': 'application/json' },
      },
    )
  }
  return authorized as typeof fetch
}

/** Give every function call in the history the namespace its tool now has. */
function namespacedPrompt(
  prompt: LanguageModelV4Prompt,
): LanguageModelV4Prompt {
  return prompt.map((message) => {
    if (message.role !== 'assistant') return message
    return {
      ...message,
      content: message.content.map((part) =>
        part.type === 'tool-call' && !part.providerExecuted
          ? {
              ...part,
              providerOptions: {
                ...part.providerOptions,
                openai: {
                  ...part.providerOptions?.['openai'],
                  namespace: TOOL_NAMESPACE.name,
                },
              },
            }
          : part,
      ),
    }
  })
}

/** The history without the model's own (encrypted) reasoning. */
function withoutReasoning(
  prompt: LanguageModelV4Prompt,
): LanguageModelV4Prompt {
  return prompt.map((message) =>
    message.role === 'assistant'
      ? {
          ...message,
          content: message.content.filter((part) => part.type !== 'reasoning'),
        }
      : message,
  )
}

/** Rewrite a call into what plan usage accepts. Exported for the tests. */
export function planCallOptions(
  options: LanguageModelV4CallOptions,
): LanguageModelV4CallOptions {
  const {
    maxOutputTokens: _maxOutputTokens,
    temperature: _temperature,
    topP: _topP,
    topK: _topK,
    seed: _seed,
    stopSequences: _stopSequences,
    presencePenalty: _presencePenalty,
    frequencyPenalty: _frequencyPenalty,
    ...rest
  } = options
  return {
    ...rest,
    prompt: namespacedPrompt(options.prompt),
    tools: options.tools?.map((tool) =>
      tool.type === 'function'
        ? {
            ...tool,
            providerOptions: {
              ...tool.providerOptions,
              openai: {
                ...tool.providerOptions?.['openai'],
                namespace: TOOL_NAMESPACE,
              },
            },
          }
        : tool,
    ),
    providerOptions: {
      ...options.providerOptions,
      openai: {
        ...options.providerOptions?.['openai'],
        // Also what makes the SDK send the history itself rather than
        // references to items OpenAI was told not to keep.
        store: false,
        systemMessageMode: 'developer',
      },
    },
  }
}

/** Read a stream to its end, for callers that want one answer. */
async function collect(
  result: LanguageModelV4StreamResult,
): Promise<LanguageModelV4GenerateResult> {
  const content: Array<LanguageModelV4Content> = []
  const open = new Map<
    string,
    Extract<LanguageModelV4Content, { type: 'text' | 'reasoning' }>
  >()
  let warnings: LanguageModelV4GenerateResult['warnings'] = []
  let response: LanguageModelV4GenerateResult['response']
  let finish: Extract<LanguageModelV4StreamPart, { type: 'finish' }> | null =
    null

  const reader = result.stream.getReader()
  for (;;) {
    const { done, value: part } = await reader.read()
    if (done) break
    switch (part.type) {
      case 'stream-start':
        warnings = part.warnings
        break
      case 'response-metadata': {
        const { type: _type, ...metadata } = part
        response = { ...metadata, headers: result.response?.headers }
        break
      }
      case 'text-start':
      case 'reasoning-start': {
        const block = {
          type: part.type === 'text-start' ? 'text' : 'reasoning',
          text: '',
          providerMetadata: part.providerMetadata,
        } as const
        open.set(part.id, block)
        content.push(block)
        break
      }
      case 'text-delta':
      case 'reasoning-delta': {
        const block = open.get(part.id)
        if (block) block.text += part.delta
        break
      }
      case 'text-end':
      case 'reasoning-end': {
        const block = open.get(part.id)
        if (block && part.providerMetadata) {
          block.providerMetadata = part.providerMetadata
        }
        break
      }
      case 'tool-call':
      case 'tool-result':
      case 'source':
      case 'file':
        content.push(part)
        break
      case 'finish':
        finish = part
        break
      case 'error':
        throw part.error
    }
  }
  if (!finish) throw new Error('ChatGPT: the answer was cut off')
  return {
    content,
    finishReason: finish.finishReason,
    usage: finish.usage,
    providerMetadata: finish.providerMetadata,
    request: result.request,
    response,
    warnings,
  }
}

/** The SDK's Responses model, held to what plan usage accepts. */
export function createPlanModel(inner: LanguageModelV4): LanguageModelV4 {
  const doStream = async (
    options: LanguageModelV4CallOptions,
  ): Promise<LanguageModelV4StreamResult> => {
    const call = planCallOptions(options)
    let result: LanguageModelV4StreamResult
    try {
      result = await inner.doStream(call)
    } catch (error) {
      // Reasoning is sealed for the account that produced it. After a switch
      // of accounts an old thread still carries the previous one's.
      if (
        !(error instanceof ChatGptRequestError) ||
        error.code !== 'invalid_encrypted_content'
      ) {
        throw withPlanCode(error)
      }
      result = await inner.doStream({
        ...call,
        prompt: withoutReasoning(call.prompt),
      })
    }
    return {
      ...result,
      stream: result.stream.pipeThrough(
        new TransformStream<
          LanguageModelV4StreamPart,
          LanguageModelV4StreamPart
        >({
          transform(part, controller) {
            controller.enqueue(
              part.type === 'error'
                ? { ...part, error: withPlanCode(part.error) }
                : part,
            )
          },
        }),
      ),
    }
  }
  return {
    specificationVersion: 'v4',
    provider: inner.provider,
    modelId: inner.modelId,
    supportedUrls: inner.supportedUrls,
    doStream,
    doGenerate: async (options) => collect(await doStream(options)),
  }
}

// ── Web search ──────────────────────────────────────────────────────

/**
 * A web search on the plan. Plan usage only streams, so the finished items are
 * picked out of the stream. OpenAI leaves it to the plan and its workspace
 * whether search is allowed; a refusal arrives as an error like any other.
 */
async function searchOnPlan(
  send: typeof fetch,
  model: string,
  request: WebSearchRequest,
  signal: AbortSignal,
): Promise<WebSearchResponse> {
  const response = await send(`${CHATGPT_API_URL}/responses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      store: false,
      stream: true,
      input: [
        { role: 'developer', content: SEARCH_INSTRUCTIONS },
        { role: 'user', content: searchPrompt(request) },
      ],
      tools: [{ type: 'web_search' }],
      reasoning: { effort: 'low' },
    }),
    signal,
  })
  if (!response.ok) throw await refusalOf(response)
  const output: Array<unknown> = []
  for (const line of (await response.text()).split('\n')) {
    if (!line.startsWith('data:')) continue
    const event = parse(line.slice('data:'.length))
    if (event['type'] === 'response.output_item.done') {
      output.push(event['item'])
    } else if (
      event['type'] === 'response.failed' ||
      event['type'] === 'error'
    ) {
      const code = PLAN_CODE.exec(line)?.[0] ?? 'web_search_failed'
      throw new ChatGptRequestError(code, null, line.slice(0, 300))
    }
  }
  return requireSources(
    readResponsesOutput(output, readSearchRequest(request).maxResults),
    'ChatGPT',
  )
}

// ── Plugin ──────────────────────────────────────────────────────────

export function createChatgptInferencePlugin(
  manifest: PluginManifest,
): PluginInstance {
  let config: Record<string, unknown> = {}
  let accessToken: ChatGptAccessToken | null = null

  function requireToken(): ChatGptAccessToken {
    if (!accessToken) throw new Error(`${CHATGPT_SIGNED_OUT}: not signed in`)
    return accessToken
  }

  async function resolveModel(): Promise<string> {
    const configured = String(config['model'] ?? '').trim()
    if (configured) return configured
    const [first] = await listChatGptModels(await requireToken()())
    if (!first) {
      throw new Error('ChatGPT: no model selected. Pick one in the settings.')
    }
    return first.slug
  }

  async function listModels(): Promise<Array<AiModel>> {
    return chatGptModels(await listChatGptModels(await requireToken()()))
  }

  async function getLanguageModel(
    _purpose?: 'chat' | 'research',
    choice?: { model?: string },
  ): Promise<LanguageModelV4> {
    const token = requireToken()
    const [createOpenAI, model] = await Promise.all([
      loadOpenAi(),
      choice?.model?.trim() || resolveModel(),
    ])
    return createPlanModel(
      createOpenAI({
        baseURL: CHATGPT_API_URL,
        // The SDK insists on a key. `authorizedFetch` replaces the header.
        apiKey: 'chatgpt-sign-in',
        fetch: authorizedFetch(token),
      }).responses(model),
    )
  }

  async function searchWeb(
    request: WebSearchRequest,
    options?: { model?: string; signal?: AbortSignal },
  ): Promise<WebSearchResponse> {
    const send = authorizedFetch(requireToken())
    const model = options?.model?.trim() || (await resolveModel())
    return within(options?.signal, (signal) =>
      searchOnPlan(send, model, request, signal),
    )
  }

  async function execute(params: PluginExecuteParams): Promise<unknown> {
    if (params.capability !== 'ai:inference') {
      throw new Error(
        `${manifest.id}: unsupported capability '${params.capability}'`,
      )
    }
    const messages = params.params['messages'] as Array<InferenceMessage>
    const model = await getLanguageModel()
    const result = await model.doGenerate({
      prompt: messages.map((message) =>
        message.role === 'system'
          ? { role: 'system', content: message.content }
          : {
              role: message.role,
              content: [{ type: 'text', text: message.content }],
            },
      ),
    })
    return {
      content: result.content
        .map((part) => (part.type === 'text' ? part.text : ''))
        .join(''),
      model: model.modelId,
      usage: {
        promptTokens: result.usage.inputTokens.total ?? 0,
        completionTokens: result.usage.outputTokens.total ?? 0,
      },
    }
  }

  async function initialize(cfg: Record<string, unknown>): Promise<void> {
    // No network here, as in every other provider. Without a sign-in it must
    // refuse, or it would win `ai:inference` with nothing behind it.
    if (typeof cfg['accessToken'] !== 'function') {
      throw new Error('ChatGPT: sign in from "Connect your AI" to use it.')
    }
    accessToken = cfg['accessToken'] as ChatGptAccessToken
    config = cfg
  }

  async function destroy(): Promise<void> {
    accessToken = null
    config = {}
  }

  return {
    manifest,
    status: 'installed',
    config,
    execute,
    getLanguageModel,
    listModels,
    searchWeb,
    initialize,
    destroy,
  }
}
