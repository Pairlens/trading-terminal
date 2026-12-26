// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Who holds a coin and what its creator can still do, as Jupiter publishes it.
 *
 * Every share arrives as a percentage (22.12) and leaves as a 0..1 ratio. And
 * Jupiter never sends a zero: a field that is missing is either nothing or not
 * measured, and there is no telling which. So it is null, UNKNOWN, everywhere
 * but in one place: a coin whose bundles are reported with the most they ever
 * held and without what they hold now has sold out of them.
 *
 * The documented API (`lite-api.jup.ag`) answers with the same shape and
 * leaves insiders, snipers and bundles out.
 */
import type { LaunchpadAudit } from '@pairlens/shared/instrument-types'

export type RawAudit = {
  mintAuthorityDisabled?: boolean
  freezeAuthorityDisabled?: boolean
  topHoldersPercentage?: number
  devBalancePercentage?: number
  devMints?: number
  devMigrations?: number
  insiderPct?: number
  sniperPct?: number
  botHoldersPercentage?: number
  bundlerStats?: { holdingPct?: number; holdingPctATH?: number }
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function flagOrNull(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

/** 22.12 in, 0.2212 out, and never above everything there is. */
function shareOrNull(value: unknown): number | null {
  const percent = numberOrNull(value)
  return percent === null ? null : Math.max(0, Math.min(1, percent / 100))
}

/**
 * The audit, or null when none was published.
 *
 * Deliberately NOT defaulted to "safe". A missing `mintAuthorityDisabled` is
 * not a disabled mint authority, and everything that reads this paints an
 * unknown as an unknown for exactly that reason.
 */
export function parseAudit(raw: RawAudit | undefined): LaunchpadAudit | null {
  if (!raw) return null
  const bundles = raw.bundlerStats
  return {
    mintAuthorityDisabled: flagOrNull(raw.mintAuthorityDisabled),
    freezeAuthorityDisabled: flagOrNull(raw.freezeAuthorityDisabled),
    topHoldersPercent: shareOrNull(raw.topHoldersPercentage),
    devMints: numberOrNull(raw.devMints),
    devMigrations: numberOrNull(raw.devMigrations),
    creatorPercent: shareOrNull(raw.devBalancePercentage),
    insidersPercent: shareOrNull(raw.insiderPct),
    snipersPercent: shareOrNull(raw.sniperPct),
    bundlesPercent:
      shareOrNull(bundles?.holdingPct) ??
      (numberOrNull(bundles?.holdingPctATH) === null ? null : 0),
    botsPercent: shareOrNull(raw.botHoldersPercentage),
  }
}
