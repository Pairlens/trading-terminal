// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Who holds a coin, read from a live `datapi.jup.ag/v1/pools/gems` row of
 * 2026-12-25. The mistake worth pinning is the quiet one: Jupiter leaves a
 * number out when it is zero AND when it was not measured, so a gap that is
 * read as zero turns "nobody checked" into "nothing wrong".
 */
import { describe, expect, test } from 'bun:test'

import { parseAudit } from '../audit'

describe('parseAudit', () => {
  test('every share becomes a ratio', () => {
    const audit = parseAudit({
      mintAuthorityDisabled: true,
      freezeAuthorityDisabled: true,
      topHoldersPercentage: 22.120832609443323,
      devBalancePercentage: 39,
      devMints: 6,
      devMigrations: 2,
      sniperPct: 5.194,
      insiderPct: 6.922,
      botHoldersPercentage: 49.8,
      bundlerStats: { holdingPct: 8.536, holdingPctATH: 18.691 },
    })!
    expect(audit.topHoldersPercent).toBeCloseTo(0.2212, 4)
    expect(audit.creatorPercent).toBeCloseTo(0.39, 6)
    expect(audit.insidersPercent).toBeCloseTo(0.06922, 6)
    expect(audit.snipersPercent).toBeCloseTo(0.05194, 6)
    expect(audit.bundlesPercent).toBeCloseTo(0.08536, 6)
    expect(audit.botsPercent).toBeCloseTo(0.498, 6)
    expect([audit.devMints, audit.devMigrations]).toEqual([6, 2])
  })

  test('a number that is missing is unknown, never zero', () => {
    const audit = parseAudit({ mintAuthorityDisabled: true })!
    expect(audit.freezeAuthorityDisabled).toBeNull()
    expect(audit.topHoldersPercent).toBeNull()
    expect(audit.creatorPercent).toBeNull()
    expect(audit.insidersPercent).toBeNull()
    expect(audit.snipersPercent).toBeNull()
    expect(audit.bundlesPercent).toBeNull()
    expect(audit.botsPercent).toBeNull()
  })

  test('bundles that held something once and nothing now have sold', () => {
    const now = (stats: { holdingPct?: number; holdingPctATH?: number }) =>
      parseAudit({ bundlerStats: stats })!.bundlesPercent
    expect(now({ holdingPctATH: 7.147 })).toBe(0)
    // Bundles were seen and what they hold was not reported.
    expect(now({})).toBeNull()
  })

  test('no audit at all stays null', () => {
    expect(parseAudit(undefined)).toBeNull()
  })
})
