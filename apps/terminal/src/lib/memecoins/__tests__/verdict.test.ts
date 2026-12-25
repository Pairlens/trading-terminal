// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The verdict on a coin. A trader reads one line of it, so what is pinned here
 * is what that line may claim: which warning leads, and that nothing which was
 * not reported ever counts in the coin's favour.
 */
import { describe, expect, test } from 'bun:test'

import { FEW_HOLDERS, HOLDER_LIMITS, judgeCoin, mostToSay } from '../verdict'
import { coin } from './coin'

const ids = (...args: Parameters<typeof coin>) =>
  judgeCoin(coin(...args)).warnings.map((warning) => warning.id)

describe('a launch', () => {
  test('nothing found, out of all eight', () => {
    expect(judgeCoin(coin())).toMatchObject({
      tone: 'none',
      warnings: [],
      checks: 8,
      missing: 0,
      reason: null,
    })
  })

  test('every check can find something', () => {
    expect(ids({ audit: { mintAuthorityDisabled: false } })).toEqual(['mint'])
    expect(ids({ audit: { freezeAuthorityDisabled: false } })).toEqual([
      'freeze',
    ])
    expect(ids({ audit: { creatorPercent: 0.39 } })).toEqual(['creator'])
    expect(ids({ audit: { insidersPercent: 0.11 } })).toEqual(['insiders'])
    expect(ids({ audit: { snipersPercent: 0.21 } })).toEqual(['snipers'])
    expect(ids({ audit: { bundlesPercent: 0.21 } })).toEqual(['bundles'])
    expect(ids({ audit: { topHoldersPercent: 0.31 } })).toEqual(['top10'])
    expect(ids({ audit: { devMints: 527, devMigrations: 3 } })).toEqual([
      'factory',
    ])
    expect(ids({ liquidityUsd: 1_900 })).toEqual(['liquidity'])
    // Emptied: there is no price left to measure the pool against.
    const empty = { liquidityUsd: 1.8e-7, marketCapUsd: null, fdvUsd: null }
    expect(ids(empty)).toEqual(['drained'])
  })

  test('at its limit a group is still within it', () => {
    expect(
      ids({
        audit: {
          topHoldersPercent: HOLDER_LIMITS.top10,
          creatorPercent: HOLDER_LIMITS.creator,
          insidersPercent: HOLDER_LIMITS.insiders,
          snipersPercent: HOLDER_LIMITS.snipers,
          bundlesPercent: HOLDER_LIMITS.bundles,
        },
      }),
    ).toEqual([])
  })

  test('the worst leads, whatever order they are found in', () => {
    const verdict = judgeCoin(
      coin({
        liquidityUsd: 100,
        audit: {
          mintAuthorityDisabled: false,
          topHoldersPercent: 0.7,
          creatorPercent: 0.39,
          snipersPercent: 0.35,
        },
      }),
    )
    expect(verdict.tone).toBe('bad')
    expect(verdict.warnings.map((warning) => warning.id)).toEqual([
      'mint',
      'creator',
      'snipers',
      'top10',
      'liquidity',
    ])
  })

  test('one warning is not two', () => {
    expect(judgeCoin(coin({ audit: { creatorPercent: 0.2 } })).tone).toBe('one')
  })

  test('a creator of many coins that did well makes no warning', () => {
    expect(ids({ audit: { devMints: 40, devMigrations: 12 } })).toEqual([])
    expect(ids({ audit: { devMints: 20, devMigrations: null } })).toEqual([])
  })
})

describe('what nobody reported', () => {
  test('is counted as missing, not as fine', () => {
    const verdict = judgeCoin(
      coin({ audit: { insidersPercent: null, bundlesPercent: undefined } }),
    )
    expect(verdict).toMatchObject({ tone: 'none', missing: 2 })
  })

  test('leaves no answer once it is most of the point', () => {
    const verdict = judgeCoin(
      coin({
        audit: {
          insidersPercent: null,
          bundlesPercent: null,
          creatorPercent: null,
        },
      }),
    )
    expect(verdict).toMatchObject({
      tone: 'unknown',
      reason: 'thin-data',
      missing: 3,
    })
  })

  test('does not hide what WAS found', () => {
    const verdict = judgeCoin(
      coin({
        audit: {
          insidersPercent: null,
          bundlesPercent: null,
          snipersPercent: null,
          creatorPercent: 0.5,
        },
      }),
    )
    expect(verdict).toMatchObject({ tone: 'one', reason: null, missing: 3 })
  })

  test('one flag off and one unknown is unknown', () => {
    const verdict = judgeCoin(
      coin({ audit: { freezeAuthorityDisabled: null } }),
    )
    expect(verdict.missing).toBe(1)
  })

  test('a list kept from before these fields existed has no answer', () => {
    const token = coin()
    token.audit = {
      mintAuthorityDisabled: true,
      freezeAuthorityDisabled: true,
      topHoldersPercent: 0.12,
      devMints: 1,
      devMigrations: null,
    }
    expect(judgeCoin(token)).toMatchObject({
      tone: 'unknown',
      reason: 'thin-data',
      missing: 4,
    })
  })
})

describe('a mint of a few seconds', () => {
  const early = (audit: Parameters<typeof coin>[0] = {}) =>
    judgeCoin(coin({ holders: FEW_HOLDERS - 1, ...audit }))

  test('it is too early for shares that need holders', () => {
    const verdict = early({
      audit: { topHoldersPercent: 0.98, snipersPercent: 0.9 },
    })
    expect(verdict).toMatchObject({ tone: 'unknown', reason: 'early' })
    expect(verdict.shares!.some((bar) => bar.over)).toBe(false)
  })

  test('but not for what its creator holds', () => {
    const verdict = early({ audit: { creatorPercent: 0.35 } })
    expect(verdict.tone).toBe('one')
    expect(verdict.warnings).toEqual([{ id: 'creator', share: 0.35 }])
  })
})

describe('a coin that outlived its cycle', () => {
  const legend = (patch: Parameters<typeof coin>[0] = {}) =>
    judgeCoin(coin({ stage: 'legendary', liquidityUsd: null, ...patch }))

  test('has four checks and no launch ones', () => {
    const verdict = legend({
      audit: { insidersPercent: null, snipersPercent: null, devMints: 500 },
    })
    expect(verdict).toMatchObject({ tone: 'none', checks: 4, missing: 0 })
    expect(verdict.shares!.map((bar) => bar.id)).toEqual([
      'top10',
      'creator',
      'bundles',
    ])
  })

  test('without holder data it says so and draws no bars', () => {
    expect(legend({ audit: null })).toMatchObject({
      tone: 'unknown',
      reason: 'no-holders',
      shares: null,
    })
  })
})

describe('the coin with the most to say', () => {
  const quiet = coin({ audit: { devMints: null, botsPercent: null } })
  const bare = coin({ stage: 'legendary', audit: null, liquidityUsd: null })
  const held = coin({ stage: 'legendary' })

  test('is the one with a line on its creator', () => {
    const loud = coin()
    expect(mostToSay([quiet, loud, quiet])).toBe(loud)
  })

  test('is one whose holders are known, whatever else is not', () => {
    expect(mostToSay([bare, held, bare])).toBe(held)
  })

  test('is nobody in an empty list', () => {
    expect(mostToSay([])).toBeNull()
  })
})
