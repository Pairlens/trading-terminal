// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { create } from 'zustand'

import type { OkFor, OrderMode, StandingOk } from '@/lib/orders/standing-ok'
import {
  okFor,
  readOks,
  standingOk,
  withOk,
  withoutOk,
} from '@/lib/orders/standing-ok'
import { createSyncedSetting } from '@/lib/settings/synced-setting'
import { STORAGE_PREFIX } from '@/lib/storage-prefix'

// ---------------------------------------------------------------------------
// What the assistant may order without a tap.
//
// Every order it proposes renders a confirmation card. This store holds what
// the user allowed it to send without one (`lib/orders/standing-ok.ts`), and
// for how long. It only stands in for the tap on the card: the order still
// goes through the risk-guarded MarketDataProvider.placeOrder. Taken back on
// the card or in Settings, in every window at once.
//
// The executed-proposal ledger guards against replay: chat history is
// persisted and re-rendered, so an auto-approving card must never re-execute
// a proposal it (or a previous session) already executed.
// ---------------------------------------------------------------------------

const EXECUTED_KEY = `${STORAGE_PREFIX}copilot:executed-proposals`
const EXECUTED_CAP = 200

/** How long a proposal stays auto-executable after the tool created it. */
export const PROPOSAL_FRESHNESS_MS = 3 * 60_000

const stored = createSyncedSetting<unknown>('copilot:trade-consent', null)

/** Up to 0.13 there was only "always": `{ paper, liveMarkets }`. */
function readBefore(value: Record<string, unknown>): Array<StandingOk> {
  const always = {
    lasts: 'always',
    until: null,
    run: null,
    evenAfterWeb: false,
  } as const
  const markets = Array.isArray(value.liveMarkets) ? value.liveMarkets : []
  return [
    ...(value.paper === true ? [{ ...okFor('paper', ''), ...always }] : []),
    ...markets
      .filter((market): market is string => typeof market === 'string')
      .map((market) => ({ ...okFor('live', market), ...always })),
  ]
}

function read(value: unknown): Array<StandingOk> {
  if (typeof value !== 'object' || value === null) return []
  return 'oks' in value
    ? readOks(value.oks)
    : readBefore(value as Record<string, unknown>)
}

type TradeConsentStore = {
  oks: Array<StandingOk>
  allow: (ok: StandingOk) => void
  takeBack: (what: OkFor) => void
  /** What lets this order go without a tap, or nothing. */
  covers: (mode: OrderMode, market: string) => StandingOk | undefined
}

export const useTradeConsentStore = create<TradeConsentStore>((set, get) => {
  /** Reads first: another window may have changed it since. */
  const change = (edit: (now: Array<StandingOk>) => Array<StandingOk>) => {
    const oks = edit(read(stored.get()))
    set({ oks })
    stored.set({ oks })
  }
  return {
    oks: read(stored.get()),
    allow: (ok) => change((now) => withOk(now, ok)),
    takeBack: (what) => change((now) => withoutOk(now, what)),
    covers: (mode, market) => standingOk(get().oks, mode, market),
  }
})

stored.subscribe((value) => useTradeConsentStore.setState({ oks: read(value) }))

// ---------------------------------------------------------------------------
// Executed-proposal replay guard (module-level, localStorage-backed ring)
// ---------------------------------------------------------------------------

function loadExecuted(): Array<string> {
  try {
    const raw = localStorage.getItem(EXECUTED_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : []
  } catch {
    return []
  }
}

export function wasProposalExecuted(proposalId: string): boolean {
  return loadExecuted().includes(proposalId)
}

export function markProposalExecuted(proposalId: string): void {
  try {
    const next = [...loadExecuted().filter((id) => id !== proposalId)]
    next.push(proposalId)
    localStorage.setItem(
      EXECUTED_KEY,
      JSON.stringify(next.slice(-EXECUTED_CAP)),
    )
  } catch {
    // Best-effort — freshness window still bounds replays
  }
}
