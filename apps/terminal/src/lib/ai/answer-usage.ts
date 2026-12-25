// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What an answer took from the user's own AI account.
 *
 * One answer is many requests: every tool call sends the conversation again.
 * They are added up as they end, so an answer somebody stopped still says what
 * it had used by then. It rides in the message's metadata like the name of who
 * answered, and is kept with the thread.
 *
 * An amount is only ever the whole amount. One request without a known price
 * and the answer shows its tokens instead, because half a bill reads as a bill.
 */
import type { LanguageModelUsage, UIMessage } from 'ai'
import type { AiChoice } from './ai-choice'

export type AnswerUsage = {
  requests: number
  /** Tokens it read, the cached ones included. */
  read: number
  cached: number
  /** Tokens it wrote, its reasoning included. */
  written: number
  /** Dollars, or null when nobody says. */
  usd: number | null
  /** Worked out from published prices instead of read off the bill. */
  estimated: boolean
}

/** Add one finished request. A server that counts nothing adds nothing. */
export function withRequest(
  soFar: AnswerUsage | null,
  usage: LanguageModelUsage,
  { provider, model }: AiChoice,
): AnswerUsage | null {
  const input = usage.inputTokens ?? 0
  const output = usage.outputTokens ?? 0
  if (input + output === 0) return soFar
  const cached = usage.inputTokenDetails.cacheReadTokens ?? 0
  const cost =
    provider.costOf?.({
      model: model.id,
      input,
      cached,
      cacheWrite: usage.inputTokenDetails.cacheWriteTokens ?? 0,
      output,
      raw: usage.raw,
    }) ?? null
  const usd = soFar ? soFar.usd : 0
  return {
    requests: (soFar?.requests ?? 0) + 1,
    read: (soFar?.read ?? 0) + input,
    cached: (soFar?.cached ?? 0) + cached,
    written: (soFar?.written ?? 0) + output,
    usd: usd === null || cost === null ? null : usd + cost.usd,
    estimated: (soFar?.estimated ?? false) || (cost?.estimated ?? false),
  }
}

export function readAnswerUsage(
  message: UIMessage | undefined,
): AnswerUsage | null {
  if (message?.role !== 'assistant') return null
  const usage = (
    message.metadata as { usage?: Partial<AnswerUsage> } | undefined
  )?.usage
  const count = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? value
      : 0
  if (!usage || count(usage.read) + count(usage.written) === 0) return null
  return {
    requests: count(usage.requests),
    read: count(usage.read),
    cached: count(usage.cached),
    written: count(usage.written),
    usd: typeof usage.usd === 'number' ? count(usage.usd) : null,
    estimated: usage.estimated === true,
  }
}

/** "12K", the way the language writes it. */
export function shortCount(value: number, language: string): string {
  return new Intl.NumberFormat(language, {
    notation: 'compact',
    maximumSignificantDigits: value < 1000 ? 3 : 2,
  }).format(value)
}

/**
 * "$0.04". Answers cost cents and fractions of them, so two figures that mean
 * something are kept, and next to nothing is said as such: "$0.00" would claim
 * it was free.
 */
export function dollars(usd: number, language: string): string {
  const format = (value: number, digits: number) =>
    new Intl.NumberFormat(language, {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: digits,
    }).format(value)
  if (usd === 0) return format(0, 2)
  if (usd < 0.001) return `< ${format(0.001, 3)}`
  return format(usd, usd < 0.1 ? 3 : 2)
}
