// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { SITE } from './site'
import type { Field } from '@pairlens/design-system/classes'
import type { CollectionEntry } from 'astro:content'

export type Doc = CollectionEntry<'docs'>

export const GROUPS = [
  { key: 'get-started', label: 'Get started', hue: 'cyan' },
  { key: 'traders', label: 'For traders', hue: 'gold' },
  { key: 'builders', label: 'For builders', hue: 'iris' },
  { key: 'institutions', label: 'For institutions', hue: 'magenta' },
  { key: 'reference', label: 'Reference', hue: 'green' },
] as const satisfies ReadonlyArray<{ key: string; label: string; hue: Field }>

export type NavNode = {
  id: string
  title: string
  href: string
  children: Array<NavNode>
}

export type NavGroup = {
  key: string
  label: string
  hue: Field
  items: Array<NavNode>
}

const byOrder = (a: Doc, b: Doc) => a.data.order - b.data.order

/** Build the grouped, one-level-nested sidebar tree from doc frontmatter. */
export function buildDocsNav(docs: Array<Doc>): Array<NavGroup> {
  const inGroups = docs.filter((d) => d.data.group)
  return GROUPS.map((g) => {
    const groupDocs = inGroups.filter((d) => d.data.group === g.key)
    const parents = groupDocs.filter((d) => !d.data.parent).sort(byOrder)
    const items: Array<NavNode> = parents.map((p) => ({
      id: p.id,
      title: p.data.title,
      href: `/docs/${p.id}`,
      children: groupDocs
        .filter((d) => d.data.parent === p.id)
        .sort(byOrder)
        .map((c) => ({
          id: c.id,
          title: c.data.title,
          href: `/docs/${c.id}`,
          children: [],
        })),
    }))
    return { ...g, items }
  }).filter((g) => g.items.length > 0)
}

/** Every page in the order of the sidebar, for the pager and the search. */
export function flattenDocs(docs: Array<Doc>): Array<Doc> {
  const nav = buildDocsNav(docs)
  const byId = new Map(docs.map((d) => [d.id, d]))
  const out: Array<Doc> = []
  for (const group of nav) {
    for (const item of group.items) {
      const d = byId.get(item.id)
      if (d) out.push(d)
      for (const child of item.children) {
        const cd = byId.get(child.id)
        if (cd) out.push(cd)
      }
    }
  }
  return out
}

export function groupLabel(key?: string): string {
  return GROUPS.find((g) => g.key === key)?.label ?? 'Docs'
}

/**
 * Where "Edit this page on GitHub" goes. `filePath` carries the real extension (.md / .mdx),
 * which the id alone does not; it is relative to this Astro project, so the
 * monorepo prefix goes back on.
 */
export function docEditUrl(doc: Doc): string {
  const path = doc.filePath ?? `src/content/docs/${doc.id}.md`
  return `${SITE.repo}/edit/main/apps/marketing/${path}`
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** "22 DEC 2026", as the files write it, said in full. */
export function longDate(updated: string): string {
  const [day, short, year] = updated.split(' ')
  const month = MONTHS.find((name) =>
    name.toUpperCase().startsWith(short.toUpperCase()),
  )
  return `${Number(day)} ${month} ${year}`
}

const COUNTED = [
  'Zero',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
]

/** "5 min read", as the files write it, said in full. */
export function readingTime(readTime: string): string {
  const minutes = Number.parseInt(readTime, 10)
  return `${COUNTED[minutes] ?? minutes} ${minutes === 1 ? 'minute' : 'minutes'} to read`
}
