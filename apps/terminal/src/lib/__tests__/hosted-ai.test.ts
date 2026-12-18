// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, test } from 'bun:test'

import { hostedAiEnabled, parseHostedAiFlag } from '../hosted-ai'

describe('the hosted AI switch', () => {
  test('only an explicit yes turns it on', () => {
    for (const on of ['1', 'true', 'TRUE', ' yes ', 'on']) {
      expect(parseHostedAiFlag(on)).toBe(true)
    }
    for (const off of [undefined, '', '0', 'false', 'no', 'off', 'maybe']) {
      expect(parseHostedAiFlag(off)).toBe(false)
    }
  })

  test('a stock build sells no AI', () => {
    // No VITE_PAIRLENS_HOSTED_AI in the test environment, as in a default
    // build. Everything hosted hangs off this one answer.
    expect(hostedAiEnabled()).toBe(false)
  })
})

/**
 * Read from source, like `trading-gate-coverage.test.ts`: each of these is a
 * line inside a component that needs half the app to render, and a surface
 * that forgets the switch is a price tag back in a build that sells nothing.
 */
describe('nothing sells hosted AI around the switch', () => {
  const SRC = join(import.meta.dir, '..', '..')

  function sourceFiles(dir: string): Array<string> {
    const out: Array<string> = []
    for (const entry of readdirSync(dir)) {
      if (entry === '__tests__' || entry === 'locales') continue
      const path = join(dir, entry)
      if (statSync(path).isDirectory()) out.push(...sourceFiles(path))
      else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith('.gen.ts')) {
        out.push(path)
      }
    }
    return out
  }

  const files = sourceFiles(SRC).map((path) => ({
    path: relative(SRC, path),
    text: readFileSync(path, 'utf8'),
  }))

  test('the env variable is read in exactly one module', () => {
    const readers = files
      .filter(({ text }) =>
        text.includes('import.meta.env.VITE_PAIRLENS_HOSTED_AI'),
      )
      .map(({ path }) => path)
    expect(readers).toEqual(['lib/hosted-ai.ts'])
  })

  test('every module that renders a plan or an upgrade asks the switch first', () => {
    // The components that put a price or a "subscribe" button on screen.
    const SELLING =
      /IntelligenceUpgradePrompt|UpgradeRequiredPrompt|IntelligenceUpsell|CreditPackButtons|useIntelligenceCheckout/
    // Where those are DEFINED, plus the post-payment landing page, which is
    // reached from Stripe and never from inside the terminal.
    const DEFINITIONS = new Set([
      'components/billing/intelligence-upsell.tsx',
      'components/capability-gate.tsx',
      'hooks/use-billing.ts',
      'routes/checkout.success.tsx',
    ])
    const unguarded = files
      .filter(({ path }) => !DEFINITIONS.has(path))
      .filter(({ text }) => SELLING.test(text))
      .filter(({ text }) => !text.includes('hostedAiEnabled'))
      .map(({ path }) => path)
    expect(unguarded).toEqual([])
  })

  test('the billing section is not in the stock navigation', async () => {
    const { VISIBLE_SECTION_IDS } =
      await import('@/components/settings/settings-nav')
    expect(VISIBLE_SECTION_IDS.has('billing')).toBe(false)
    expect(VISIBLE_SECTION_IDS.has('ai')).toBe(true)
  })
})
