// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
} from '@ai-sdk/provider'

/**
 * An AI SDK model whose every call is rewritten first. The host runs one loop
 * against every provider and knows nothing about any of them, so what a vendor
 * insists on has to be added here, on the way out.
 *
 * `retry` may answer a refused call with another one to try. It is asked once.
 */
export function rewrittenModel(
  inner: LanguageModelV4,
  rewrite: (options: LanguageModelV4CallOptions) => LanguageModelV4CallOptions,
  retry?: (
    error: unknown,
    options: LanguageModelV4CallOptions,
  ) => LanguageModelV4CallOptions | null,
): LanguageModelV4 {
  async function call<T>(
    run: (options: LanguageModelV4CallOptions) => PromiseLike<T>,
    options: LanguageModelV4CallOptions,
  ): Promise<T> {
    const sent = rewrite(options)
    try {
      return await run(sent)
    } catch (error) {
      const second = retry?.(error, sent)
      if (!second) throw error
      return run(second)
    }
  }
  return {
    specificationVersion: 'v4',
    provider: inner.provider,
    modelId: inner.modelId,
    supportedUrls: inner.supportedUrls,
    doGenerate: (options) => call((sent) => inner.doGenerate(sent), options),
    doStream: (options) => call((sent) => inner.doStream(sent), options),
  }
}
