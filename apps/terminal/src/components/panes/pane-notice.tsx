// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a panel says when it cannot show itself: one drawing, one sentence, the
 * way out.
 *
 * Locked keys, no account, a pair the venue does not list, a panel a browser
 * cannot run: five components used to draw five grey icons over a centred
 * paragraph, and a board with three of them read as broken rather than as
 * waiting for something. They all draw this now, and it measures its own
 * panel (`pane-notice.css`), so the same notice fills a chart and folds down
 * to one row in an 80px strip.
 *
 * `hushed` is for a panel whose neighbour already carries the button. Four
 * unlock buttons on one board is noise, so those say the sentence and stop.
 */
import { Children } from 'react'
import { Globe, Lock } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import type { ComponentProps, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { MARK_GROUNDS } from '@/components/plugins/plugin-brand'

export function PaneNotice({
  art,
  title,
  body,
  keep,
  hushed = false,
  row = false,
  children,
  className,
}: {
  art?: ReactNode
  title: ReactNode
  body?: ReactNode
  /** One more quiet line, first to go when the panel is short. */
  keep?: ReactNode
  hushed?: boolean
  /** Its parent gives it one row, so it never asks for more. */
  row?: boolean
  /** The way out: `PaneNoticeButton`s, the main one first. */
  children?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn('pane-notice', className)}
      data-hushed={hushed ? '' : undefined}
      data-row={row ? '' : undefined}
    >
      <div className="pane-notice-in">
        {art && !hushed ? <div className="pane-notice-art">{art}</div> : null}
        <div className="pane-notice-say">
          <h3>{title}</h3>
          {body ? <p>{body}</p> : null}
          {hushed ? null : <div className="pane-notice-do">{children}</div>}
          {keep && !hushed ? <p className="pane-notice-keep">{keep}</p> : null}
        </div>
      </div>
    </div>
  )
}

/**
 * The class both a button and a router `Link` wear. The first one in the row is
 * the way out and is solid; any other is quiet.
 */
export function paneNoticeButton(quiet = false) {
  return {
    className: 'pane-notice-btn',
    'data-quiet': quiet ? '' : undefined,
  }
}

export function PaneNoticeButton({
  quiet = false,
  ...props
}: ComponentProps<'button'> & { quiet?: boolean }) {
  return <button type="button" {...props} {...paneNoticeButton(quiet)} />
}

// ── Drawings ──────────────────────────────────────────────────────────

/** A tile: a venue's own mark, or a glyph on a field. */
export type NoticeTile =
  { src: string } | { icon: LucideIcon; fill: string } | { node: ReactNode }

/** A mark that does not fill a square stands on the ground it was drawn for. */
export function NoticeMark({ src }: { src: string }) {
  const ground = MARK_GROUNDS[src]
  return (
    <span
      className="flex size-full items-center justify-center"
      style={ground ? { background: ground.fill } : undefined}
    >
      <img
        alt=""
        className={cn('size-full object-cover', ground?.bare && 'scale-[0.62]')}
        src={src}
      />
    </span>
  )
}

function Tile({ tile }: { tile: NoticeTile }) {
  if ('src' in tile) {
    return (
      <span>
        <NoticeMark src={tile.src} />
      </span>
    )
  }
  if ('node' in tile) return <span>{tile.node}</span>
  return (
    <span className={tile.fill}>
      <tile.icon strokeWidth={2} />
    </span>
  )
}

/** Who is asking, and what is missing. */
export function NoticeTiles({ a, b }: { a: NoticeTile; b: NoticeTile }) {
  return (
    <div aria-hidden className="pane-notice-tiles">
      <Tile tile={a} />
      <Tile tile={b} />
    </div>
  )
}

/**
 * What the panel would be full of, tipped into it: one tile each. As many as
 * fit are seen; the rest are past the top edge.
 */
export function NoticePile({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden className="pane-notice-pile">
      {Children.map(children, (child) => (
        <span>{child}</span>
      ))}
    </div>
  )
}

/** A week of trading days, one of them short, and where the clock stands. */
export function NoticeWeek() {
  return (
    <div aria-hidden className="pane-notice-week">
      <i />
      <i />
      <i data-now />
      <i data-short />
      <i />
    </div>
  )
}

/** The vault is shut. */
export function NoticeKeyhole() {
  return (
    <div aria-hidden className="pane-notice-keyhole">
      <svg viewBox="0 0 200 330">
        <path
          d="M100 0a100 100 0 0 1 52 185l29 131a12 12 0 0 1-12 14H31a12 12 0 0 1-12-14l29-131A100 100 0 0 1 100 0Z"
          fill="currentColor"
        />
      </svg>
    </div>
  )
}

/** The pair a venue does not list. */
export function NoticePair({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden className="pane-notice-pair">
      <span>{children}</span>
    </div>
  )
}

/** A browser window that will not fit in this tab. */
export function NoticeWindow({ address }: { address?: string }) {
  const Glyph = address ? Lock : Globe
  return (
    <div aria-hidden className="pane-notice-window">
      <header>
        <i />
        <i />
        <i />
        <span>
          <Glyph strokeWidth={2.25} />
          {address ?? 'https://'}
        </span>
      </header>
      <div>
        <u />
        <u />
        <u />
        <u />
        <u />
      </div>
    </div>
  )
}
