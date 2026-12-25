// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The two sentences the AI brains throw when there is nothing to run on.
 *
 * English on purpose and not catalog keys: they are developer-facing error
 * text that reaches a log or a tool result the model reads, never a string a
 * person is shown. The interface never lets a question get this far with no
 * AI connected (the composer holds it and shows the connect card), so these
 * only surface when a provider disappears between the check and the call.
 */

export const NO_AI_PROVIDER_MESSAGE =
  'No AI is connected. Connect your own AI in Settings, Assistant.'

export const NO_TOOL_MODEL_MESSAGE =
  'The connected AI provider does not expose a model the assistant can drive tools with. Connect a different provider in Settings, Assistant.'

export const NO_WEB_SEARCH_MESSAGE =
  'The connected AI has no web search of its own and no search provider is connected. Answer from market data, and tell the user they can connect Tavily or Exa in Settings, Assistant, if they want live web sources.'
