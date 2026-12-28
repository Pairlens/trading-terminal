// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useMemo,
} from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Link } from '@tanstack/react-router'
import { TrendingDown, TrendingUp } from 'lucide-react'

import { cn } from '@pairlens/ui'

import { Say } from '../research-page/names/say'
import { ResearchInlineCitation } from './research-inline-citation'
import type { ReactNode } from 'react'
import type { Components } from 'react-markdown'
import { useMarketRefOrNull } from '@/lib/market-ref/use-market-ref'
import { legacySymbolToInstrumentRef } from '@/lib/market-ref/legacy'
import { chartLinkProps } from '@/lib/market-ref/link'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Recursively extract plain text from ReactNode children */
function getTextContent(children: ReactNode): string {
  if (typeof children === 'string') return children
  if (typeof children === 'number') return String(children)
  if (Array.isArray(children)) return children.map(getTextContent).join('')
  if (isValidElement(children)) {
    const props = children.props as Record<string, unknown>
    if (props.children != null)
      return getTextContent(props.children as ReactNode)
  }
  return ''
}

/** Turn heading text into a URL-safe slug */
function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

// Colorize prices, signed percentages, and trading-pair tickers in prose
const COLORIZE_RE =
  /(\$[\d,]+(?:\.\d+)?)|(\+\d+(?:\.\d+)?%)|(-\d+(?:\.\d+)?%)|\b([A-Z0-9]{2,10}-[A-Z]{2,6})\b/g

/**
 * Inline clickable pair chip.
 *
 * The one place a symbol arrives with no context at all: it was matched out of
 * AI prose by a regex, so there is no row, no class and no venue behind it. If
 * nothing connected can serve it the chip renders as plain text rather than as
 * a link into a chart that cannot load.
 */
function TickerChip({ pair }: { pair: string }) {
  const resolveRef = useMarketRefOrNull()
  const ref = resolveRef(legacySymbolToInstrumentRef(pair))

  const className =
    'mx-0.5 inline-flex items-baseline rounded-[5px] bg-well px-1 font-mono text-[12px] font-medium no-underline transition-colors'

  if (!ref) return <span className={className}>{pair}</span>

  return (
    <Link {...chartLinkProps(ref)} className={cn(className, 'hover:bg-raised')}>
      {pair}
    </Link>
  )
}

function colorizeText(text: string): ReactNode {
  const parts: Array<ReactNode> = []
  let last = 0
  let key = 0
  let hasMatch = false

  for (const m of text.matchAll(COLORIZE_RE)) {
    hasMatch = true
    const idx = m.index
    if (idx > last) parts.push(<Say key={key++}>{text.slice(last, idx)}</Say>)

    if (m[1]) {
      // Dollar prices
      parts.push(
        <span key={key++} className="font-medium text-foreground tabular-nums">
          {m[0]}
        </span>,
      )
    } else if (m[2]) {
      // Positive %
      parts.push(
        <span
          key={key++}
          className="inline-flex items-baseline gap-0.5 text-up"
        >
          <TrendingUp className="size-3 translate-y-0.5" />
          {m[0]}
        </span>,
      )
    } else if (m[3]) {
      // Negative %
      parts.push(
        <span
          key={key++}
          className="inline-flex items-baseline gap-0.5 text-down"
        >
          <TrendingDown className="size-3 translate-y-0.5" />
          {m[0]}
        </span>,
      )
    } else {
      // Trading pair → clickable chip
      parts.push(<TickerChip key={key++} pair={m[4]} />)
    }
    last = idx + m[0].length
  }

  if (!hasMatch) return <Say>{text}</Say>
  if (last < text.length) parts.push(<Say key={key++}>{text.slice(last)}</Say>)
  return parts
}

function colorize(children: ReactNode): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === 'string') return colorizeText(child)
    if (isValidElement(child)) {
      // Never recurse into anchors — a ticker chip is itself a link, and
      // nested interactive elements are invalid HTML.
      const props = child.props as Record<string, unknown>
      if ('href' in props) return child
      if (props.children != null) {
        return cloneElement(child, {}, colorize(props.children as ReactNode))
      }
    }
    return child
  })
}

type SourceInfo = { url: string; title: string }

type ResearchMarkdownProps = {
  text: string
  sources: ReadonlyArray<SourceInfo>
  /** In a report, where it is something to read and not a note. */
  roomy?: boolean
}

/** Normalize AI citation brackets to standard markdown links.
 *  Models sometimes emit 【Title](url)】 instead of [Title](url). */
function normalizeCitations(md: string): string {
  return md.replace(/【([^】\]]+)\]\(([^)]+)\)】/g, '[$1]($2)')
}

/** What the elements of one text have in common. */
type TextAround = {
  sources: ReadonlyMap<string, SourceInfo & { index: number }>
  roomy: boolean
}

const PLUGINS = [remarkGfm]
const Around = createContext<TextAround>({ sources: new Map(), roomy: false })

function Paragraph({ children }: { children?: ReactNode }) {
  const { roomy } = useContext(Around)
  return (
    <div
      className={cn(
        'text-[13px] leading-relaxed text-foreground/80 [&:not(:last-child)]:mb-3',
        roomy && 'text-[16px] leading-[1.55] text-foreground',
      )}
    >
      {colorize(children)}
    </div>
  )
}

function Item({ children }: { children?: ReactNode }) {
  const { roomy } = useContext(Around)
  return (
    <li className={cn('leading-relaxed', roomy && 'text-[16px] leading-[1.5]')}>
      {colorize(children)}
    </li>
  )
}

function Anchor({ children, href }: { children?: ReactNode; href?: string }) {
  const { sources } = useContext(Around)
  // Known source → inline numbered citation with hover preview
  const source = href ? sources.get(href) : undefined
  if (source)
    return (
      <ResearchInlineCitation
        url={source.url}
        title={source.title}
        index={source.index}
      />
    )
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-semibold decoration-from-font underline underline-offset-2"
    >
      {children}
    </a>
  )
}

/**
 * One set for every text and every render. A function made while rendering is
 * a new component to React, so each word that arrived took the whole answer
 * off the page and put it back: the page lost its place, and a wheel or a
 * finger that was on it lost what it was moving.
 */
const ELEMENTS: Components = {
  p: Paragraph,
  h1: ({ children }) => (
    <h1 className="mt-4 mb-1.5 font-display text-[19px] leading-tight font-semibold tracking-[-0.03em] first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => {
    const id = slugify(getTextContent(children))
    return (
      <h2
        id={id}
        className="mt-4 mb-1.5 scroll-mt-4 font-display text-[19px] leading-tight font-semibold tracking-[-0.03em] first:mt-0"
      >
        {children}
      </h2>
    )
  },
  h3: ({ children }) => {
    const id = slugify(getTextContent(children))
    return (
      <h3
        id={id}
        className="mt-3 mb-1 scroll-mt-4 text-[14.5px] leading-snug font-semibold first:mt-0"
      >
        {children}
      </h3>
    )
  },
  h4: ({ children }) => (
    <h4 className="mt-3 mb-1 text-[13px] font-semibold first:mt-0">
      {children}
    </h4>
  ),
  ul: ({ children }) => (
    <ul className="mb-3 list-disc space-y-1.5 pl-5 marker:text-muted-foreground">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-3 list-decimal space-y-1 pl-5">{children}</ol>
  ),
  li: Item,
  strong: ({ children }) => (
    <strong className="font-semibold text-foreground">{children}</strong>
  ),
  em: ({ children }) => (
    <em className="text-muted-foreground italic">{children}</em>
  ),
  code: ({ children, className }) => {
    const isBlock = className?.includes('language-')
    if (isBlock) {
      return <code className="block text-xs">{children}</code>
    }
    return (
      <code className="rounded-[5px] bg-well px-1 py-0.5 font-mono text-xs">
        {children}
      </code>
    )
  },
  pre: ({ children }) => (
    <pre className="my-3 overflow-x-auto rounded-chip bg-well p-3">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto rounded-chip bg-well px-3 py-1.5">
      <table className="w-full border-collapse text-xs">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="py-1.5 pr-3 text-left text-[12px] font-medium text-muted-foreground last:pr-0">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="py-1.5 pr-3 tabular-nums last:pr-0">{colorize(children)}</td>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-2.5 border-l-2 border-current pl-3 text-muted-foreground">
      {colorize(children)}
    </blockquote>
  ),
  hr: () => <hr className="my-4 border-(--pane-rule)" />,
  a: Anchor,
  // Nothing is loaded from the web without a press, as in the chat.
  img: ({ alt }) => <>{alt}</>,
}

export function ResearchMarkdown({
  text,
  sources,
  roomy = false,
}: ResearchMarkdownProps) {
  const around = useMemo<TextAround>(() => {
    const known = new Map<string, SourceInfo & { index: number }>()
    sources.forEach((source, i) => {
      if (!known.has(source.url))
        known.set(source.url, { ...source, index: i + 1 })
    })
    return { sources: known, roomy }
  }, [sources, roomy])

  return (
    <Around value={around}>
      <ReactMarkdown remarkPlugins={PLUGINS} components={ELEMENTS}>
        {normalizeCitations(text)}
      </ReactMarkdown>
    </Around>
  )
}
