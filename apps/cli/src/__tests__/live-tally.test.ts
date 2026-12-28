// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { reserve, spentToday, tallyPath } from '../live-tally'

const HOUR = 60 * 60 * 1000
const NOW = 1_798_416_000_000

let dir: string
let path: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pairlens-cli-tally-'))
  path = tallyPath(join(dir, 'new', 'cli.json'))
})

afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('the tally of live orders', () => {
  it('lets orders through until the day is full', () => {
    expect(spentToday(path, NOW)).toBe(0)
    expect(reserve(60, 100, path, NOW).fits).toBe(true)
    expect(reserve(41, 100, path, NOW)).toEqual({ fits: false, spentUsd: 60 })
    // The one that did not fit takes no room, so one that does still can.
    expect(reserve(40, 100, path, NOW).fits).toBe(true)
    expect(spentToday(path, NOW)).toBe(100)
  })

  it('forgets an order after 24 hours, and one that was refused at once', () => {
    reserve(60, 100, path, NOW)
    const refused = reserve(30, 100, path, NOW + HOUR)
    if (refused.fits) refused.takeBack()
    expect(spentToday(path, NOW + HOUR)).toBe(60)
    expect(spentToday(path, NOW + 24 * HOUR)).toBe(0)
  })

  it('goes by who wrote first when two come at once', () => {
    // The other command has written its line and not read the file yet.
    reserve(60, 100, path, NOW)
    expect(reserve(60, 100, path, NOW)).toEqual({ fits: false, spentUsd: 60 })
    expect(spentToday(path, NOW)).toBe(60)
  })

  it('reads past a line that is broken', () => {
    reserve(60, 100, path, NOW)
    appendFileSync(path, '{"id":"half\n[]\nnull\n')
    expect(reserve(50, 100, path, NOW)).toEqual({ fits: false, spentUsd: 60 })
  })
})
