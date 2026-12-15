// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Explorer or Trading-ready.
 *
 * Anyone can open the terminal and use every read-only surface without
 * answering anything. Two things have to be true on this device before money
 * can move:
 *
 *   1. a country the person DECLARED (not a guessed one, not "prefer not to
 *      say"), because venue rules read an empty country as "no restriction
 *      applies" and would otherwise unlock every geo-gated venue
 *   2. the acknowledgments, accepted at the current LEGAL_VERSION
 *
 * Enforced the way the vault gate is (lib/security/vault/vault-policy.ts):
 *
 *   source  `addCredential` and `addWallet` assert readiness before the vault
 *           check, so no profile that is not Trading-ready can hold a key,
 *           whoever the caller is
 *   sink    every trading write asserts again (the guarded order path, LP
 *           writes, bridges), which covers a Terms bump or a country cleared
 *           in Settings after accounts already exist
 *
 * Cancels and closes are never gated: freezing someone inside a position is
 * worse than the risk this protects against. `reduceOnly` orders, LP collect
 * and LP decrease pass.
 *
 * The gate UI is requested through `requestTradingSetup`, which resolves once
 * the person finishes it (true) or walks away (false). One host renders it,
 * mounted above both shells in `routes/_terminal.tsx`; with no host mounted
 * (a test, the CLI, the tour route) a request resolves false at once, so a
 * caller can never hang waiting on a sheet nobody draws.
 */
import { useSyncExternalStore } from 'react'
import { isDeclaredCountry } from '@pairlens/shared/legal-acknowledgments'

import type { CountryState } from '@/lib/region-settings'
import {
  getCountryState,
  setCountrySetting,
  subscribeCountrySetting,
} from '@/lib/region-settings'
import {
  isLegalAcknowledged,
  markLegalAcknowledged,
  subscribeLegalAcknowledgment,
} from '@/lib/onboarding-state'

/**
 * A credential write or a trading write was attempted from a profile that is
 * not Trading-ready. Callers that can show the gate open it and retry, the
 * way `VaultEnrollmentRequiredError` is turned into enrollment.
 */
export class TradingSetupRequiredError extends Error {
  readonly code = 'trading-setup-required'
  constructor(
    message = 'Confirm your country and the acknowledgments before trading.',
  ) {
    super(message)
    this.name = 'TradingSetupRequiredError'
  }
}

export function isTradingSetupRequired(
  err: unknown,
): err is TradingSetupRequiredError {
  return err instanceof TradingSetupRequiredError
}

export type TradingReadiness = {
  country: CountryState
  legalAccepted: boolean
  ready: boolean
}

export function getTradingReadiness(): TradingReadiness {
  const country = getCountryState()
  const legalAccepted = isLegalAcknowledged()
  return {
    country,
    legalAccepted,
    ready: country.kind === 'declared' && legalAccepted,
  }
}

export function isTradingReady(): boolean {
  return getTradingReadiness().ready
}

/** Throws `TradingSetupRequiredError` from a profile that is not ready. */
export function assertTradingReady(message?: string): void {
  if (!isTradingReady()) throw new TradingSetupRequiredError(message)
}

/**
 * Is this capability call a NEW trading write? `place` and a bridge
 * `execute`, plus `lp-increase`. Reads (`list`, `quote`), cancels, LP collect
 * and decrease, and reduce-only orders are not: they either move nothing or
 * close what is already open.
 */
const WRITE_ACTIONS = new Set(['place', 'execute', 'lp-increase'])

export function isPluginTradingWrite(
  capability: string,
  params: Record<string, unknown>,
): boolean {
  if (capability !== 'trading:orders' && capability !== 'trading:bridge') {
    return false
  }
  if (params['reduceOnly'] === true) return false
  return WRITE_ACTIONS.has(String(params['action'] ?? ''))
}

/** Readiness changes: the country, or the acknowledgment record. */
export function subscribeTradingReadiness(listener: () => void): () => void {
  const offCountry = subscribeCountrySetting(listener)
  const offLegal = subscribeLegalAcknowledgment(listener)
  return () => {
    offCountry()
    offLegal()
  }
}

export function useTradingReady(): boolean {
  return useSyncExternalStore(
    subscribeTradingReadiness,
    isTradingReady,
    () => false,
  )
}

/**
 * What the gate writes when the person finishes it: the country, the
 * acknowledgments, or both, depending on which were missing. Refuses anything
 * that is not a declared country: the gate offers no "prefer not to say", and
 * this is where that stays true for any future caller.
 */
export function completeTradingSetup(answers: {
  country?: string
  acknowledged?: boolean
}): void {
  if (answers.country !== undefined) {
    if (!isDeclaredCountry(answers.country)) {
      throw new Error(`Not a country code: ${JSON.stringify(answers.country)}`)
    }
    setCountrySetting(answers.country)
  }
  if (answers.acknowledged) markLegalAcknowledged()
}

// ── The gate request bus ─────────────────────────────────────────────

/** What opened the gate. Names our own surfaces, never a venue or a pair. */
export type TradingGateTrigger = 'connect' | 'order'

/** `id` is new per opening, so the host can key a fresh sheet on it. */
type GateRequest = { id: number; trigger: TradingGateTrigger }

let current: GateRequest | null = null
let requestSeq = 0
let waiters: Array<(completed: boolean) => void> = []
let hosts = 0
const gateListeners = new Set<() => void>()

function emitGate(): void {
  for (const listener of [...gateListeners]) listener()
}

/**
 * Ask for the gate. Resolves true at once when already ready, true when the
 * person finishes it, false when they close it or no host is mounted.
 *
 * Concurrent requests share one sheet: a second caller waits on the first
 * sheet rather than stacking another over it.
 */
export function requestTradingSetup(
  trigger: TradingGateTrigger,
): Promise<boolean> {
  if (isTradingReady()) return Promise.resolve(true)
  if (hosts === 0) return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    waiters.push(resolve)
    if (!current) {
      requestSeq += 1
      current = { id: requestSeq, trigger }
      emitGate()
    }
  })
}

/** `requestTradingSetup`, but throwing when the person does not finish. */
export async function ensureTradingReady(
  trigger: TradingGateTrigger,
  message?: string,
): Promise<void> {
  if (!(await requestTradingSetup(trigger))) {
    throw new TradingSetupRequiredError(message)
  }
}

/** The host's answer: finished (true) or dismissed (false). */
export function settleTradingSetup(completed: boolean): void {
  const pending = waiters
  waiters = []
  current = null
  emitGate()
  for (const resolve of pending) resolve(completed && isTradingReady())
}

/** Mount-scoped: the host registers while it can draw the gate. */
export function registerTradingGateHost(): () => void {
  hosts += 1
  return () => {
    hosts -= 1
    // The last host leaving cannot leave a caller waiting forever.
    if (hosts === 0 && waiters.length > 0) settleTradingSetup(false)
  }
}

function subscribeGate(listener: () => void): () => void {
  gateListeners.add(listener)
  return () => gateListeners.delete(listener)
}

function getGateRequest(): GateRequest | null {
  return current
}

/** The open request, or null. Read by the one host that draws the gate. */
export function useTradingGateRequest(): GateRequest | null {
  return useSyncExternalStore(subscribeGate, getGateRequest, () => null)
}
