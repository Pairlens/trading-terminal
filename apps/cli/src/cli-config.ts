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
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  isDeclaredCountry,
  isLegalAcknowledgmentCurrent,
  parseLegalAcknowledgment,
} from '@pairlens/shared/legal-acknowledgments'
import type { LegalAcknowledgmentRecord } from '@pairlens/shared/legal-acknowledgments'

export const CLI_CONFIG_ENV = 'PAIRLENS_CLI_CONFIG'

export type CliSetup = {
  country?: string
  legal?: LegalAcknowledgmentRecord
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
  return setup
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

export type OrderSetupCheck =
  | { ok: true; country: string }
  | { ok: false; error: string }

/**
 * May this machine place an order, and from which country? The declared
 * country is the one every venue rule reads, so a `--country` that names a
 * different one is refused rather than quietly routing around it.
 */
export function checkOrderSetup(
  setup: CliSetup,
  countryFlag?: string,
): OrderSetupCheck {
  const readiness = cliReadiness(setup)
  if (!readiness.ready || readiness.country == null) {
    return {
      ok: false,
      error:
        'Run `pairlens setup` first: orders, paper included, need a declared country and the accepted acknowledgments.',
    }
  }
  const flag = countryFlag?.trim().toUpperCase()
  if (flag && flag !== readiness.country) {
    return {
      ok: false,
      error: `--country ${flag} does not match the country you declared (${readiness.country}). Run \`pairlens setup\` to change it.`,
    }
  }
  return { ok: true, country: readiness.country }
}
