// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What one request to an AI cost its user, in dollars.
//
// OpenRouter and xAI put the bill in the answer, so theirs is exact. OpenAI and
// Anthropic say how many tokens it took and leave the sum to the reader, so it
// is worked out here from the prices they publish. That is an estimate and is
// always shown as one: a discount, credits or a regional surcharge is on the
// account, not in the answer.
//
// A model that is not in the list has no price here. Tokens are shown for it
// and no amount, because an amount that is wrong is worse than none. A new model
// gets its amount when its row is added, copied from the pages named below. This
// is what they said on 25 December 2026.
import type { AiRequestCost, AiRequestUsage } from '@pairlens/shared/ai-models'

/** US dollars per million tokens. */
type Rate = {
  input: number
  cached: number
  /** Text put in the cache. Only some requests ask for that. */
  cacheWrite: number
  output: number
}

type ListPrice = Rate & {
  /** A request that reads more than `over` tokens pays this for all of it. */
  long?: Rate & { over: number }
}

const rate = (
  input: number,
  cached: number,
  output: number,
  cacheWrite = input * 1.25,
): Rate => ({ input, cached, cacheWrite, output })

/** https://platform.claude.com/docs/en/about-claude/pricing */
export const ANTHROPIC_PRICES: Record<string, ListPrice> = {
  'claude-fable-5-2': rate(8, 0.2, 40),
  'claude-mythos-5-2': rate(8, 0.2, 40),
  'claude-opus-5-6': rate(4, 0.2, 20),
  'claude-sonnet-5-6': rate(2, 0.1, 10),
  'claude-haiku-5-5': {
    ...rate(0.1, 0.01, 0.5),
    long: { over: 100_000, ...rate(0.5, 0.05, 2.5) },
  },
  'claude-fable-5-1': rate(10, 0.25, 50),
  'claude-mythos-5-1': rate(10, 0.25, 50),
  'claude-fable-5': rate(10, 1, 50),
  'claude-mythos-5': rate(10, 1, 50),
  'claude-opus-5-5': rate(4, 0.2, 20),
  'claude-opus-5': rate(5, 0.5, 25),
  'claude-opus-4-8': rate(5, 0.5, 25),
  'claude-opus-4-7': rate(5, 0.5, 25),
  'claude-opus-4-6': rate(5, 0.5, 25),
  'claude-opus-4-5': rate(5, 0.5, 25),
  'claude-sonnet-5-5': rate(2, 0.1, 10),
  'claude-sonnet-5': rate(2, 0.2, 10),
  'claude-sonnet-4-6': rate(3, 0.3, 15),
  'claude-sonnet-4-5': rate(3, 0.3, 15),
  'claude-haiku-4-5': rate(1, 0.1, 5),
}

/** Above this, OpenAI doubles what it reads and adds half to what it writes. */
const OPENAI_LONG = 272_000

const openAiRate = (
  input: number,
  cached: number,
  output: number,
): ListPrice => ({
  ...rate(input, cached, output),
  long: {
    over: OPENAI_LONG,
    ...rate(input * 2, cached * 2, output * 1.5),
  },
})

/** https://developers.openai.com/docs/pricing, the standard tier. */
export const OPENAI_PRICES: Record<string, ListPrice> = {
  'gpt-6.3-astra': openAiRate(8, 0.4, 40),
  'gpt-6.2-sol': openAiRate(2, 0.1, 10),
  'gpt-6.1-terra': openAiRate(1, 0.05, 5),
  'gpt-6-luna': openAiRate(0.1, 0.01, 0.5),
}

/** `claude-haiku-4-5-20251001`, `gpt-6-luna-2026-07-01`: the same model, pinned. */
const PINNED = /-(?:\d{8}|\d{4}-\d{2}-\d{2})$/

/** Tokens times the vendor's published price, or null for an unknown model. */
export function costAtListPrice(
  prices: Record<string, ListPrice>,
  usage: AiRequestUsage,
): AiRequestCost | null {
  const id = usage.model.replace(PINNED, '')
  if (!Object.hasOwn(prices, id)) return null
  const price = prices[id]
  const { long } = price
  const paid = long && usage.input > long.over ? long : price
  const fresh = Math.max(0, usage.input - usage.cached - usage.cacheWrite)
  const usd =
    (fresh * paid.input +
      usage.cached * paid.cached +
      usage.cacheWrite * paid.cacheWrite +
      usage.output * paid.output) /
    1e6
  return { usd, estimated: true }
}

function amount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null
}

/**
 * OpenRouter bills in credits, and a credit is a dollar. On the user's own key
 * with a vendor its `cost` is only OpenRouter's fee; the vendor's bill comes on
 * top and is written next to it.
 */
export function openRouterCost({ raw }: AiRequestUsage): AiRequestCost | null {
  const cost = amount(raw?.['cost'])
  if (cost === null) return null
  if (raw?.['is_byok'] !== true) return { usd: cost, estimated: false }
  const details = raw['cost_details'] as Record<string, unknown> | undefined
  const upstream = amount(details?.['upstream_inference_cost'])
  // Without the vendor's part, the fee alone would pass for the whole.
  return upstream === null ? null : { usd: cost + upstream, estimated: false }
}

/** xAI counts in ten-billionths of a dollar. */
export function xaiCost({ raw }: AiRequestUsage): AiRequestCost | null {
  const ticks = amount(raw?.['cost_in_usd_ticks'])
  return ticks === null ? null : { usd: ticks / 1e10, estimated: false }
}
