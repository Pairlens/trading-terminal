// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a report read on the web, and what it asks for first. */
import { baseOf } from './subject'

import type {
  WebSearchRequest,
  WebSearchResult,
} from '@pairlens/shared/plugin-types'
import type { ResearchSubject } from './subject'

export type ResearchSource = { url: string; title: string }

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

  /** Adds what is new and answers with that. */
  add(results: ReadonlyArray<WebSearchResult>): Array<WebSearchResult> {
    const fresh = results.filter(({ url }) => !this.pages.has(url))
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
    return [...this.pages.values()].map(({ url, title }) => ({ url, title }))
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

/**
 * The first round of searches. Four, which is as many as a search provider
 * runs for one request. What they leave open is for the second round.
 */
export function firstSearch(
  subject: ResearchSubject,
  name: string,
  question = '',
  now = new Date(),
): WebSearchRequest {
  const month = now.toLocaleString('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const address = `"${baseOf(subject)}"`
  const queries: Record<ResearchSubject['cls'], Array<string>> = {
    spot: [
      `why is ${name} crypto moving this week`,
      `${name} crypto news ${month}`,
      `${name} upcoming events unlock upgrade ETF regulation ${month}`,
      `crypto market outlook Fed ${month}`,
    ],
    perp: [
      `why is ${name} crypto moving this week`,
      `${name} crypto news ${month}`,
      `${name} funding rate open interest liquidations ${month}`,
      `crypto market outlook Fed ${month}`,
    ],
    dex: [
      `${name} token ${subject.market} news`,
      address,
      `${name} token team audit exploit unlock`,
      `${subject.market} DeFi news ${month}`,
    ],
    memecoin: [
      `${name} memecoin`,
      address,
      `${name} memecoin creator rug pull holders`,
      `memecoin market ${month}`,
    ],
    stocks: [
      `why is ${name} stock moving this week`,
      `${name} earnings guidance analyst price target ${month}`,
      `${name} stock risks competition lawsuit`,
      `stock market outlook Fed ${month}`,
    ],
    prediction: [
      name,
      `${name} latest news ${month}`,
      `${name} forecast poll probability`,
      `${name} official date rules result`,
    ],
    nft: [
      `${name} NFT news ${month}`,
      `${name} NFT team roadmap`,
      `${name} NFT floor price holders`,
      `NFT market ${month}`,
    ],
  }
  const asked = question.trim()
  return {
    objective: [
      `What a trader has to know about ${name}${name === subject.id ? '' : ` (${subject.id})`} on ${subject.market} today: what moved it, what is coming with its date, and what speaks against it.`,
      ...(asked ? [`Above all: ${asked}`] : []),
    ].join(' '),
    search_queries: asked
      ? [asked, ...queries[subject.cls].slice(0, 3)]
      : queries[subject.cls],
    max_results: 16,
  }
}
