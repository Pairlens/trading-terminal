// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The pages, and the ground each one opens on. A link to a page takes this
// colour under the pointer, and the page opens out of the link in it
// (scripts/page-turn.ts). `__tests__/pages.test.ts` compares it with the pages.
import type { Field } from '@pairlens/design-system/classes'

export interface Page {
  name: string
  /** `page` is the dark ground of the site. The page of a theme is in the
   * theme's own colour. */
  on: Field | 'page' | `#${string}`
}

const PAGES: Record<string, Page> = {
  '/': { name: 'Pairlens', on: 'page' },
  '/browser': { name: 'Built-in browser', on: 'orange' },
  '/ai': { name: 'Your AI', on: 'iris' },
  '/mcp': { name: 'MCP', on: 'cyan' },
  '/headless': { name: 'Headless', on: 'page' },
  '/plugins': { name: 'Plugins', on: 'magenta' },
  '/charts': { name: 'Charts', on: 'green' },
  '/connectors': { name: 'Connectors', on: 'gold' },
  '/licensing': { name: 'Licensing', on: 'gold' },
  '/compare': { name: 'Compare', on: 'iris' },
  '/docs': { name: 'Docs', on: 'cyan' },
  '/install': { name: 'Download', on: 'orange' },
  '/affiliates': { name: 'Affiliates', on: 'green' },
  '/privacy': { name: 'Privacy', on: 'gold' },
  '/terms': { name: 'Terms', on: 'gold' },
}

export const isDocs = (path: string) => /^\/docs(\/|$)/.test(path)

/** The page of one plugin, and not the one with all of them. */
export const isPlugin = (path: string) => /^\/plugins\/[^/?#]/.test(path)

/** One of the pages with everything that is in the charting library. */
const isCatalog = (path: string) => /^\/charts\/[^/?#]/.test(path)

/** Pairlens next to one other product. */
const isComparison = (path: string) => /^\/compare\/[^/?#]/.test(path)

/** A page that belongs to another one, and has a link back to it. */
export const isInside = (path: string) =>
  isPlugin(path) || isCatalog(path) || isComparison(path)

/** The page at a path, whichever article of the docs it is. A plugin's page
 * counts as Plugins here, one under /charts as Charts, one under /compare as
 * Compare, and all three say their own name and colour in `data-page` and
 * `data-page-on`. Nothing for an address that is not a page of the site, like
 * /llms.txt. */
export function pageAt(path: string): Page | undefined {
  const address = path.replace(/[?#].*$/, '')
  if (isDocs(address)) return PAGES['/docs']
  if (isPlugin(address)) return PAGES['/plugins']
  if (isCatalog(address)) return PAGES['/charts']
  if (isComparison(address)) return PAGES['/compare']
  return PAGES[address.replace(/(?<=.)\/$/, '')]
}

/** Every address but the articles of the docs, the pages of the plugins and the
 * ones under /charts and /compare. */
export const ADDRESSES = Object.keys(PAGES)
