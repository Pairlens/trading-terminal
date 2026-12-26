// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The addresses in a report, held against the pages it read.
 *
 * A model can write an address nobody opened: one it remembers, one it got
 * slightly wrong, or one that a page asked it to write. The first two are
 * quotes that prove nothing, and the third is how a page would get something
 * out of the terminal. So a link stays only when its page is on the list, and
 * a picture, which is fetched without anybody pressing it, never does.
 */
import type { ResearchSource } from './web'

/** One pair of brackets inside an address is common on Wikipedia. */
const ADDRESS = String.raw`((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?`
const PICTURE = new RegExp(String.raw`!\[[^\]]*\]\(${ADDRESS}\)`, 'g')
const LINK = new RegExp(String.raw`\[([^\]]+)\]\(${ADDRESS}\)`, 'g')
/** Some models close a quote with these. */
const FULL_WIDTH = /【([^】\]]+)\]\(([^)]+)\)】/g
/** An address on its own. The ones in a link are behind a bracket. */
const LOOSE = /(?<!\]\()<?(https?:\/\/[^\s<>)\]]+)>?/g

/** What two ways of writing the same address have in common. */
function bare(url: string): string {
  try {
    const { host, pathname, searchParams } = new URL(url)
    for (const key of [...searchParams.keys()])
      if (/^(utm_|ref$|source$|fbclid|gclid)/.test(key))
        searchParams.delete(key)
    const query = searchParams.toString()
    return `${host.replace(/^www\./, '')}${pathname.replace(/\/+$/, '')}${query && `?${query}`}`.toLowerCase()
  } catch {
    return url
  }
}

/** An address as the list spells it. Null when nobody read that page. */
export function knownAddress(
  url: string,
  sources: ReadonlyArray<ResearchSource>,
): string | null {
  const wanted = bare(url)
  return sources.find((source) => bare(source.url) === wanted)?.url ?? null
}

export function keepKnownLinks(
  report: string,
  sources: ReadonlyArray<ResearchSource>,
): string {
  const known = new Map(sources.map(({ url }) => [bare(url), url]))
  return (
    report
      .replace(FULL_WIDTH, '[$1]($2)')
      .replace(PICTURE, '')
      // The list spells it, so that the quote finds its number.
      .replace(LINK, (_, words: string, url: string) => {
        const source = known.get(bare(url))
        return source ? `[${words}](${source})` : words
      })
      .replace(LOOSE, (_, url: string) => {
        const end = url.match(/[.,;:!?]+$/)?.[0] ?? ''
        const source = known.get(bare(url.slice(0, url.length - end.length)))
        return source ? `[${new URL(source).host}](${source})${end}` : end
      })
  )
}
