// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  classifyProviderError,
  providerErrorMessage,
  providerErrorReason,
} from '../provider-error'

/**
 * Real refusals, in the shapes the AI SDK hands them over: an error object
 * with a `statusCode` and the vendor's body as text. Each kind has its own
 * sentence and its own button in the conversation, so a misread here sends
 * someone to fix the wrong thing.
 */
const apiError = (statusCode: number, message: string, responseBody = '') => ({
  name: 'AI_APICallError',
  statusCode,
  message,
  responseBody,
})

describe('classifyProviderError', () => {
  test('a revoked or mistyped key is auth', () => {
    expect(
      classifyProviderError(
        apiError(401, 'Incorrect API key provided: sk-...'),
      ),
    ).toBe('auth')
    expect(classifyProviderError(apiError(403, 'Forbidden'))).toBe('auth')
    expect(
      classifyProviderError(
        apiError(400, 'API key not valid. Please pass a valid API key.'),
      ),
    ).toBe('auth')
    expect(classifyProviderError(apiError(401, 'invalid x-api-key'))).toBe(
      'auth',
    )
  })

  test('an empty balance is quota, even when the vendor says 429', () => {
    // OpenAI answers both an empty balance and a rate limit with 429.
    expect(
      classifyProviderError(
        apiError(
          429,
          'You exceeded your current quota, please check your plan and billing details.',
          '{"error":{"code":"insufficient_quota"}}',
        ),
      ),
    ).toBe('quota')
    expect(classifyProviderError(apiError(402, 'Payment Required'))).toBe(
      'quota',
    )
    expect(
      classifyProviderError(
        apiError(400, 'Your credit balance is too low to access the API.'),
      ),
    ).toBe('quota')
  })

  test('a plain 429 is a rate limit', () => {
    expect(classifyProviderError(apiError(429, 'Rate limit reached'))).toBe(
      'rate-limit',
    )
    expect(classifyProviderError(apiError(429, ''))).toBe('rate-limit')
    expect(
      classifyProviderError(apiError(503, 'The model is overloaded')),
    ).toBe('rate-limit')
  })

  test('a retired or unknown model is model, whatever the status', () => {
    expect(
      classifyProviderError(
        apiError(
          404,
          'The model `gpt-old` does not exist or you do not have access to it.',
        ),
      ),
    ).toBe('model')
    expect(classifyProviderError(apiError(400, 'model_not_found'))).toBe(
      'model',
    )
    expect(classifyProviderError(apiError(404, ''))).toBe('model')
    // What the local provider throws before any request is made.
    expect(
      classifyProviderError(
        new Error(
          'Local model: no model selected. Pick one in the provider settings.',
        ),
      ),
    ).toBe('model')
  })

  test('a request that never arrived is network', () => {
    expect(classifyProviderError(new TypeError('Failed to fetch'))).toBe(
      'network',
    )
    expect(classifyProviderError(new TypeError('Load failed'))).toBe('network')
    expect(classifyProviderError('connect ECONNREFUSED 127.0.0.1:11434')).toBe(
      'network',
    )
  })

  test('a ChatGPT plan refusal is named by its code, not its status', () => {
    const plan = (status: number, code: string) =>
      classifyProviderError(apiError(status, code))
    expect(plan(429, 'subscription_sharing_usage_limit_exceeded')).toBe(
      'plan-limit',
    )
    expect(plan(403, 'subscription_sharing_user_not_eligible')).toBe(
      'plan-ineligible',
    )
    expect(plan(403, 'chatpass_v2_scope_not_authorized')).toBe(
      'plan-ineligible',
    )
    expect(plan(503, 'subscription_sharing_usage_unavailable')).toBe(
      'rate-limit',
    )
    expect(
      classifyProviderError(
        new Error('chatgpt_signed_out: sign in to ChatGPT again'),
      ),
    ).toBe('signed-out')
  })

  test('anything it cannot read is unknown, not a guess', () => {
    expect(classifyProviderError(new Error('boom'))).toBe('unknown')
    expect(classifyProviderError(null)).toBe('unknown')
    expect(classifyProviderError(undefined)).toBe('unknown')
    expect(classifyProviderError(apiError(500, 'Internal error'))).toBe(
      'unknown',
    )
  })
})

/**
 * The chat stream carries an error as one string, so what the interface reads
 * is the text `providerErrorMessage` wrote, not the object the SDK threw.
 */
describe('a refusal that went through the chat stream', () => {
  const streamed = (error: unknown) => new Error(providerErrorMessage(error))

  test('keeps its status, so its kind survives', () => {
    const kind = (status: number, message: string) =>
      classifyProviderError(streamed(apiError(status, message)))
    expect(kind(402, 'This request requires more credits')).toBe('quota')
    expect(kind(429, 'Provider returned error')).toBe('rate-limit')
    expect(kind(401, 'User not found.')).toBe('auth')
    expect(kind(404, 'No endpoints found for acme/gone.')).toBe('model')
  })

  test('is found inside a retry and inside a cause', () => {
    const last = apiError(503, 'No available model provider')
    for (const wrapped of [
      { message: 'Failed after 3 attempts.', lastError: last },
      { message: 'No output generated.', cause: last },
    ]) {
      expect(providerErrorMessage(wrapped)).toBe(
        'HTTP 503: No available model provider',
      )
    }
  })

  test('reads one sent in the middle of an answer', () => {
    const error = { code: 502, message: 'Provider disconnected' }
    expect(providerErrorMessage(error)).toBe('HTTP 502: Provider disconnected')
    expect(providerErrorReason(streamed(error))).toBe('Provider disconnected')
  })

  test('a question refused by moderation or a rule is not a bad key', () => {
    const error = streamed(
      apiError(403, 'Your input was flagged by moderation'),
    )
    expect(classifyProviderError(error)).toBe('unknown')
    expect(providerErrorReason(error)).toBe(
      'Your input was flagged by moderation',
    )
  })

  test('shows no reason for an error that is not a provider answer', () => {
    expect(providerErrorReason(streamed(new Error('x is undefined')))).toBe(
      null,
    )
    expect(providerErrorReason(streamed(apiError(500, '')))).toBe(null)
    expect(providerErrorMessage(null)).toBe('Unknown error')
  })

  test('cuts a reason that would fill the panel', () => {
    const reason = providerErrorReason(
      streamed(apiError(500, 'long '.repeat(200))),
    )
    expect(reason?.length).toBeLessThanOrEqual(240)
    expect(reason?.endsWith('…')).toBe(true)
  })
})
