// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "What comes in the box?" Counted in the library itself by
// __tests__/box.test.ts, so a new version cannot make these wrong unnoticed.
import type { GroundName } from '@pairlens/design-system/classes'

export const BOX: ReadonlyArray<{
  count: number
  of: string
  on: GroundName
}> = [
  { count: 90, of: 'indicators built in', on: 'gold' },
  { count: 42, of: 'drawing tools', on: 'green' },
  { count: 16, of: 'chart types', on: 'cyan' },
  { count: 52, of: 'tools for an AI agent', on: 'magenta' },
  { count: 4, of: 'price scale modes', on: 'orange' },
  { count: 0, of: 'CSS classes to fight', on: 'cream' },
]
