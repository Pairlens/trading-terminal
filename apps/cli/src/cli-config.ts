// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The CLI's own record of "Before you trade": a declared country and the
 * acknowledgments, accepted with `pairlens setup`.
 *
 * The terminal keeps the same two facts in localStorage and refuses every new
 * order and every new account until both are current. The CLI places orders
 * too, paper included, so it asks the same questions and refuses the same way;
 * otherwise the CLI would be the one path that trades without them.
 *
 * Lives in `$XDG_CONFIG_HOME/pairlens/cli.json` (`~/.config/pairlens/cli.json`
 * when unset). `PAIRLENS_CLI_CONFIG` points it anywhere else, which is what the
 * tests use. Device-local and never sent anywhere: a consent record, not a
 * credential, so it holds no keys.
 *
 * It also holds the CLI's own guard rail: whether live orders may leave this
 * machine at all, and up to how much. The terminal's risk limits belong to a
 * running terminal and do not reach here.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  isDeclaredCountry,
  isLegalAcknowledgmentCurrent,
  parseLegalAcknowledgment,
} from '@pairlens/shared/legal-acknowledgments'
import { CliError } from './output'
import type { LegalAcknowledgmentRecord } from '@pairlens/shared/legal-acknowledgments'

export const CLI_CONFIG_ENV = 'PAIRLENS_CLI_CONFIG'

/** What a person allowed for live orders, in US dollars. */
export type LiveLimits = {
  maxOrderUsd: number
  /** Everything sent in the last 24 hours together. */
  maxDayUsd: number
}

export type CliSetup = {
  country?: string
  legal?: LegalAcknowledgmentRecord
  /** Absent means that live orders are off. */
  live?: LiveLimits
}

export type CliReadiness = {
  /** The declared country, or null when none is on file. */
  country: string | null
  legalAccepted: boolean
  ready: boolean
}

export function cliConfigPath(): string {
  const override = process.env[CLI_CONFIG_ENV]
  if (override) return override
  const base = process.env['XDG_CONFIG_HOME'] || join(homedir(), '.config')
  return join(base, 'pairlens', 'cli.json')
}

/** Read the record, treating a missing or unreadable file as "never set up". */
export function readCliSetup(path = cliConfigPath()): CliSetup {
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return {}
  }
  if (!raw || typeof raw !== 'object') return {}
  const record = raw as Record<string, unknown>
  const setup: CliSetup = {}
  if (isDeclaredCountry(record['country'])) setup.country = record['country']
  const legal = parseLegalAcknowledgment(record['legal'])
  if (legal) setup.legal = legal
  const live = parseLiveLimits(record['live'])
  if (live) setup.live = live
  return setup
}

/** Anything that is not two proper amounts means off, never "no limit". */
function parseLiveLimits(value: unknown): LiveLimits | null {
  if (!value || typeof value !== 'object') return null
  const { maxOrderUsd, maxDayUsd } = value as Record<string, unknown>
  const isAmount = (amount: unknown): amount is number =>
    typeof amount === 'number' && Number.isFinite(amount) && amount > 0
  return isAmount(maxOrderUsd) && isAmount(maxDayUsd)
    ? { maxOrderUsd, maxDayUsd }
    : null
}

/** Write atomically, readable by the owner only. */
export function writeCliSetup(setup: CliSetup, path = cliConfigPath()): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const tmp = `${path}.${process.pid}.tmp`
  writeFileSync(tmp, `${JSON.stringify(setup, null, 2)}\n`, { mode: 0o600 })
  renameSync(tmp, path)
}

export function cliReadiness(setup: CliSetup): CliReadiness {
  const country = isDeclaredCountry(setup.country) ? setup.country : null
  const legalAccepted = isLegalAcknowledgmentCurrent(setup.legal)
  return { country, legalAccepted, ready: country != null && legalAccepted }
}

/**
 * Codes that pass the two-letter format and that Intl can name, but that are
 * not a country anyone lives in.
 */
const NOT_A_COUNTRY = new Set(['EU', 'EZ', 'UN', 'QO', 'ZZ', 'XA', 'XB'])

/**
 * English name for an ISO 3166-1 alpha-2 code, or null when the code is not a
 * country. Takes any casing; the stored code is always uppercase.
 */
export function countryNameOf(input: string): string | null {
  const code = input.trim().toUpperCase()
  if (!isDeclaredCountry(code) || NOT_A_COUNTRY.has(code)) return null
  try {
    const name = new Intl.DisplayNames(['en'], {
      type: 'region',
      fallback: 'none',
    }).of(code)
    return name ?? null
  } catch {
    return null
  }
}

/**
 * The country the account commands work from. The declared one is what every
 * venue rule reads, so a `--country` that names a different one is refused
 * rather than quietly routing around it.
 */
export function declaredCountry(setup: CliSetup, countryFlag?: string): string {
  const { country } = cliReadiness(setup)
  if (country == null) {
    throw new CliError(
      'setup-required',
      'Run `pairlens setup` first, in a terminal of your own: an account needs a declared country and the accepted acknowledgments.',
    )
  }
  const flag = countryFlag?.trim().toUpperCase()
  if (flag && flag !== country) {
    throw new CliError(
      'usage',
      `--country ${flag} does not match the country you declared (${country}). Run \`pairlens setup\` to change it.`,
    )
  }
  return country
}

/** May this machine place an order, and from which country? */
export function orderCountry(setup: CliSetup, countryFlag?: string): string {
  if (!cliReadiness(setup).ready) {
    throw new CliError(
      'setup-required',
      'Run `pairlens setup` first, in a terminal of your own: orders, paper included, need a declared country and the accepted acknowledgments.',
    )
  }
  return declaredCountry(setup, countryFlag)
}

/**
 * The limits for a live order, or a refusal when a person has not switched
 * live orders on. There is no flag for it: whoever can pass one could be the
 * agent it is there to hold back.
 */
export function liveLimits(setup: CliSetup): LiveLimits {
  if (setup.live) return setup.live
  throw new CliError(
    'live-off',
    'Live orders are off on this machine. A person can switch them on, and set a limit, with `pairlens setup --live`.',
  )
}
