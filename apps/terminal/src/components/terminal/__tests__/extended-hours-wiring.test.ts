// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

/**
 * Extended-hours routing is an opt-in that must stay narrow, and every part of
 * that narrowness is invisible to the type checker: `extendedHours` is just a
 * boolean on an untyped order-params bag, so nothing stops a refactor from
 * sending it on a market order, on a crypto venue, or from a toggle the user
 * left on last Tuesday.
 *
 * The venue-side contract is exercised for real in the Alpaca connector's
 * order-executor tests (limit only, no stops, composes with the fractional
 * DAY rule). What this file pins is the two tickets' wiring:
 *
 *   1. eligibility is equities AND a limit order, on both surfaces,
 *   2. the flag reaches `placeOrder` only when eligible,
 *   3. the toggle resets when eligibility is lost, and is not persisted.
 *
 * Both tickets are asserted because they are separate implementations of the
 * same promise, and the mobile one is easy to forget.
 */

const SRC = join(import.meta.dir, '..', '..', '..')

/** Source with comments stripped, so prose can't satisfy an assertion. */
function read(relative: string): string {
  return readFileSync(join(SRC, relative), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

const TICKETS = [
  ['desktop', 'components/terminal/trade-entry-panel.tsx'],
  ['mobile', 'mobile/panels/trade-panel.tsx'],
] as const

describe.each(TICKETS)('%s ticket — extended-hours wiring', (name, path) => {
  const src = read(path)
  const policy = name === 'mobile' ? read('mobile/lib/equity-ticket.ts') : src

  test('eligibility is equities AND a limit order', () => {
    expect(src).toContain(
      "marketInfo?.assetClasses?.includes('stocks') === true",
    )
    expect(policy).toMatch(
      /extendedHoursEligible\s*=\s*isEquities && orderType === 'limit'/,
    )
  })

  test('the flag reaches placeOrder only when eligible', () => {
    // Both the user's toggle AND the eligibility gate, never one alone.
    expect(src).toMatch(/extendedHours && extendedHoursEligible/)
    // No unguarded assignment anywhere else in the ticket.
    const assignments = src.match(
      /extendedHours: true|'extendedHours'\] = true/g,
    )
    expect(assignments).toHaveLength(1)
  })

  test('the toggle clears itself when eligibility is lost', () => {
    if (name === 'mobile') {
      expect(src).toMatch(
        /setExtendedHoursChoice\(null\)\s*}, \[focusedVenue, focusedPair, extendedHoursEligible\]/,
      )
      return
    }
    expect(src).toMatch(
      /if \(!extendedHoursEligible && extendedHours\) setExtendedHours\(false\)/,
    )
  })

  test('the toggle is not persisted across orders', () => {
    // usePersistedState would carry a thin-session choice into tomorrow.
    expect(src).toContain(
      name === 'mobile'
        ? 'const [extendedHoursChoice, setExtendedHoursChoice] = useState'
        : 'const [extendedHours, setExtendedHours] = useState',
    )
    expect(src).not.toMatch(/usePersistedState[^\n]*extendedHours/i)
    expect(src).not.toMatch(/trade:extendedHours/)
  })

  test('the control is only rendered when eligible', () => {
    expect(src).toMatch(/\{extendedHoursEligible \?|\{extendedHoursEligible &&/)
  })

  test('the broker supplies the session only for stocks', () => {
    expect(src).toContain('useEquitySessionPhase(isEquities)')
    expect(src + policy).not.toMatch(/09:30|16:00|getHours\(|America\/New_York/)
  })

  test('the session note explains why order types are disabled', () => {
    expect(src).toMatch(/\{outsideRegularHours &&/)
    expect(src.replace(/\s+/g, ' ')).toContain(
      "sessionPhase === 'closed' ? 'session.ticketClosedNote' : 'session.ticketExtendedNote'",
    )
  })
})

describe('mobile ticket outside regular hours', () => {
  const src = read('mobile/panels/trade-panel.tsx')
  const flat = src.replace(/\s+/g, ' ')

  test('the policy drives both segments and the shared chart draft', () => {
    expect(flat).toMatch(
      /equityTicketPolicy\(\{ isEquities, sessionPhase, orderType, extendedHoursChoice,? \}\)/,
    )
    expect(flat).toContain(
      "active={orderType === 'market'} disabled={outsideRegularHours}",
    )
    expect(flat).toContain(
      "active={orderType === 'stop'} disabled={!supportsStop || outsideRegularHours}",
    )
    expect(flat).toContain(
      "if (outsideRegularHours) { if (needsLimit) setOrderType('limit') return",
    )
  })

  test('a stale draft cannot submit before the effect or finish a hold across sessions', () => {
    const gate = /const canSubmit\s*=([\s\S]*?)\n\n/.exec(src)?.[1]
    expect(gate).toContain('!needsLimit &&')
    expect(flat).toContain('if (!canSubmit) return')
    expect(flat).toContain(
      '<TradeSlideConfirm key={isEquities ? sessionPhase : null}',
    )
  })

  test('the submit callback follows the displayed routing choice', () => {
    expect(src).toContain('setExtendedHoursChoice(!extendedHours)')
    const deps =
      /const handleSubmit = useCallback\([\s\S]*?\n\s*\}, \[([^\]]+)\]/.exec(
        src,
      )?.[1]
    expect(deps).toMatch(/\bextendedHours,/)
    expect(deps).toMatch(/\bextendedHoursEligible,/)
  })
})

/**
 * Desktop-specific controls and local state. Mobile policy cases exercise
 * the same broker calendar in mobile/__tests__/equity-ticket.test.ts.
 *
 * Extended hours stopped being a label the day the ticket started refusing
 * market orders on its own. Three things make that honest, and all three are
 * invisible to the type checker:
 *
 *   1. the phase comes from the BROKER's calendar, never a 09:30 literal —
 *      holidays and half days are the whole point,
 *   2. a phase that is merely unknown (no venue, no credential, first render)
 *      is not treated as "closed", which would lock a perfectly open market
 *      into limit-only,
 *   3. the pre/post default for the routing toggle yields to the user the
 *      moment they touch it, and still never persists.
 */
describe('desktop ticket — out-of-hours coercion', () => {
  const src = read('components/terminal/trade-entry-panel.tsx')
  /** Whitespace-normalized, so a prettier line break cannot fail an assertion. */
  const flat = src.replace(/\s+/g, ' ')

  test('an unknown phase is not treated as closed', () => {
    expect(flat).toContain(
      "outsideRegularHours = isEquities && sessionPhase !== null && sessionPhase !== 'rth'",
    )
  })

  test('outside regular hours the type is coerced to limit', () => {
    expect(flat).toContain(
      "if (outsideRegularHours && orderType !== 'limit') setOrderType('limit')",
    )
    // And the controls that are no longer reachable say so.
    expect(flat).toContain(
      "disabled={outsideRegularHours && value !== 'limit'}",
    )
  })

  test('the pre/post default yields to the user and never persists', () => {
    expect(flat).toContain(
      'const [extendedHoursTouched, setExtendedHoursTouched] = useState(false)',
    )
    expect(flat).toContain(
      'if (extendedHoursTouched || !extendedHoursEligible) return',
    )
    expect(flat).toMatch(
      /if \(sessionPhase === 'pre' \|\| sessionPhase === 'post'\) \{ setExtendedHours\(true\) \}/,
    )
    expect(flat).toContain('setExtendedHoursTouched(true)')
    expect(src).not.toMatch(/usePersistedState[^\n]*extendedHoursTouched/i)
  })
})
