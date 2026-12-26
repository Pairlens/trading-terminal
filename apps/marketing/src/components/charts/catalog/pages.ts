// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The four pages under /charts that show everything of one kind, in the order
// of "What comes in the box?". The counts are compared with the library in
// ../__tests__/box.test.ts.
import type { Field } from '@pairlens/design-system/classes'

export interface CatalogPage {
  path: `/charts/${string}`
  name: string
  on: Field
  count: number
  /** What it counts, after the number: "91 indicators". */
  of: string
  /** What somebody looks for. */
  one: string
}

export const CATALOG = {
  indicators: {
    path: '/charts/indicators',
    name: 'Indicators',
    on: 'gold',
    count: 91,
    of: 'indicators',
    one: 'indicator',
  },
  drawings: {
    path: '/charts/drawing-tools',
    name: 'Drawing tools',
    on: 'green',
    count: 42,
    of: 'drawing tools',
    one: 'drawing tool',
  },
  types: {
    path: '/charts/chart-types',
    name: 'Chart types',
    on: 'cyan',
    count: 16,
    of: 'chart types',
    one: 'chart type',
  },
  tools: {
    path: '/charts/ai-tools',
    name: 'AI tools',
    on: 'magenta',
    count: 52,
    of: 'tools for an AI agent',
    one: 'tool',
  },
} as const satisfies Record<string, CatalogPage>

export type CatalogName = keyof typeof CATALOG
