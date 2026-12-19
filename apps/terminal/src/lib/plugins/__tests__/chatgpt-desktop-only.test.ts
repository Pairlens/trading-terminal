// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import {
  BOOTSTRAP_PLUGINS,
  CHATGPT_BOOTSTRAP_PLUGIN,
} from '@/lib/plugins/bootstrap-bundle'
import {
  findOfferableBundledManifest,
  listOfferableBundledManifests,
} from '@/lib/plugins/offerable-bundled'
import { isStandalone } from '@/lib/platform'

/**
 * OpenAI allows this sign-in for an app that runs on the person's own machine,
 * and the callback needs a listener a tab cannot open. A browser build must
 * not ship it, list it, or offer it back in the Plugin Store.
 */
describe('ChatGPT plan sign-in is desktop only', () => {
  const id = CHATGPT_BOOTSTRAP_PLUGIN.manifest.id

  test('these tests stand in for the browser build', () => {
    expect(isStandalone).toBe(false)
  })

  test('a browser build does not bundle it', () => {
    expect(BOOTSTRAP_PLUGINS.map((p) => p.manifest.id)).not.toContain(id)
  })

  test('a browser build never offers it in the Plugin Store', () => {
    expect(findOfferableBundledManifest(id)).toBeNull()
    expect(listOfferableBundledManifests().map((m) => m.id)).not.toContain(id)
  })
})
