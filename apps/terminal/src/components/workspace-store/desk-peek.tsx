// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Rest on a desk and its card grows over its neighbours: every panel gets its
 * name, pointing at one says what it does, and the desk can be copied without
 * leaving the wall. Move away and it goes back into the card it came from.
 *
 * It belongs to the mouse. A keyboard and a finger go to the desk's own page,
 * which holds all of this and more, so the whole thing is hidden from a screen
 * reader rather than being a second copy of what the card already said.
 *
 * While it moves, nothing in React changes: the box is measured once and the
 * browser slides it.
 */
import { Check, Loader2, Plus } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'

import { DESK_CARD_SIZE, DeskDrawing } from './desk-drawing'
import { LiveDesk } from './live-desk'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'
import { deskHue } from '@/lib/workspace-store/desk-hue'
import { drawDesk } from '@/lib/workspace-store/desk-drawing'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import {
  screenSizeLabel,
  templateDescription,
  templateName,
  traderTypeLabel,
} from '@/lib/workspace-store/template-labels'
import { usePaneNames } from '@/hooks/use-pane-names'

/** How long to rest on a card before it grows. */
export const PEEK_REST_MS = 240
/** Room for its real panels, where the window has it. */
const PEEK_WIDTH = { least: 660, most: 1280, ofWall: 0.52 }
const MOVE_MS = 280

type DeskPeekProps = {
  template: WorkspaceTemplate
  /** The card it grows out of, in the same positioned box. */
  card: HTMLElement
  /** What scrolls: the peek stays inside the part you can see. */
  scroller: HTMLElement
  leaving: boolean
  owned: boolean
  adding: boolean
  onAdd: () => void
  onOpenCopy: () => void
  onOpen: () => void
  onLeave: () => void
  onGone: () => void
}

export function DeskPeek({
  template,
  card,
  scroller,
  leaving,
  owned,
  adding,
  onAdd,
  onOpenCopy,
  onOpen,
  onLeave,
  onGone,
}: DeskPeekProps) {
  const { t } = useTranslation()
  const names = usePaneNames()
  const box = useRef<HTMLDivElement>(null)
  const [grown, setGrown] = useState(false)
  /** The panels under the pointer. */
  const [pointed, setPointed] = useState<ReadonlyArray<string> | null>(null)
  /** Its real panels, once it stands still: they would stutter on the way. */
  const [live, setLive] = useState(false)
  const [covered, setCovered] = useState(false)

  // The same call the drawing makes, so the names land on its panels.
  const panes = useMemo(
    () => drawDesk(template.layout, DESK_CARD_SIZE),
    [template.layout],
  )

  useLayoutEffect(() => {
    const el = box.current
    const home = el?.offsetParent
    if (!el || !(home instanceof HTMLElement)) return
    const put = (x: number, y: number, w: number, h: number) =>
      Object.assign(el.style, {
        left: `${x}px`,
        top: `${y}px`,
        width: `${w}px`,
        height: `${h}px`,
      })
    const view = scroller.getBoundingClientRect()
    const origin = home.getBoundingClientRect()
    const { least, most, ofWall } = PEEK_WIDTH
    // Measured at its full size, not on the way there.
    const heightAt = (wide: number) => {
      el.style.width = `${wide}px`
      return el.offsetHeight
    }
    el.style.transition = 'none'
    el.style.height = 'auto'
    let width = Math.min(
      home.offsetWidth,
      most,
      Math.max(least, Math.round(home.offsetWidth * ofWall)),
    )
    let height = heightAt(width)
    // As wide as it may be while all of it can still be seen.
    const over = height - (view.height - 24)
    if (over > 0 && width > least) {
      const ratio = DESK_CARD_SIZE.width / DESK_CARD_SIZE.height
      width = Math.max(least, Math.floor(width - over * ratio))
      height = heightAt(width)
    }
    const low = view.top - origin.top + 12
    const high = view.bottom - origin.top - height - 12
    const x = Math.max(
      0,
      Math.min(
        home.offsetWidth - width,
        card.offsetLeft + card.offsetWidth / 2 - width / 2,
      ),
    )
    const y = Math.max(
      low,
      Math.min(high, card.offsetTop + card.offsetHeight / 2 - height / 2),
    )
    if (!prefersReducedMotion()) {
      put(card.offsetLeft, card.offsetTop, card.offsetWidth, card.offsetHeight)
      // Commit the card's box before asking for the big one.
      void el.offsetWidth
      el.style.transition = `left ${MOVE_MS}ms, top ${MOVE_MS}ms, width ${MOVE_MS}ms, height ${MOVE_MS}ms`
      el.style.transitionTimingFunction = 'cubic-bezier(.2,.9,.2,1)'
    }
    put(x, y, width, height)
    setGrown(true)
  }, [card, scroller])

  useEffect(() => {
    if (!grown || leaving) return
    const timer = setTimeout(
      () => setLive(true),
      prefersReducedMotion() ? 0 : MOVE_MS,
    )
    return () => clearTimeout(timer)
  }, [grown, leaving])

  useLayoutEffect(() => {
    const el = box.current
    if (!leaving || !el) return
    setGrown(false)
    if (prefersReducedMotion() || !card.isConnected) {
      onGone()
      return
    }
    Object.assign(el.style, {
      left: `${card.offsetLeft}px`,
      top: `${card.offsetTop}px`,
      width: `${card.offsetWidth}px`,
      height: `${card.offsetHeight}px`,
    })
    const timer = setTimeout(onGone, MOVE_MS)
    return () => clearTimeout(timer)
  }, [leaving, card, onGone])

  const stands = useCallback(() => setCovered(true), [])

  const hue = deskHue(template.facets.assetClasses)
  const count = panes.reduce((sum, pane) => sum + pane.types.length, 0)
  const facts: Array<[string, string]> = [
    [
      t('workspaceStore.peek.for'),
      template.facets.traderTypes
        .slice(0, 2)
        .map((type) => traderTypeLabel(t, type))
        .join(' · ') || t('workspaceStore.anyTrader'),
    ],
    [
      t('workspaceStore.peek.fits'),
      template.facets.screenSizes
        .map((size) => screenSizeLabel(t, size))
        .join(' · '),
    ],
    [
      t('workspaceStore.peek.panels'),
      t('workspaceStore.panelsInColumns', {
        panels: count,
        count: template.layout.columns.length,
      }),
    ],
  ]

  return (
    <div
      ref={box}
      aria-hidden
      onPointerLeave={onLeave}
      className="absolute z-[5] overflow-hidden rounded-[18px] bg-card shadow-[0_0_0_10px_var(--background)]"
    >
      <div className="relative m-3 mb-0 cursor-pointer" onClick={onOpen}>
        <DeskDrawing
          layout={template.layout}
          classes={template.facets.assetClasses}
          seed={template.id}
          className={cn(covered && !leaving && 'invisible')}
        />
        {panes.map((pane, i) => (
          <div
            key={i}
            onPointerEnter={() => setPointed(pane.types)}
            onPointerLeave={() => setPointed(null)}
            style={{
              left: `${(pane.x / DESK_CARD_SIZE.width) * 100}%`,
              top: `${(pane.y / DESK_CARD_SIZE.height) * 100}%`,
              width: `${(pane.width / DESK_CARD_SIZE.width) * 100}%`,
              height: `${(pane.height / DESK_CARD_SIZE.height) * 100}%`,
            }}
            className={cn(
              'absolute overflow-hidden rounded-xl opacity-0 transition-opacity duration-150',
              grown && 'opacity-100 delay-100',
              covered && 'invisible',
            )}
          >
            <span
              className="absolute inset-x-0 top-0 flex h-[33px] items-center gap-2.5 overflow-hidden px-2.5 font-display text-[13px] font-semibold tracking-[-0.03em] whitespace-nowrap"
              style={
                pane.loud
                  ? { background: hue.fill, color: hue.ink }
                  : { background: 'var(--raised)' }
              }
            >
              {pane.types.map((type, k) => (
                <span
                  key={`${type}-${k}`}
                  className={cn('truncate', k > 0 && 'opacity-65')}
                >
                  {names(type).name}
                </span>
              ))}
            </span>
            <span
              className={cn(
                'absolute inset-0 rounded-xl opacity-0 transition-opacity duration-100',
                pointed === pane.types && 'opacity-10',
              )}
              style={{
                background: pane.loud ? hue.ink : 'var(--foreground)',
              }}
            />
          </div>
        ))}
        {live && !leaving ? (
          <LiveDesk
            template={template}
            onPoint={setPointed}
            onStands={stands}
          />
        ) : null}
      </div>
      <div className="px-[18px] pt-[15px] pb-[18px]">
        <h3 className="truncate font-display text-[27px] leading-[1.05] font-semibold tracking-[-0.045em]">
          {templateName(t, template)}
        </h3>
        <p className="mt-[7px] line-clamp-2 h-[42px] text-[15px] leading-[1.4] text-muted-foreground">
          {pointed
            ? pointed.slice(0, 2).map((type) => (
                <span key={type} className="mr-1.5">
                  <b className="font-semibold text-foreground">
                    {names(type).name}.
                  </b>{' '}
                  {names(type).description}
                </span>
              ))
            : templateDescription(t, template)}
        </p>
        <div
          className={cn(
            'mt-3.5 flex items-end gap-4 opacity-0 transition-opacity duration-150',
            grown && 'opacity-100 delay-100',
          )}
        >
          <dl className="flex min-w-0 flex-1 gap-[22px]">
            {facts.map(([label, value]) =>
              value ? (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-[3px] text-[13.5px] leading-[1.25] font-semibold">
                    {value}
                  </dd>
                </div>
              ) : null,
            )}
          </dl>
          <Button
            tabIndex={-1}
            size="lg"
            variant={owned ? 'solid' : 'default'}
            disabled={adding}
            onClick={owned ? onOpenCopy : onAdd}
          >
            {adding ? (
              <Loader2 className="size-4 animate-spin" />
            ) : owned ? (
              <Check className="size-4" strokeWidth={2.5} />
            ) : (
              <Plus className="size-4" strokeWidth={2.25} />
            )}
            {owned
              ? t('workspaceStore.openCopy')
              : t('workspaceStore.addToMine')}
          </Button>
        </div>
      </div>
    </div>
  )
}
