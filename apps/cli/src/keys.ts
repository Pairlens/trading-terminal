// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which API key goes to which exchange.
 *
 * Each exchange reads variables of its own name (`KRAKEN_API_KEY`), so a key
 * can only ever reach the exchange it was made at. Futures use their spot
 * exchange's key where the exchange issues one key for both.
 */
import { CliError } from './output'

/** Exchanges that hand out a third secret with the key. */
const WITH_PASSPHRASE = new Set(['okx', 'kucoin', 'bitget'])

export type GivenKeys = {
  apiKey?: string
  apiSecret?: string
  passphrase?: string
}

const prefixOf = (market: string) => market.toUpperCase().replaceAll('-', '_')

/** The variables an account at `market` is read from, first choice only. */
export function keyNames(market: string, alias?: string): Array<string> {
  const owner = alias ?? market
  const prefix = prefixOf(owner)
  return [
    `${prefix}_API_KEY`,
    `${prefix}_API_SECRET`,
    ...(WITH_PASSPHRASE.has(owner) ? [`${prefix}_PASSPHRASE`] : []),
  ]
}

/**
 * The account to sign in with, or a refusal that names the variables to set.
 *
 * From the flags or from the environment, never half of each: a key from one
 * account with the secret of another is an error nobody would understand.
 */
export function readKeys(
  market: string,
  alias: string | undefined,
  given: GivenKeys,
  env: Record<string, string | undefined> = process.env,
): Record<string, string> {
  const owner = alias ?? market
  const fromEnv = (name: string): GivenKeys => ({
    apiKey: env[`${prefixOf(name)}_API_KEY`],
    apiSecret: env[`${prefixOf(name)}_API_SECRET`],
    passphrase: env[`${prefixOf(name)}_PASSPHRASE`],
  })
  const flagged = given.apiKey || given.apiSecret || given.passphrase
  // `OKX_FUTURES_API_KEY` for whoever keeps a separate key for futures.
  const own = fromEnv(market)
  const keys = flagged ? given : own.apiKey ? own : fromEnv(owner)

  if (
    !keys.apiKey ||
    !keys.apiSecret ||
    (WITH_PASSPHRASE.has(owner) && !keys.passphrase)
  ) {
    const names = keyNames(market, alias)
    const last = names.pop()
    throw new CliError(
      'error',
      `No account for ${market}: set ${names.join(', ')} and ${last} in the environment.`,
    )
  }

  // OKX keys exist at one of its three entities, and the declared country
  // names the right one unless the account was opened somewhere else.
  const entity = owner === 'okx' ? env['OKX_ENTITY'] : undefined
  return {
    apiKey: keys.apiKey,
    apiSecret: keys.apiSecret,
    ...(keys.passphrase ? { passphrase: keys.passphrase } : {}),
    ...(entity ? { entity } : {}),
  }
}
