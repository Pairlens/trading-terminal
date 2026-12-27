// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Who searches the web for the assistant and for research.
 *
 * A search provider the user connected (Tavily, Exa) comes first: they went
 * out of their way to choose it. Without one, the AI that is answering looks
 * things up itself, if its vendor can. Nobody else is asked. A second AI that
 * happens to be connected could search too, on an account the user did not
 * pick for this conversation, and it would be the one paying for it.
 */
import type { PluginInstance, PluginManager } from '@pairlens/plugin-system'
import type { WebSearchRequest } from '@pairlens/shared/plugin-types'
import type { AiProviderSource } from './preferred-provider'

type WebSearchSource = Pick<AiProviderSource, 'getPluginForCapability'> &
  Pick<PluginManager, 'contextFor'>

export type WebSearch = {
  provider: PluginInstance
  /** The AI searches on its own account, with nothing else connected. */
  ownSearch: boolean
  /** The answer comes from outside: read it with a parser, never as typed. */
  run: (request: WebSearchRequest, signal?: AbortSignal) => Promise<unknown>
  /**
   * The text of whole pages, from a provider that has it. An AI that searches
   * by itself has already read the pages it answers with.
   */
  readPages?: (urls: Array<string>, signal?: AbortSignal) => Promise<unknown>
}

export function resolveWebSearch(
  manager: WebSearchSource,
  ai: { provider: PluginInstance; model: { id: string } } | null | undefined,
): WebSearch | null {
  const connected = manager.getPluginForCapability('ai:web-search')
  if (connected) {
    return {
      provider: connected,
      ownSearch: false,
      run: (request) =>
        connected.execute({
          capability: 'ai:web-search',
          params: request,
          context: manager.contextFor({ market: null }),
        }),
      readPages:
        connected.readPages &&
        ((urls, signal) => connected.readPages!(urls, { signal })),
    }
  }
  const searchWeb = ai?.provider.searchWeb
  if (!ai || !searchWeb) return null
  return {
    provider: ai.provider,
    ownSearch: true,
    run: (request, signal) =>
      searchWeb(request, { model: ai.model.id || undefined, signal }),
  }
}
