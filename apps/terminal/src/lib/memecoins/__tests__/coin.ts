// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A launch with nothing wrong and nothing missing, for a test to spoil. */
import type {
  LaunchpadAudit,
  LaunchpadFlow,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'

export const NOW = Date.parse('2026-12-25T21:00:00Z')

export const CLEAN: LaunchpadAudit = {
  mintAuthorityDisabled: true,
  freezeAuthorityDisabled: true,
  topHoldersPercent: 0.18,
  devMints: 1,
  devMigrations: null,
  creatorPercent: 0.02,
  insidersPercent: 0.03,
  snipersPercent: 0.04,
  bundlesPercent: 0,
  botsPercent: 0.05,
}

export function flow(patch: Partial<LaunchpadFlow> = {}): LaunchpadFlow {
  return {
    buys: 10,
    sells: 5,
    buyVolumeUsd: 900,
    sellVolumeUsd: 300,
    volumeUsd: 1200,
    traders: 9,
    priceChangePercent: 4,
    ...patch,
  }
}

export function coin(
  patch: Omit<Partial<LaunchpadToken>, 'audit'> & {
    audit?: Partial<LaunchpadAudit> | null
  } = {},
): LaunchpadToken {
  const { audit, ...rest } = patch
  return {
    chain: 'solana',
    address: '5DLJu2UgaLXWqRehryDZxisS6voRp2wmBaXvhfsPpump',
    symbol: 'SPEEDY',
    name: 'Speedycat',
    iconUrl: null,
    decimals: 6,
    priceUsd: 0.00004,
    marketCapUsd: 40_000,
    fdvUsd: 40_000,
    liquidityUsd: 9_000,
    holders: 350,
    launchpad: 'pump.fun',
    createdAt: new Date(NOW - 2 * 3_600_000).toISOString(),
    graduatedAt: null,
    curveProgress: 0.8,
    organicScore: null,
    verified: false,
    flow: {},
    socials: { twitter: null, telegram: null, website: null },
    stage: 'graduating',
    source: 'jupiter-gems',
    ...rest,
    audit: audit === null ? null : { ...CLEAN, ...audit },
  }
}
