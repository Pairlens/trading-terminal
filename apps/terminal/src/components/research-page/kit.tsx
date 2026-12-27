// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The small pieces every research screen is made of. */
import { Popover } from '@base-ui/react/popover'
import { ExternalLink } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'
import type { CSSProperties, ComponentProps, ReactNode, RefObject } from 'react'

import type { Cited } from '@/lib/research/report'
import type { ResearchSource } from '@/lib/research/web'
import { dateText } from '@/lib/format-time'
import {
  isOpenableExternalUrl,
  isStandalone,
  openExternalUrl,
} from '@/lib/platform'
import { TERMINAL } from '@/lib/research/build-report'
import { usePaperNumbers } from '@/components/research-page/paper-store'

/** What time it is, for whoever counts down. Stands still when hidden. */
export function useNow(every: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) setNow(Date.now())
    }, every)
    return () => clearInterval(timer)
  }, [every])
  return now
}

/** The room a drawing has. Its labels are text, so it is never scaled. */
export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => setWidth(element.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return width
}

export const vars = (values: Record<`--${string}`, string | number>) =>
  values as CSSProperties

/** What it is about in ten pieces, filled as far as it got. */
export function Pieces({
  done,
  count = 10,
  className,
}: {
  done: number
  count?: number
  className?: string
}) {
  return (
    <span className={cn('rs-pieces', className)} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <i
          key={i}
          style={vars({
            '--done': Math.max(0, Math.min(1, done * count - i)),
          })}
        />
      ))}
    </span>
  )
}

export function Column({
  title,
  aside,
  children,
  className,
}: {
  title?: ReactNode
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('rs-col', className)}>
      {title ? (
        <h2>
          {title}
          {aside ? <small>{aside}</small> : null}
        </h2>
      ) : null}
      {children}
    </section>
  )
}

// ── Where a claim comes from ─────────────────────────────────────────

export const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** A page somewhere else. The desktop app has no tab of its own to open it in. */
export function PageLink({
  to,
  ...props
}: Omit<ComponentProps<'a'>, 'href' | 'target' | 'rel' | 'onClick'> & {
  to: string
}) {
  return (
    <a
      {...props}
      href={isOpenableExternalUrl(to) ? to : undefined}
      target="_blank"
      rel="noopener noreferrer"
      onClick={
        isStandalone
          ? (event) => {
              event.preventDefault()
              openExternalUrl(to).catch((error: unknown) =>
                console.warn('[research] a page could not be opened:', error),
              )
            }
          : undefined
      }
    />
  )
}

export function Letter({ of }: { of: string }) {
  return (
    <span className="rs-letter" aria-hidden>
      {hostOf(of).charAt(0)}
    </span>
  )
}

function SourceChip({
  cited: { from, quote },
  source,
}: {
  cited: Cited
  source?: ResearchSource
}) {
  const { t, i18n } = useTranslation()
  if (from === TERMINAL)
    return (
      <span className="rs-cite">
        <Letter of="pairlens" />
        <span>{t('researchPage.report.terminal')}</span>
      </span>
    )
  const host = hostOf(from)
  if (!quote)
    return (
      <PageLink className="rs-cite" to={from} title={source?.title}>
        <Letter of={from} />
        <span>{host}</span>
      </PageLink>
    )
  const at = source?.publishDate ? Date.parse(source.publishDate) : NaN
  return (
    <Popover.Root>
      <Popover.Trigger className="rs-cite" type="button">
        <Letter of={from} />
        <span>{host}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="isolate z-50 outline-hidden"
        >
          <Popover.Popup className="rs-hang rs-quote">
            <small>
              <Letter of={from} />
              <span>{source?.title || host}</span>
            </small>
            <blockquote>{quote}</blockquote>
            <footer>
              <span>
                {t('researchPage.report.quote')}
                {Number.isNaN(at) ? '' : `, ${dateText(at, i18n.language)}`}
              </span>
              <PageLink className="rs-button" data-size="sm" to={from}>
                {t('researchPage.report.open')}
                <ExternalLink size={14} strokeWidth={2} aria-hidden />
              </PageLink>
            </footer>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

export function Cites({
  cited,
  sources,
}: {
  cited: ReadonlyArray<Cited>
  sources: ReadonlyArray<ResearchSource>
}) {
  const numberOf = usePaperNumbers()
  if (cited.length === 0) return null
  if (numberOf) {
    const numbers = new Set(cited.flatMap(({ from }) => numberOf(from) ?? []))
    return (
      <p className="rs-paper-cites">
        {[...numbers].map((n) => (
          <a key={n} href={`#rs-page${n}`}>
            {n}
          </a>
        ))}
      </p>
    )
  }
  return (
    <div className="rs-cites">
      {cited.map((one) => (
        <SourceChip
          key={`${one.from}${one.quote ?? ''}`}
          cited={one}
          source={sources.find(({ url }) => url === one.from)}
        />
      ))}
    </div>
  )
}
