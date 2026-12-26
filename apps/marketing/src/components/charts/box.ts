// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "What comes in the box?" Counted in the library itself by
// __tests__/box.test.ts, so a new version cannot make these wrong unnoticed.
import { CATALOG } from './catalog/pages'
import type { GroundName } from '@pairlens/design-system/classes'
import type { CatalogPage } from './catalog/pages'

export interface Boxed {
  count: number
  of: string
  on: GroundName
  /** Where all of them are. */
  href: string
  /** The page that is at, when it is another one than Charts. */
  page?: CatalogPage
}

const { indicators, drawings, types, tools } = CATALOG
export const PAGES_IN_THE_BOX: ReadonlyArray<Boxed & { page: CatalogPage }> = [
  indicators,
  drawings,
  types,
  tools,
].map((page) => ({
  count: page.count,
  of: page.of,
  on: page.on,
  href: page.path,
  page,
}))

export const BOX: ReadonlyArray<Boxed> = [
  ...PAGES_IN_THE_BOX,
  {
    count: 4,
    of: 'price scale modes',
    on: 'orange',
    href: `${types.path}#all-price-scales`,
    page: types,
  },
  { count: 0, of: 'CSS classes to fight', on: 'cream', href: '#style' },
]
