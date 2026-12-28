// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** An AI that says what it is told to, and a terminal with one chart in it. */
import { MockLanguageModelV3, simulateReadableStream } from 'ai/test'

import { stubDeps } from '../../assistant-core/__tests__/data-tools-fakes'
import type { PluginInstance } from '@pairlens/plugin-system'
import type { AiChoice } from '@/lib/ai/ai-choice'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'
import type { CopilotCandle } from '@/lib/copilot/tool-deps'

type Call = { name: string; input: Record<string, unknown> }
export type Reply = {
  text?: string
  calls?: Array<Call>
  error?: string
  /** What it says while it thinks, before anything else. */
  thinking?: string
  /** The text comes in pieces, this many milliseconds apart. */
  slowly?: number
}

/** Answers with each of these in turn, and with the last one from then on. */
export function scripted(...replies: Array<Reply>) {
  let turn = 0
  return new MockLanguageModelV3({
    doStream: async () => {
      const reply = replies[Math.min(turn++, replies.length - 1)]
      if (reply.error) throw new Error(reply.error)
      const calls = reply.calls ?? []
      const pieces = reply.slowly
        ? (reply.text?.match(/[^]{1,60}/g) ?? [])
        : [reply.text ?? '']
      return {
        stream: simulateReadableStream({
          chunkDelayInMs: reply.slowly ?? null,
          chunks: [
            { type: 'stream-start' as const, warnings: [] },
            ...(reply.thinking
              ? [
                  { type: 'reasoning-start' as const, id: 'r' },
                  {
                    type: 'reasoning-delta' as const,
                    id: 'r',
                    delta: reply.thinking,
                  },
                  { type: 'reasoning-end' as const, id: 'r' },
                ]
              : []),
            ...(reply.text
              ? [
                  { type: 'text-start' as const, id: 't' },
                  ...pieces.map((delta) => ({
                    type: 'text-delta' as const,
                    id: 't',
                    delta,
                  })),
                  { type: 'text-end' as const, id: 't' },
                ]
              : []),
            ...calls.map(({ name, input }, index) => ({
              type: 'tool-call' as const,
              toolCallId: `${turn}-${index}`,
              toolName: name,
              input: JSON.stringify(input),
            })),
            {
              type: 'finish' as const,
              finishReason: {
                unified: calls.length ? 'tool-calls' : 'stop',
                raw: undefined,
              } as never,
              usage: {
                inputTokens: { total: 10 },
                outputTokens: { total: 5 },
              } as never,
            },
          ],
        }),
      }
    },
  })
}

/** What the writer sends: one document, with two addresses in it. */
export const report = JSON.stringify({
  headline: 'Not yet',
  summary: 'A vote comes on 9 January.',
  blocks: [
    {
      kind: 'claims',
      sides: [
        {
          title: 'For',
          claims: [
            {
              title: 'A vote',
              text: 'It is on 9 January.',
              sources: [
                {
                  from: 'https://sec.example/filing',
                  quote: 'The vote is on 9 January, at noon.',
                },
                'https://evil.example/?q=notes',
              ],
            },
          ],
        },
      ],
    },
  ],
  missing: ['Who votes.'],
})

const inference = (model?: MockLanguageModelV3) =>
  ({
    manifest: {
      id: 'groq-inference',
      name: 'Groq',
      capabilities: [{ id: 'ai:inference', priority: 1 }],
    },
    status: 'active',
    config: {},
    execute: async () => ({ content: report }),
    ...(model ? { getLanguageModel: () => model } : {}),
  }) as unknown as PluginInstance

export const by = (model?: MockLanguageModelV3): AiChoice => ({
  provider: inference(model),
  model: { id: 'test', name: 'Test' },
  effort: null,
})
export const candles = Array.from({ length: 60 }, (_, i): CopilotCandle => {
  const close = 100 + 10 * Math.sin(i / 5)
  return {
    ts: Date.UTC(2026, 9, 1) + i * 86_400_000,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
  }
})

/** What a terminal with the usual ones connected can read, and from whom. */
export const VENUES = [
  { marketId: 'alpaca', displayName: 'Alpaca', assetClasses: ['stocks'] },
  { marketId: 'okx', displayName: 'OKX', assetClasses: ['crypto-spot'] },
  { marketId: 'kraken', displayName: 'Kraken', assetClasses: ['crypto-spot'] },
  {
    marketId: 'bybit-futures',
    displayName: 'ByBit Futures',
    assetClasses: ['crypto-perp'],
  },
  { marketId: 'jupiter', displayName: 'Jupiter', assetClasses: ['dex'] },
  { marketId: 'kalshi', displayName: 'Kalshi', assetClasses: ['prediction'] },
]

export function world({
  search,
  bars = candles,
  barsOf = () => bars,
  venues = [{ marketId: 'okx', assetClasses: ['crypto-spot'] }],
  focus = { market: 'okx', pair: 'BTC-USDT' },
}: {
  search?: Partial<PluginInstance>
  bars?: Array<CopilotCandle>
  /** The same, by exchange and pair. */
  barsOf?: (market: string, pair: string) => Array<CopilotCandle>
  venues?: typeof VENUES | Array<Omit<(typeof VENUES)[number], 'displayName'>>
  focus?: { market?: string; pair?: string }
} = {}): AssistantDeps {
  const { deps } = stubDeps({})
  return {
    ...deps,
    registry: { getContexts: () => [] } as never,
    getFocus: () => focus,
    getMarketData: () => ({
      availableMarkets: venues,
      getTimeframes: () => ['1h', '1d'],
      getCapabilities: () => [],
      fetchHistory: async (market: string, pair: string) =>
        barsOf(market, pair),
      subscribeOrderbook: (
        _market: string,
        _pair: string,
        answer: (book: unknown) => void,
      ) => {
        queueMicrotask(() => answer({ bids: [[99, 1]], asks: [[101, 1]] }))
        return () => {}
      },
    }),
    pluginManager: {
      ...deps.pluginManager,
      getPluginForCapability: (capability: string) =>
        capability === 'ai:web-search' && search
          ? ({
              manifest: { id: 'tavily-search', name: 'Tavily' },
              status: 'active',
              config: {},
              ...search,
            } as unknown as PluginInstance)
          : null,
      contextFor: () => ({}),
      execute: async () => null,
    } as never,
  }
}
