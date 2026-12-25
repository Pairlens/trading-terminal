// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The live run for everything that is not an exchange. OPT-IN, network-bound:
 *
 *   PAIRLENS_LIVE_CONNECTORS=1 bun test packages/plugins/src/__tests__/live/sources.test.ts
 *
 * See `sources.ts` for what is asked of whom.
 */

import { afterAll, describe, expect, it } from 'bun:test'

import { isProviderThrottledError } from '@pairlens/market-engine/errors'

import { LIVE_SOURCES, NOT_CHECKED } from './sources'

const LIVE = process.env.PAIRLENS_LIVE_CONNECTORS === '1'

/** These sources count requests per minute and per address, and the address is
 *  shared with whoever else is testing something on GitHub. */
const THROTTLE_WAIT = 65_000
const THROTTLE_TRIES = 3

/** What came back, or the error. A source that is only out of requests is
 *  asked again a minute later. */
async function ask(
  check: () => Promise<string>,
  triesLeft = THROTTLE_TRIES,
): Promise<string | Error> {
  try {
    return await check()
  } catch (err) {
    if (isProviderThrottledError(err) && triesLeft > 1) {
      await Bun.sleep(THROTTLE_WAIT)
      return ask(check, triesLeft - 1)
    }
    return err instanceof Error ? err : new Error(String(err))
  }
}

describe.skipIf(!LIVE)('live sources', () => {
  const lines: Array<string> = []

  afterAll(() => {
    if (lines.length === 0) return
    console.log('\n' + lines.join('\n') + '\n')
    for (const [plugin, why] of Object.entries(NOT_CHECKED)) {
      console.log(`not checked: ${plugin} (${why})`)
    }
  })

  for (const { name, check } of LIVE_SOURCES) {
    it(
      name,
      async () => {
        const answer = await ask(check)
        const failed = answer instanceof Error
        const said = failed ? answer.message : answer
        // Out of requests says nothing about us. It is named in the table, so
        // a source that was never read cannot pass for one that was.
        const unread = isProviderThrottledError(answer)
        lines.push(
          `${unread ? 'BUSY' : failed ? 'FAIL' : 'PASS'}  ${name}: ${said}`,
        )
        expect(failed && !unread, `${name}: ${said}`).toBe(false)
      },
      5 * 60_000,
    )
  }
})
