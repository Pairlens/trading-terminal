// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A memory is text for the model and for the user's own list. The terminal
 * asks before it keeps one, but it never asks before it uses one, so nothing
 * that checks, sizes, sends or approves an order may know that they exist.
 */
import { expect, test } from 'bun:test'
import { Glob } from 'bun'

const SRC = new URL('../../../', import.meta.url).pathname

/** The places that may read what is remembered. */
const ALLOWED = [
  'components/assistant-dock/',
  'components/assistant-memory/',
  'components/copilot/copilot-chat-message.tsx',
  'components/messages/news.tsx',
  'components/settings/ai-section.tsx',
  'hooks/use-idea-price-lines.ts',
  'lib/assistant-core/',
  'lib/assistant-memory/',
  'lib/sync/',
  'mobile/lib/idea-message.tsx',
  'mobile/panels/copilot-panel.tsx',
  'routes/_terminal.tsx',
  'stores/assistant-memory-store.ts',
]

test('only the assistant, its list and the chart know what is remembered', async () => {
  const strangers: Array<string> = []
  for await (const path of new Glob('**/*.{ts,tsx}').scan(SRC)) {
    if (ALLOWED.some((place) => path.startsWith(place))) continue
    const source = await Bun.file(SRC + path).text()
    if (/from '[^']*assistant-memory/.test(source)) strangers.push(path)
  }
  expect(strangers).toEqual([])
})
