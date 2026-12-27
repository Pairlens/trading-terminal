// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a report read on the web. */
import type { WebSearchResult } from '@pairlens/shared/plugin-types'

export type ResearchSource = {
  url: string
  title: string
  publishDate?: string | null
}

const EXCERPT_CHARACTERS = 1_000
/** A page that was opened on purpose gets more room than a search result. */
export const PAGE_CHARACTERS = 6_000

/**
 * The answer of whoever searched, or of whoever read a page. It comes from a
 * plugin nobody here wrote, so what does not fit is dropped, and an address
 * has to be a web page: it ends up as a link to press.
 */
export function parseWebSearchResponse(raw: unknown): Array<WebSearchResult> {
  if (typeof raw !== 'object' || raw === null) return []
  const results = (raw as { results?: unknown }).results
  if (!Array.isArray(results)) return []

  const seen = new Set<string>()
  const parsed: Array<WebSearchResult> = []
  for (const entry of results) {
    if (typeof entry !== 'object' || entry === null) continue
    const r = entry as Record<string, unknown>
    const url = typeof r['url'] === 'string' ? r['url'].trim() : ''
    if (!/^https?:\/\//.test(url) || seen.has(url)) continue
    seen.add(url)
    parsed.push({
      url,
      title: typeof r['title'] === 'string' && r['title'] ? r['title'] : url,
      excerpt: typeof r['excerpt'] === 'string' ? r['excerpt'] : '',
      publishDate:
        typeof r['publishDate'] === 'string' ? r['publishDate'] : null,
    })
  }
  return parsed
}

/** Every page a report may quote, in the order they were found. */
export class Library {
  private readonly pages = new Map<string, WebSearchResult>()

  /** `allowed` is where the user said it may read. */
  constructor(
    private readonly allowed: (url: string) => boolean = () => true,
  ) {}

  /** Adds what is new, or known by its title only, and answers with that. */
  add(results: ReadonlyArray<WebSearchResult>): Array<WebSearchResult> {
    const fresh = results.filter(
      ({ url, excerpt }) =>
        this.allowed(url) &&
        (!this.pages.has(url) || (excerpt && !this.textOf(url))),
    )
    for (const page of fresh)
      this.pages.set(page.url, {
        ...page,
        excerpt: page.excerpt.slice(0, EXCERPT_CHARACTERS),
      })
    return fresh
  }

  /** The text of a page that a search had found before. */
  open({ url, excerpt }: WebSearchResult): void {
    const page = this.pages.get(url)
    if (page && excerpt)
      this.pages.set(url, {
        ...page,
        excerpt: excerpt.slice(0, PAGE_CHARACTERS),
      })
  }

  has(url: string): boolean {
    return this.pages.has(url)
  }

  get size(): number {
    return this.pages.size
  }

  sources(): Array<ResearchSource> {
    return [...this.pages.values()].map(({ url, title, publishDate }) => ({
      url,
      title,
      ...(publishDate ? { publishDate } : {}),
    }))
  }

  /** What was read of one of them. */
  textOf(url: string): string {
    return this.pages.get(url)?.excerpt ?? ''
  }

  /** Puts back what `all` gave, at its full length. */
  restore(pages: ReadonlyArray<WebSearchResult>): void {
    for (const page of pages) this.pages.set(page.url, page)
  }

  /** All of it, to go on with after the terminal was closed. */
  all(): Array<WebSearchResult> {
    return [...this.pages.values()]
  }

  /** As lines of a prompt. The date is there to be weighed. */
  text(characters = PAGE_CHARACTERS): string {
    return [...this.pages.values()]
      .map(
        ({ url, title, excerpt, publishDate }) =>
          `- [${title}](${url})${publishDate ? ` (published ${publishDate})` : ''}: ${excerpt.slice(0, characters)}`,
      )
      .join('\n')
  }
}
