// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { z } from 'astro/zod'

const docs = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/docs' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    /** What the page is called in a page of results, where "Bots" or "The chart"
     * says too little: the words somebody would search for. At most 44
     * characters, because " · Pairlens Docs" comes after it. */
    searchTitle: z.string().max(44).optional(),
    /** Sidebar group (audience-oriented). Omit to hide from the grouped nav. */
    group: z
      .enum(['get-started', 'traders', 'builders', 'institutions', 'reference'])
      .optional(),
    /** Slug of the parent doc — makes this a nested child in the sidebar. */
    parent: z.string().optional(),
    /** Sort order within its group / parent. */
    order: z.number().default(999),
    /** Short eyebrow above the H1 (defaults from the group). */
    eyebrow: z.string().optional(),
    /** Meta line bits. */
    updated: z.string().optional(),
    readTime: z.string().optional(),
  }),
})

/**
 * Legal documents (/privacy, /terms). Separate from `docs` because they get
 * their own layout, carry an effective date rather than a sidebar group, and
 * must never be pulled into the docs nav or the ⌘K palette.
 */
const legal = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/legal' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    /** Human-readable date the version took effect. */
    effective: z.string(),
    /** One-paragraph plain-language summary shown above the document. */
    summary: z.string(),
  }),
})

/**
 * The community plugins, straight from the registry's folders: a plugin that is
 * merged there gets its page here (`pages/plugins/community/[slug].astro`). The
 * registry checks these files before they are merged; this only picks what the
 * page shows. The registry is in package.json for the same reason: Vercel skips
 * a site whose own packages did not change.
 */
const COMMUNITY = '../registry/community'
const folder = ({ entry }: { entry: string }) => entry.split('/')[0]
const words = z.record(z.string(), z.string())

const communityManifests = defineCollection({
  loader: glob({
    pattern: '*/manifest.json',
    base: COMMUNITY,
    generateId: folder,
  }),
  schema: z.object({
    id: z.string(),
    name: z.string(),
    version: z.string(),
    author: z.string(),
    capabilities: z.array(z.object({ id: z.string() })),
    network: z.object({ hosts: z.array(z.string()).optional() }).optional(),
    theme: z
      .object({
        previewColors: z
          .object({ light: z.array(z.string()), dark: z.array(z.string()) })
          .optional(),
      })
      .optional(),
    contributes: z
      .object({
        panels: z
          .array(
            z.object({
              label: words,
              description: words.optional(),
              requires: z.array(z.string()).optional(),
            }),
          )
          .optional(),
      })
      .optional(),
  }),
})

const communityStores = defineCollection({
  loader: glob({
    pattern: '*/store.json',
    base: COMMUNITY,
    generateId: folder,
  }),
  schema: z.object({
    githubUser: z.string(),
    tagline: z.string(),
    longDescription: z.string().optional(),
  }),
})

export const collections = {
  docs,
  legal,
  communityManifests,
  communityStores,
}
