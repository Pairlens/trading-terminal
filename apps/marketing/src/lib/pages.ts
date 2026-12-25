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
  '/ai': { name: 'Your AI', on: 'iris' },
  '/plugins': { name: 'Plugins', on: 'magenta' },
  '/charts': { name: 'Charts', on: 'green' },
  '/licensing': { name: 'Licensing', on: 'gold' },
  '/docs': { name: 'Docs', on: 'cyan' },
  '/install': { name: 'Download', on: 'orange' },
  '/affiliates': { name: 'Affiliates', on: 'green' },
  '/privacy': { name: 'Privacy', on: 'gold' },
  '/terms': { name: 'Terms', on: 'gold' },
}

export const isDocs = (path: string) => /^\/docs(\/|$)/.test(path)

/** The page of one plugin, and not the one with all of them. */
export const isPlugin = (path: string) => /^\/plugins\/[^/?#]/.test(path)

/** The page at a path, whichever article of the docs it is. A plugin's page
 * counts as Plugins here, and says its own name and colour in `data-page` and
 * `data-page-on`. Nothing for an address that is not a page of the site, like
 * /llms.txt. */
export function pageAt(path: string): Page | undefined {
  const address = path.replace(/[?#].*$/, '')
  if (isDocs(address)) return PAGES['/docs']
  if (isPlugin(address)) return PAGES['/plugins']
  return PAGES[address.replace(/(?<=.)\/$/, '')]
}

/** Every address but the articles of the docs and the pages of the plugins. */
export const ADDRESSES = Object.keys(PAGES)
