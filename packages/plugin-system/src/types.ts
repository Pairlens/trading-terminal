// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Manifest wire-format types (CapabilityId, PluginManifest, declarations,
// contributions) are owned by @pairlens/shared/plugin-types — the wire format
// shared with the registry, app-server, and manifest validation. They are
// re-exported here so plugin-system consumers keep a single import surface.
import type {
  AiModel,
  AiRequestCost,
  AiRequestUsage,
} from '@pairlens/shared/ai-models'
import type {
  CapabilityId,
  PluginManifest,
  WebSearchRequest,
  WebSearchResponse,
} from '@pairlens/shared/plugin-types'

export type {
  CapabilityId,
  PluginCapabilityDeclaration,
  PluginConfigFieldType,
  PluginConfigField,
  ContributedPanel,
  ContributedCommand,
  ContributedStatusBarItem,
  ContributedSettingsPage,
  PluginManifest,
  PluginPermission,
  InferenceMessage,
  InferenceStreamEvent,
  WebSearchRequest,
  WebSearchResult,
  WebSearchResponse,
} from '@pairlens/shared/plugin-types'

// Runtime types
export type PluginStatus = 'installed' | 'active' | 'error' | 'disabled'

export type PluginContext = {
  pair: string
  market: string
  timeframe: string
  mode: 'paper' | 'live'
  country: string // ISO 3166-1 alpha-2 code, e.g. 'US', 'DE', 'JP'
  /**
   * Which KIND of market this call is about, when the caller knows.
   *
   * A market id alone stopped being enough once two asset classes started
   * sharing one: 'ethereum' is a DEX venue AND an NFT venue, and both declare
   * `trading:orders` on it. Without this, the higher-priority DEX connector
   * wins every NFT order and rejects it as an invalid pair, and because
   * `trading:orders` is side-effecting the manager never walks past it.
   *
   * Optional, and absent means "do not filter". Every existing caller passes
   * nothing and resolves exactly as it did before; only a caller that knows
   * its class narrows the field.
   *
   * It comes with the call (`CallScope`) and is never part of what
   * `setContext` remembers.
   */
  assetClass?: string
}

/** What `setContext` remembers from one call to the next. */
export type SharedPluginContext = Omit<PluginContext, 'assetClass'>

/**
 * What is true for one call only, so it travels with that call.
 *
 * The class used to be remembered with the rest. A chart of an on-chain token
 * left 'dex' behind, and every call after it that did not name a class was
 * filtered by it: the balances and orders of an exchange account had "no
 * plugin", and so did cancelling an order there.
 */
export type CallScope = Pick<PluginContext, 'assetClass'>

export type CapabilityQuery = {
  capability: CapabilityId
  market?: string
  /** See `PluginContext.assetClass`. Absent means "do not filter". */
  assetClass?: string
}

export type ResolvedPlugin = {
  plugin: PluginInstance
  fallbacks: Array<PluginInstance>
}

// The interface a plugin must implement
export type PluginExecuteParams = {
  capability: CapabilityId
  params: Record<string, unknown>
  context: PluginContext
}

export type PluginInstance = {
  manifest: PluginManifest
  status: PluginStatus
  config: Record<string, unknown>
  execute: (params: PluginExecuteParams) => Promise<unknown>
  subscribe?: (
    params: PluginExecuteParams,
    callback: (data: unknown) => void,
  ) => () => void
  /**
   * ai:inference plugins may expose a Vercel AI SDK LanguageModel (v3 spec).
   * When present, the host runs the full agentic loop (tools, multi-step)
   * client-side against this model — the plugin only supplies the model.
   * `purpose` lets a plugin serve different models per workload ('chat'
   * copilot vs 'research' report writing); plugins with a single model
   * ignore it. Returns unknown to keep this package free of an `ai`
   * dependency; the host casts to the AI SDK LanguageModel type.
   *
   * May return a promise, and the bundled providers do: an AI SDK provider
   * factory is 55-207 KB plus zod behind it, and a plugin that is installed
   * but never asked for a model should not make everyone download that at
   * boot. Load the SDK here rather than in `initialize`, which for an
   * always-on provider runs on every launch. Hosts must await the result.
   *
   * `choice.model` is the model the user picked for this conversation, one of
   * the ids `listModels` answered. Without it the plugin uses its configured
   * one. How hard the model thinks is not in here: the host passes that with
   * the call itself (the AI SDK's `reasoning` option).
   */
  getLanguageModel?: (
    purpose?: 'chat' | 'research',
    choice?: { model?: string },
  ) => unknown | Promise<unknown>
  /**
   * ai:inference plugins may list the models the user's own account can run,
   * for the picker in the assistant. Most capable first, `older` ones last.
   * Rejects when the provider cannot be reached or refuses the key; an error
   * with a numeric `status` lets the host tell the two apart. Without this,
   * the picker shows the one configured model.
   */
  listModels?: () => Promise<Array<AiModel>>
  /**
   * ai:inference plugins whose vendor can search the web may answer a search
   * on the same account, so a user with one key has live sources too. Same
   * request and answer as the `ai:web-search` capability, and deliberately not
   * a declaration of it: that would hand every search in the terminal to an
   * AI the user did not ask. The host calls this only on the AI that is
   * answering, and only when no `ai:web-search` plugin is connected.
   *
   * `model` is the one answering the conversation. A plugin is free to search
   * with a smaller one.
   */
  searchWeb?: (
    request: WebSearchRequest,
    options?: { model?: string; signal?: AbortSignal },
  ) => Promise<WebSearchResponse>
  /**
   * ai:web-search plugins may fetch the text of whole pages as well. The host
   * only passes addresses that a search returned, and an answer has the shape
   * of a search's, with the text of the page in place of the excerpt.
   */
  readPages?: (
    urls: Array<string>,
    options?: { signal?: AbortSignal },
  ) => Promise<WebSearchResponse>
  /**
   * ai:inference plugins may say what a request cost the user, from the bill in
   * the vendor's answer or, failing that, from the vendor's published prices.
   * Null when neither is known; the host then shows tokens and no amount.
   */
  costOf?: (usage: AiRequestUsage) => AiRequestCost | null
  initialize?: (config: Record<string, unknown>) => Promise<void>
  destroy?: () => Promise<void>
  // UI panel components — values are framework-specific (e.g. React lazy components)
  getContributedComponents?: () => Record<string, unknown>
  // Command execution — called when user triggers a contributed command
  executeCommand?: (commandId: string, context: PluginContext) => void
  /**
   * Return a React component for a status bar item.
   * Must be a valid React component type (function or class component).
   * @returns A React ComponentType, or null/undefined if no custom rendering needed.
   */
  getStatusBarComponent?: (itemId: string) => unknown
  // Settings component — return a framework-specific component for a settings page
  getSettingsComponent?: (pageId: string) => unknown
}

// Lifecycle listener — enables DynamicPaneRegistry to react to plugin state changes
export type PluginLifecycleListener = {
  onActivated?: (plugin: PluginInstance) => void
  onDeactivated?: (pluginId: string) => void
  onUninstalled?: (pluginId: string) => void
}

/** The user's own order for one capability, first one first. */
export type UserPluginOrder = {
  capability: CapabilityId
  market: string
  pluginIds: Array<string>
}

// User pin — the first one of that order
export type UserPluginPin = {
  capability: CapabilityId
  market: string
  pluginId: string
}

// Access control types

export type CapabilityAccessStatus =
  'granted' | 'auth-required' | 'upgrade-required' | 'unavailable'

export type CapabilityAccessResult = {
  status: CapabilityAccessStatus
  pluginId: string | null
  requiredAccessLevel?: string
  currentAccessLevel?: string | null
}

export type AccessProvider = {
  isAuthenticated: () => boolean
  getAccessLevel: (pluginId: string) => string | null
}

// Priority ranges
export const PRIORITY_RESERVED_FIRST_PARTY_MIN = 0
export const PRIORITY_RESERVED_FIRST_PARTY_MAX = 9
export const PRIORITY_COMMUNITY_MIN = 10
export const PRIORITY_COMMUNITY_MAX = 89
export const PRIORITY_RESERVED_FALLBACK_MIN = 90
export const PRIORITY_RESERVED_FALLBACK_MAX = 99
