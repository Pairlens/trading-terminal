// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type {
  TerminalLayout,
  WorkspaceVariableDefinition,
} from '@/lib/layout/types'
import type {
  BillingState,
  CreditPackId,
  IntelligencePlan,
  IntelligencePlanId,
} from '@pairlens/shared/billing-types'
import type { AccountDeletionSummary } from '@pairlens/shared/account-types'
import type {
  CompanyOverviewResponse,
  EarningsCalendarResponse,
  EconomicCalendarResponse,
  EquityFundamentalsUnavailableReason,
  EquityFundamentalsUnavailableResponse,
  InsiderTransactionsResponse,
  IpoCalendarResponse,
  NewListingsResponse,
  TickerOverviewResponse,
} from '@pairlens/shared/instrument-types'
import { appServerFetch } from '@/lib/app-server-fetch'
import {
  APP_SERVER_CREDENTIALS,
  authClient,
  clearStoredAuthToken,
  hasAppServer,
} from '@/lib/auth-client'
import { refuseSignedOutWrite } from '@/lib/signed-out-write'
import { isDomainSyncEnabled } from '@/lib/sync/sync-preferences'
import { getInstallableEntries } from '@/lib/plugins/plugin-ledger'
import {
  hasSecretValues,
  stripSecretConfig,
} from '@/lib/plugins/plugin-secret-fields'

// ---------------------------------------------------------------------------
// Base URLs
//
// All REST calls go to the App Server (default port 4046): auth, persistence,
// AI, cloud data endpoints. Market data never flows through here — it streams
// directly from exchanges via the market connector plugins.
// ---------------------------------------------------------------------------

const getAppServerUrl = () =>
  (import.meta.env.VITE_APP_SERVER_URL ?? 'http://localhost:4046').replace(
    /\/+$/,
    '',
  )

/** App Server base URL — auth, persistence, cloud data endpoints */
export const appServerUrl = getAppServerUrl()

// ---------------------------------------------------------------------------
// Session token cache — deduplicates concurrent getSession() calls and caches
// the token for 60 seconds, eliminating redundant /api/auth/get-session
// roundtrips during startup and normal operation.
// ---------------------------------------------------------------------------

let cachedToken: string | null = null
let cacheExpiry = 0
let inflightPromise: Promise<string | null> | null = null

export async function getSessionToken(): Promise<string | null> {
  if (!hasAppServer) return null
  if (cachedToken && Date.now() < cacheExpiry) return cachedToken
  if (inflightPromise) return inflightPromise
  inflightPromise = authClient
    .getSession()
    .then((result) => {
      cachedToken = result.data?.session?.token ?? null
      cacheExpiry = Date.now() + 60_000
      inflightPromise = null
      return cachedToken
    })
    .catch(() => {
      inflightPromise = null
      return null
    })
  return inflightPromise
}

export function clearSessionCache(): void {
  cachedToken = null
  cacheExpiry = 0
  inflightPromise = null
}

// ---------------------------------------------------------------------------
// Unauthorized handling
//
// When the App Server rejects our credentials (401) — expired/invalid session,
// rotated secret, revoked token — we sign the user out so the UI returns to a
// signed-out state and they can re-authenticate, instead of every subsequent
// request silently failing forever. Debounced so a burst of concurrent 401s
// triggers a single sign-out.
// ---------------------------------------------------------------------------

let lastUnauthorizedAt = 0

export function handleUnauthorized(): void {
  if (!hasAppServer) return
  const now = Date.now()
  if (now - lastUnauthorizedAt < 10_000) return
  lastUnauthorizedAt = now

  clearSessionCache()
  clearStoredAuthToken()
  // signOut clears the better-auth session; `useSession` reactively flips the
  // UI to signed-out. Fire-and-forget — it uses its own transport, not fetchApi,
  // so this cannot recurse.
  void authClient.signOut().catch(() => {})
  // Let the UI surface a "session expired — sign in again" notice.
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('pairlens:session-expired'))
  }
}

/**
 * Resolve a URL that may be a relative path (e.g. /api/storage/...) to an
 * absolute URL using the App Server base URL.  Data URIs and absolute URLs are
 * returned as-is.
 */
export const resolveUrl = (
  url: string | undefined | null,
): string | undefined => {
  if (!url) return undefined
  if (url.startsWith('data:') || url.startsWith('http')) return url
  return `${appServerUrl}${url}`
}

// ---------------------------------------------------------------------------
// authFetch — the single authenticated transport to the App Server.
//
// Attaches the cached session token, performs the fetch, and routes 401s
// through handleUnauthorized so a dead session flips the UI to signed-out.
// Returns the raw Response so streaming/SSE consumers (AI chat, research)
// can read the body incrementally. All App Server calls — JSON, FormData,
// streams — must go through this instead of raw fetch.
//
// A write with nobody signed in is not sent (lib/signed-out-write.ts).
//
// The bearer token is the credential; see APP_SERVER_CREDENTIALS for why
// asking for cookies cross-origin is what breaks the browser build.
// ---------------------------------------------------------------------------

export async function authFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const token = await getSessionToken()

  const headers = new Headers(init?.headers)
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const refused = refuseSignedOutWrite(
    init?.method ?? (input instanceof Request ? input.method : undefined),
    headers,
  )
  if (refused) return refused

  const response = await appServerFetch(input, {
    ...init,
    credentials: APP_SERVER_CREDENTIALS,
    headers,
  })

  // Auth rejected while we believed we were signed in → sign out so the user
  // can re-authenticate rather than hammering a dead session.
  if (response.status === 401 && token) {
    handleUnauthorized()
  }

  return response
}

async function fetchApi<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await authFetch(`${appServerUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers as Record<string, string> | undefined),
    },
  })

  if (!response.ok) {
    throw new Error(`API error: ${response.status} ${response.statusText}`)
  }

  return response.json() as Promise<T>
}

// ---------------------------------------------------------------------------
// Query key factories
// ---------------------------------------------------------------------------

export const queryKeys = {
  currentUser: () => ['currentUser'] as const,
  userSettings: () => ['userSettings'] as const,
  signals: (scope: { userId: string; market?: string; pairKey?: string }) =>
    ['signals', scope] as const,
  pluginStates: () => ['pluginStates'] as const,
  pluginPins: () => ['pluginPins'] as const,
  entitlements: () => ['entitlements'] as const,
  billingState: () => ['billing-state'] as const,
  workflows: () => ['workflows'] as const,
  workflow: (id: string) => ['workflow', id] as const,
  /** Prefix for all workspace-store reads across every provider. */
  workspaceStore: () => ['workspace-store'] as const,
}

// ---------------------------------------------------------------------------
// Shape definitions used by terminal routes
// ---------------------------------------------------------------------------

export type CurrentUser = {
  userId: string
  email: string
  name?: string
  image?: string
}

export type UserSettings = {
  avatarUrl?: string | null
}

export type PluginStateResponse = {
  pluginId: string
  enabled: boolean
  config: Record<string, unknown>
}

/**
 * The plugin states this device holds, in the shape the server returns them.
 * The install ledger is the device source of truth for what is installed and
 * how it is configured, so it is the honest answer whenever the account is not
 * being consulted.
 */
function localPluginStates(): Array<PluginStateResponse> {
  return getInstallableEntries().map((entry) => ({
    pluginId: entry.pluginId,
    enabled: entry.enabled,
    config: entry.config,
  }))
}

function putPluginState(
  state: PluginStateResponse,
): Promise<PluginStateResponse> {
  return fetchApi<PluginStateResponse>(
    `/api/plugins/${encodeURIComponent(state.pluginId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(state),
    },
  )
}

/**
 * Drop secret fields from a plugin state the server returned and, when it
 * carried one, overwrite the server's row with the clean copy. Fire and
 * forget: the caller gets the clean state either way, and a failed rewrite is
 * retried by the next read.
 */
function scrubPluginState(state: PluginStateResponse): PluginStateResponse {
  const config = stripSecretConfig(state.pluginId, state.config)
  if (config === state.config) return state
  const clean = { ...state, config }
  if (hasSecretValues(state.pluginId, state.config)) {
    putPluginState(clean).catch(() => {})
  }
  return clean
}

export type PluginPinResponse = {
  capability: string
  market: string
  pluginId: string
}

export type EntitlementResponse = {
  entitlements: Array<{ pluginId: string; accessLevel: string }>
}

// Community workspaces (user-shared store templates)
export type CommunityWorkspaceFacets = {
  traderTypes: Array<string>
  assetClasses: Array<string>
  screenSizes: Array<string>
}

export type CommunityWorkspaceDto = {
  id: string
  name: string
  tagline: string
  description: string
  icon: string
  author: string
  facets: CommunityWorkspaceFacets
  tags: Array<string>
  variables: Array<WorkspaceVariableDefinition>
  layout: TerminalLayout
  requiredPlugins: Array<{ pluginId: string; reason?: string }>
  installs: number
  favorites: number
  mine: boolean
  faved: boolean
  createdAt: number
  updatedAt: number
}

export type CommunityWorkspaceSubmitInput = {
  name: string
  tagline?: string
  description?: string
  icon?: string
  facets?: Partial<CommunityWorkspaceFacets>
  tags?: Array<string>
  variables?: Array<WorkspaceVariableDefinition>
  layout: TerminalLayout
  requiredPlugins?: Array<{ pluginId: string; reason?: string }>
}

// ---------------------------------------------------------------------------
// Cloud data shapes — read-only market/context data the copilot can pull
// ---------------------------------------------------------------------------

export type TopCoin = {
  symbol: string
  name: string
  price: number
  marketCap: number
  volume24h: number
  percentChange1h: number
  percentChange24h: number
  percentChange7d: number
  logoUrl?: string | null
}

export type NewsArticle = {
  title: string
  url: string
  timePublished?: string
  source?: string
  summary?: string
  topics?: Array<string>
  overallSentimentScore?: number
  overallSentimentLabel?: string
  tickerSentiment?: Array<{
    ticker: string
    tickerSentimentScore?: string
    tickerSentimentLabel?: string
    relevanceScore?: string
  }>
}

export type FearGreed = {
  latest: { value: number; valueClassification: string; timestamp?: number }
  historical?: Array<{
    value: number
    valueClassification: string
    timestamp?: number
  }>
}

export type TradeJournalEntry = {
  id: string
  market: string
  pairKey: string
  side: 'buy' | 'sell'
  price: number
  quantity: number
  notes?: string | null
  tags?: Array<string> | null
  createdAt: number
}

export type UserConfig = {
  aiPersona?: 'mentor' | 'balanced' | 'technical'
  tradingMode?: 'paper' | 'live'
  preferences?: Record<string, unknown>
}

export type RemoteRiskConfig = {
  dailyPnl?: number
  dailyTradeCount?: number
  maxDailyLoss?: number
  maxPositionSize?: number
  maxDailyTrades?: number
}

// ---------------------------------------------------------------------------
// Cloud-sync gating
//
// Two domains reach the App Server without going through the SyncCoordinator:
// plugin state/pins, and the cloud-only records (AI chat history, trade
// journal). Their switches are enforced here rather than at the ~13 call
// sites, so callers stay unaware.
//
// Reads degrade to the empty shape, which every caller already treats as
// "nothing on the server, the local ledger is authoritative". Writes resolve
// as typed no-ops so TanStack mutations keep working. Deletes are skipped
// outright: turning sync off must never erase the copy already in the account.
// ---------------------------------------------------------------------------

/** Thrown when a call would have recorded something that now goes nowhere. */
export class SyncDisabledError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SyncDisabledError'
  }
}

// ---------------------------------------------------------------------------
// Equity fundamentals transport
//
// The two equities routes answer a typed 5xx when the provider fails, and the
// panes need that reason: "this build has no fundamentals provider" is the
// honest seam the Company pane shipped with, while "the provider is refusing
// us" is a temporary thing to say differently. `fetchApi` flattens both into a
// bare status string, so these calls read the body instead.
// ---------------------------------------------------------------------------

/** A provider failure, carrying which one it was. */
export class EquityFundamentalsUnavailableError extends Error {
  readonly reason: EquityFundamentalsUnavailableReason

  constructor(reason: EquityFundamentalsUnavailableReason) {
    super(`Equity fundamentals unavailable: ${reason}`)
    this.name = 'EquityFundamentalsUnavailableError'
    this.reason = reason
  }
}

async function fetchFundamentals<T>(path: string): Promise<T> {
  // Standalone builds have nowhere to ask, which is the same news for a pane
  // as a server with no provider key: keep today's seam, skip the request.
  if (!hasAppServer) {
    throw new EquityFundamentalsUnavailableError('not_configured')
  }

  const response = await authFetch(`${appServerUrl}${path}`)

  if (!response.ok) {
    // An App Server built before these routes existed answers 404. Same seam:
    // this deployment cannot serve fundamentals.
    if (response.status === 404) {
      throw new EquityFundamentalsUnavailableError('not_configured')
    }
    // Our own per-IP limiter on the company route answers a plain 429 with no
    // typed reason. It means the same thing to a pane as the provider's own
    // throttling: wait, do not go looking for a plugin to install.
    if (response.status === 429) {
      throw new EquityFundamentalsUnavailableError('rate_limited')
    }
    const body = (await response
      .json()
      .catch(() => null)) as EquityFundamentalsUnavailableResponse | null
    throw new EquityFundamentalsUnavailableError(
      body?.reason ?? 'upstream_error',
    )
  }

  return response.json() as Promise<T>
}

// ---------------------------------------------------------------------------
// Community workspace publishing
//
// The App Server refuses to publish from an account younger than its minimum
// age (48 hours by default) with a 403 carrying `code: 'ACCOUNT_TOO_NEW'` and
// the instant the account may publish. `fetchApi` would flatten that into
// "API error: 403", so the submit call reads the body and hands the share
// dialog the date to show instead.
// ---------------------------------------------------------------------------

/** The account is too new to publish to the Workspace Store yet. */
export class AccountTooNewError extends Error {
  /** When the account may publish, epoch ms, or null if the server sent none. */
  readonly availableAt: number | null

  constructor(message: string, availableAt: number | null) {
    super(message)
    this.name = 'AccountTooNewError'
    this.availableAt = availableAt
  }
}

type PublishRefusalBody = {
  code?: unknown
  message?: unknown
  availableAt?: unknown
}

/** Reads an ACCOUNT_TOO_NEW refusal, or null for any other failure. */
export function accountTooNewFromBody(
  status: number,
  body: unknown,
): AccountTooNewError | null {
  if (status !== 403 || !body || typeof body !== 'object') return null
  const { code, message, availableAt } = body as PublishRefusalBody
  if (code !== 'ACCOUNT_TOO_NEW') return null
  return new AccountTooNewError(
    typeof message === 'string' && message
      ? message
      : 'This account is too new to share workspaces yet.',
    typeof availableAt === 'number' && Number.isFinite(availableAt)
      ? availableAt
      : null,
  )
}

async function submitCommunityWorkspaceRequest(
  input: CommunityWorkspaceSubmitInput,
): Promise<CommunityWorkspaceDto> {
  const response = await authFetch(`${appServerUrl}/api/community-workspaces`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null)
    throw (
      accountTooNewFromBody(response.status, body) ??
      new Error(`API error: ${response.status} ${response.statusText}`)
    )
  }
  return response.json() as Promise<CommunityWorkspaceDto>
}

// ---------------------------------------------------------------------------
// API functions — routed to App Server
// ---------------------------------------------------------------------------

export const api = {
  getCurrentUser: async (): Promise<CurrentUser> => {
    const result = await authClient.getSession()
    const user = result.data?.user
    if (!user) throw new Error('Not authenticated')
    return {
      userId: user.id,
      email: user.email,
      name: user.name ?? undefined,
      image: user.image ?? undefined,
    }
  },

  getUserSettings: () => fetchApi<UserSettings>('/api/user/config'),

  uploadAvatar: async (file: File): Promise<{ avatarUrl: string }> => {
    const formData = new FormData()
    formData.append('avatar', file)

    // No manual Content-Type — the browser sets the multipart boundary.
    const response = await authFetch(`${appServerUrl}/api/user/avatar`, {
      method: 'POST',
      body: formData,
    })

    if (!response.ok) {
      throw new Error('Upload failed')
    }

    const result = (await response.json()) as { avatarUrl: string }
    return { avatarUrl: resolveUrl(result.avatarUrl) ?? result.avatarUrl }
  },

  // With the domain off, the answer is the device ledger — never `[]`. The
  // Plugins UI reads a plugin's saved *config* out of this response (the
  // enable toggle, the Configure dialog's form, the market-connector list),
  // so an empty array would activate a configured plugin with `{}`, render
  // blank fields over a real config, and write that blank back on submit.
  //
  // A secret config field (an AI provider key) never crosses this boundary in
  // either direction. Builds before the secret store uploaded them inside
  // `config`, so a row read back may still carry one: it is dropped here, and
  // the row is rewritten without it so the server stops holding the copy.
  getPluginStates: () =>
    isDomainSyncEnabled('plugins')
      ? fetchApi<Array<PluginStateResponse>>('/api/plugins').then((states) =>
          states.map(scrubPluginState),
        )
      : Promise.resolve<Array<PluginStateResponse>>(localPluginStates()),

  setPluginState: (data: {
    pluginId: string
    enabled: boolean
    config: Record<string, unknown>
  }) => {
    const safe = {
      pluginId: data.pluginId,
      enabled: data.enabled,
      config: stripSecretConfig(data.pluginId, data.config),
    }
    return isDomainSyncEnabled('plugins')
      ? putPluginState(safe)
      : Promise.resolve<PluginStateResponse>(safe)
  },

  removePluginState: (pluginId: string) =>
    isDomainSyncEnabled('plugins')
      ? fetchApi<{ ok: boolean }>(
          `/api/plugins/${encodeURIComponent(pluginId)}`,
          { method: 'DELETE' },
        )
      : Promise.resolve({ ok: true }),

  getPluginPins: () =>
    isDomainSyncEnabled('plugins')
      ? fetchApi<Array<PluginPinResponse>>('/api/plugins/pins')
      : Promise.resolve<Array<PluginPinResponse>>([]),

  setPluginPin: (data: {
    capability: string
    market: string
    pluginId: string
  }) =>
    isDomainSyncEnabled('plugins')
      ? fetchApi<PluginPinResponse>('/api/plugins/pins', {
          method: 'POST',
          body: JSON.stringify(data),
        })
      : Promise.resolve<PluginPinResponse>({ ...data }),

  removePluginPin: (capability: string, market: string) =>
    isDomainSyncEnabled('plugins')
      ? fetchApi<{ ok: boolean }>(
          `/api/plugins/pins?capability=${encodeURIComponent(capability)}&market=${encodeURIComponent(market)}`,
          { method: 'DELETE' },
        )
      : Promise.resolve({ ok: true }),

  removeAllPluginPins: () =>
    isDomainSyncEnabled('plugins')
      ? fetchApi<{ ok: boolean }>('/api/plugins/pins', {
          method: 'DELETE',
        })
      : Promise.resolve({ ok: true }),

  getEntitlements: () => fetchApi<EntitlementResponse>('/api/entitlements'),

  // ---- Account self-service (GDPR portability + erasure) ----

  /**
   * The full account export as raw JSON text. Kept as text rather than a
   * parsed object: this goes straight to a file, and the server already
   * pretty-prints it for whoever opens it.
   */
  exportAccountData: async (): Promise<string> => {
    const response = await authFetch(`${appServerUrl}/api/account/export`)
    if (!response.ok) {
      throw new Error(`Export failed: ${response.status}`)
    }
    return response.text()
  },

  /**
   * Tells the account which affiliate this device came through, and answers the
   * one on the account. The first name to reach the account stays.
   */
  shareAffiliate: (ref: string | null) =>
    fetchApi<{ ref: string | null }>('/api/account/affiliate', {
      method: 'POST',
      body: JSON.stringify({ ref }),
    }),

  /** Erase the account and everything the App Server holds for it. */
  deleteAccount: () =>
    fetchApi<AccountDeletionSummary>('/api/account', { method: 'DELETE' }),

  // ---- Pairlens Intelligence billing (Stripe via the App Server) ----

  getBillingState: () => fetchApi<BillingState>('/api/billing/state'),

  /** Returns the hosted Stripe checkout URL — open it in the system browser. */
  createBillingCheckout: (plan: IntelligencePlanId) =>
    fetchApi<{ url: string; plan: IntelligencePlan }>('/api/billing/checkout', {
      method: 'POST',
      body: JSON.stringify({ plan }),
    }),

  /** Hosted checkout URL for a one-time credit pack (Max plan only). */
  createBillingPackCheckout: (pack: CreditPackId) =>
    fetchApi<{ url: string }>('/api/billing/checkout', {
      method: 'POST',
      body: JSON.stringify({ pack }),
    }),

  /** Returns the pre-authenticated Stripe billing-portal URL. */
  createBillingPortal: () =>
    fetchApi<{ url: string }>('/api/billing/portal', { method: 'POST' }),

  // ---- Cloud data (read-only) — surfaced to the copilot as tools ----

  getTopCoins: async (): Promise<Array<TopCoin>> =>
    (await fetchApi<{ coins: Array<TopCoin> }>('/api/top-coins')).coins,

  getHeatmap: () =>
    fetchApi<{ items: Array<TopCoin>; updatedAt?: number }>('/api/heatmap'),

  getNews: (params?: { tickers?: string; limit?: number }) => {
    const qs = new URLSearchParams()
    if (params?.tickers) qs.set('tickers', params.tickers)
    if (params?.limit) qs.set('limit', String(params.limit))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return fetchApi<{ articles: Array<NewsArticle>; fetchedAt?: number }>(
      `/api/news${suffix}`,
    )
  },

  getFearGreed: () => fetchApi<FearGreed>('/api/fear-greed'),

  /** Asset metadata for one ticker. `overview` is null when nothing is known. */
  getTickerOverview: (ticker: string, assetClass?: 'crypto' | 'stocks') => {
    const qs = new URLSearchParams({ ticker })
    if (assetClass) qs.set('assetClass', assetClass)
    return fetchApi<TickerOverviewResponse>(
      `/api/ticker-overview?${qs.toString()}`,
    )
  },

  /**
   * One listed company as a business, plus its next scheduled report. Throws
   * `EquityFundamentalsUnavailableError` when the provider, not the symbol, is
   * the reason there is nothing.
   */
  getCompanyOverview: (symbol: string) =>
    fetchFundamentals<CompanyOverviewResponse>(
      `/api/company-overview?symbol=${encodeURIComponent(symbol)}`,
    ),

  /** Who reports inside a window. Defaults to the next week, whole market. */
  getEarningsCalendar: (params?: {
    days?: number
    /** ISO 'YYYY-MM-DD'; defaults to today on the server. */
    start?: string
    symbols?: Array<string>
  }) => {
    const qs = new URLSearchParams()
    if (params?.days) qs.set('days', String(params.days))
    if (params?.start) qs.set('start', params.start)
    if (params?.symbols?.length) qs.set('symbols', params.symbols.join(','))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return fetchFundamentals<EarningsCalendarResponse>(
      `/api/earnings-calendar${suffix}`,
    )
  },

  /**
   * What the United States publishes next: the forward macro release calendar,
   * compiled server-side from the BLS, BEA, Fed and Census schedules. No
   * provider key behind it, so the only refusal is the App Server being absent
   * (standalone build) or the agencies being unreachable, and both arrive as
   * `EquityFundamentalsUnavailableError`. Defaults to a fortnight, capped at 92
   * days server-side.
   */
  getEconomicCalendar: (days?: number) =>
    fetchFundamentals<EconomicCalendarResponse>(
      `/api/economic-calendar${days ? `?days=${days}` : ''}`,
    ),

  /**
   * What is about to list. No symbols filter and no start date: a ticker that
   * has not listed yet is on nobody's watchlist, and the window always starts
   * today. Defaults to the provider's whole forward pipeline (~3 months).
   */
  getIpoCalendar: (params?: { days?: number }) =>
    fetchFundamentals<IpoCalendarResponse>(
      `/api/ipo-calendar${params?.days ? `?days=${params.days}` : ''}`,
    ),

  /**
   * One company's recent insider filings, newest first (200 max). An empty
   * list is a real answer here, not a seam: a company can have had no Form 4
   * activity, and only a provider failure throws.
   */
  getInsiderTransactions: (symbol: string) =>
    fetchFundamentals<InsiderTransactionsResponse>(
      `/api/insider-transactions?symbol=${encodeURIComponent(symbol)}`,
    ),

  /**
   * CEX pairs our own listings sweeper first saw inside the window (default a
   * fortnight, clamped to 30 days server-side). Plain `fetchApi`, not the
   * fundamentals transport: there is no external provider behind this one, so
   * the only failure is the App Server being absent or down, and the caller
   * renders the DEX half either way.
   */
  getNewListings: (days?: number) =>
    fetchApi<NewListingsResponse>(
      `/api/new-listings${days ? `?days=${days}` : ''}`,
    ),

  getTradeJournal: (params?: {
    market?: string
    pairKey?: string
    limit?: number
  }) => {
    if (!isDomainSyncEnabled('trades')) {
      return Promise.resolve<Array<TradeJournalEntry>>([])
    }
    const qs = new URLSearchParams()
    if (params?.market) qs.set('market', params.market)
    if (params?.pairKey) qs.set('pairKey', params.pairKey)
    if (params?.limit) qs.set('limit', String(params.limit))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return fetchApi<Array<TradeJournalEntry>>(`/api/trade-journal${suffix}`)
  },

  // The one gated write that throws instead of pretending. The journal has no
  // local sink, so a synthesized entry would let the copilot report "logged to
  // your journal" for something that exists nowhere; the copilot's tool catches
  // this and tells the truth instead.
  addTradeJournalEntry: (entry: {
    market: string
    pairKey: string
    side: 'buy' | 'sell'
    price: number
    quantity: number
    notes?: string
    tags?: Array<string>
  }) => {
    if (!isDomainSyncEnabled('trades')) {
      return Promise.reject(
        new SyncDisabledError(
          'Trade journal sync is switched off in Settings → Cloud Sync, so this entry was not recorded.',
        ),
      )
    }
    return fetchApi<TradeJournalEntry>('/api/trade-journal', {
      method: 'POST',
      body: JSON.stringify(entry),
    })
  },

  getUserConfig: () => fetchApi<UserConfig>('/api/user/config'),

  getRiskConfig: () => fetchApi<RemoteRiskConfig>('/api/user/risk'),

  // Workflows
  getWorkflows: () =>
    fetchApi<
      Array<{
        id: string
        name: string
        description: string
        dsl: unknown
        createdAt: number
        updatedAt: number
      }>
    >('/api/workflows'),

  createWorkflow: (data: {
    name: string
    description?: string
    dsl: unknown
  }) =>
    fetchApi<{ id: string }>('/api/workflows', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateWorkflow: (
    id: string,
    data: { name?: string; description?: string; dsl?: unknown },
  ) =>
    fetchApi<{ id: string }>(`/api/workflows/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteWorkflow: (id: string) =>
    fetchApi<{ ok: boolean }>(`/api/workflows/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  removeAvatar: async (): Promise<{ ok: boolean }> => {
    const response = await authFetch(`${appServerUrl}/api/user/avatar`, {
      method: 'DELETE',
    })

    if (!response.ok) {
      throw new Error('Failed to remove avatar')
    }

    return response.json() as Promise<{ ok: boolean }>
  },

  // Community workspaces — browse is public; sharing/deleting need a session.
  getCommunityWorkspaces: (opts?: {
    scope?: 'mine'
    sort?: 'recent' | 'popular'
  }) => {
    const params = new URLSearchParams()
    if (opts?.scope) params.set('scope', opts.scope)
    if (opts?.sort) params.set('sort', opts.sort)
    const qs = params.toString()
    return fetchApi<Array<CommunityWorkspaceDto>>(
      `/api/community-workspaces${qs ? `?${qs}` : ''}`,
    )
  },

  /** Throws `AccountTooNewError` when the account cannot publish yet. */
  submitCommunityWorkspace: (input: CommunityWorkspaceSubmitInput) =>
    submitCommunityWorkspaceRequest(input),

  deleteCommunityWorkspace: (id: string) =>
    fetchApi<{ ok: boolean }>(
      `/api/community-workspaces/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),

  installCommunityWorkspace: (id: string) =>
    fetchApi<{ installs: number }>(
      `/api/community-workspaces/${encodeURIComponent(id)}/install`,
      { method: 'POST' },
    ),

  favoriteCommunityWorkspace: (id: string, favorited: boolean) =>
    fetchApi<{ faved: boolean; favorites: number }>(
      `/api/community-workspaces/${encodeURIComponent(id)}/favorite`,
      { method: favorited ? 'POST' : 'DELETE' },
    ),
}
