// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the pages need from the terminal whatever board is open: which colours
 * to wear, somebody to say that a file has arrived, and the corner.
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import { PageIcon } from './site-logo'
import { ROW_BUTTON } from './address-row'
import type { PointerEvent } from 'react'
import type { Corner } from '@/stores/web-memory-store'
import type { WebPage } from '@/lib/web-panel/pages'
import { isStandalone } from '@/lib/platform'
import { isGetStartedDismissed, isNewProfile } from '@/lib/first-run'
import { pageName } from '@/lib/web-panel/address'
import { pagesLook, useWebPages, webPages } from '@/lib/web-panel/pages'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import { resolveCssColor } from '@/hooks/use-chart-theme'
import { toast } from '@/lib/messages'
import { usePaintedMode } from '@/hooks/use-painted-mode'
import { useWebMemory } from '@/stores/web-memory-store'

export function WebPanelHost() {
  return isStandalone ? <Host /> : null
}

function Host() {
  const { t } = useTranslation()
  const mode = usePaintedMode()
  const darkPages = useWebMemory((state) => state.darkPages)
  const zooms = useWebMemory((state) => state.zooms)

  useEffect(() => void webPages.sweep(), [])

  useEffect(() => {
    pagesLook.zoomOf = (host) => zooms[host] ?? 1
  }, [zooms])

  useEffect(() => {
    const dark = mode === 'dark' && darkPages
    const ground = /^#(..)(..)(..)$/.exec(resolveCssColor('--card') ?? '')
    if (ground) {
      pagesLook.ground = [1, 2, 3].map((i) => parseInt(ground[i], 16)) as [
        number,
        number,
        number,
      ]
    }
    if (pagesLook.dark === dark) return
    pagesLook.dark = dark
    webPages.darkChanged()
  }, [mode, darkPages])

  const files = useWebPages((state) => state.files)
  useEffect(() => {
    if (files.length === 0) return
    useWebPages.setState({ files: [] })
    for (const { name, ok } of files) {
      if (ok) toast.success(t('webPane.fileSaved', { name }))
      else toast.error(t('webPane.fileNotSaved', { name }))
    }
  }, [files, t])

  const corner = useWebPages((state) => state.corner)
  const page = useWebPages((state) =>
    corner ? state.pages[corner.id] : undefined,
  )
  return page ? <CornerVideo page={page} /> : null
}

// ── The corner ────────────────────────────────────────────────────────

const WIDTH = 372
/** Off the edges of the window, and past the rail and the top bars. */
const EDGE = { left: 74, right: 22, top: 112, bottom: 22 }

/** "Get started" stands bottom left until it is closed, over anything there. */
const getStartedThere = () => isNewProfile() && !isGetStartedDismissed()
const GET_STARTED_ENDS = 458

const freeCorner = (corner: Corner): Corner =>
  corner.x === 'left' && corner.y === 'bottom' && getStartedThere()
    ? { x: 'right', y: 'bottom' }
    : corner

/** What the window has room for, next to whatever is there already. */
function widthAt({ y }: Corner): string {
  const from =
    y === 'bottom' && getStartedThere() ? GET_STARTED_ENDS : EDGE.left
  return `min(${WIDTH}px, max(200px, calc(100vw - ${from + EDGE.right}px)))`
}

/** The video goes on while you are somewhere else in the terminal. */
function CornerVideo({ page }: { page: WebPage }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const card = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [side, setSide] = useState(() =>
    freeCorner(useWebMemory.getState().corner),
  )
  const hold = useRef<{ x: number; y: number } | null>(null)
  const shape = page.reading?.video?.shape ?? 16 / 9

  useEffect(() => {
    webPages.setCornerStage(stage.current)
    return () => webPages.setCornerStage(null)
  }, [])

  const back = () => {
    const home = webPages.homeOf(page.id)
    useWebPages.setState({ wanted: page.id })
    void webPages.leaveCorner()
    if (home && home !== window.location.pathname) void navigate({ to: home })
  }

  // The page over it is told where to be sixty times a second, so the card
  // may move the way anything else does.
  const onDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button'))
      return
    // Or the words it passes on its way are selected.
    event.preventDefault()
    hold.current = { x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onMove = (event: PointerEvent<HTMLElement>) => {
    if (!hold.current || !card.current) return
    const x = event.clientX - hold.current.x
    const y = event.clientY - hold.current.y
    card.current.style.transform = `translate(${x}px,${y}px)`
    webPages.wake()
  }
  const onUp = () => {
    const element = card.current
    if (!hold.current || !element) return
    hold.current = null
    const from = element.getBoundingClientRect()
    element.style.transform = ''
    const next = freeCorner({
      x: from.left + from.width / 2 < window.innerWidth / 2 ? 'left' : 'right',
      y: from.top + from.height / 2 < window.innerHeight / 2 ? 'top' : 'bottom',
    })
    useWebMemory.getState().setCorner(next)
    setSide(next)
    if (prefersReducedMotion()) return
    const to = {
      left:
        next.x === 'left'
          ? EDGE.left
          : window.innerWidth - EDGE.right - from.width,
      top:
        next.y === 'top'
          ? EDGE.top
          : window.innerHeight - EDGE.bottom - from.height,
    }
    element.animate(
      [
        {
          transform: `translate(${from.left - to.left}px,${from.top - to.top}px)`,
        },
        { transform: 'none' },
      ],
      { duration: 340, easing: 'cubic-bezier(.24,1.16,.36,1)' },
    )
    webPages.wake()
  }

  return (
    <aside
      ref={card}
      data-web-corner=""
      aria-label={t('webPane.corner')}
      style={{
        width: widthAt(side),
        [side.x]: EDGE[side.x],
        [side.y]: EDGE[side.y],
      }}
      className="fixed z-30 rounded-board bg-popover p-1 ring-5 ring-background"
    >
      <div
        ref={stage}
        data-web-stage=""
        style={{ aspectRatio: Math.max(1.2, shape) }}
        className="relative overflow-hidden rounded-[10px] bg-well"
      >
        {page.still && (
          <img src={page.still} alt="" className="size-full object-cover" />
        )}
      </div>
      <div
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="flex h-[38px] cursor-grab touch-none items-center gap-2 pl-2 text-[13px] font-medium select-none active:cursor-grabbing"
      >
        <PageIcon url={page.url} icon={page.icon} className="size-[18px]" />
        <span className="min-w-0 flex-1 truncate">
          {pageName(page.title, page.url)}
        </span>
        <button
          type="button"
          onClick={back}
          className="h-7 shrink-0 cursor-pointer rounded-pick bg-raised px-[11px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0.5"
        >
          {t('webPane.backToBoard')}
        </button>
        <button
          type="button"
          onClick={() => webPages.closeCorner()}
          aria-label={t('webPane.stopVideo')}
          title={t('webPane.stopVideo')}
          className={cn(ROW_BUTTON, 'hover:bg-raised')}
        >
          <X className="size-4" />
        </button>
      </div>
    </aside>
  )
}
