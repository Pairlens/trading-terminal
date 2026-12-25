// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The frame every screen behind the tabs wears: the way back, a title, room
 * for one or two actions, and a scrolling body.
 *
 * It stops above the tab bar rather than covering it: the phone never strands
 * anyone in a screen with no way out but a back gesture. It covers everything
 * else, the pair and venue at the top included, because what is in focus says
 * nothing about a list of all pairs.
 *
 * z-60: above the stage's sheets, the timeframe row and the tab bar.
 */
import { memo, useCallback, useLayoutEffect, useRef } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { WHOLE_SCREEN, holeFor, openedFrom } from '../lib/open-from'
import { IconButton } from './phone-kit'
import { PRESS } from './press'
import type { ReactNode, RefObject } from 'react'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/**
 * How long the exit runs before the host is told to unmount. Must match the
 * `[data-pl-overlay='exit']` transition in mobile.css.
 */
const EXIT_MS = 150
/** Out of the block that was pressed, and back into it. */
const GROW_MS = 420
const SHRINK_MS = 280

/**
 * Enter/exit motion for every full-screen screen in the shell.
 *
 * Two decisions worth keeping:
 *
 *   - **The phase is a DOM attribute, not React state.** An overlay body can
 *     be a two-hundred-row order book, and re-rendering it twice just to fade
 *     the frame is the kind of cost this shell budgets against. Nothing in
 *     JSX declares the attribute either, or a keystroke inside the screen
 *     would snap it back to `enter` and play the entrance again.
 *   - **Exit is owned here, not by the host.** `MobileSurface` renders the
 *     overlay conditionally and unmounting cannot animate, so the dismiss
 *     control runs the exit first and calls `onBack` when it is over. That
 *     covers every dismissal that goes through this frame's own chevron or
 *     close button. Whatever bypasses it (hardware back, a tab, a row that
 *     navigates) is faded by the host, which sets the same attribute.
 *   - **A screen opened from a block grows out of it** (`lib/open-from.ts`),
 *     with the block's own colour washing off as it gets there, and goes back
 *     into it if the block is still on screen.
 *
 * `armEnter` runs again after an `onBack` that did NOT unmount us, so the
 * frame fades back in instead of staying stuck at `exit`.
 */
export function useOverlayMotion(
  rootRef: RefObject<HTMLDivElement | null>,
  onBack: () => void,
): () => void {
  const framesRef = useRef<Array<number>>([])
  const timerRef = useRef<number | null>(null)
  const closingRef = useRef(false)
  const openerRef = useRef<ReturnType<typeof openedFrom>>(null)

  const armEnter = useCallback(() => {
    const node = rootRef.current
    if (!node || !node.isConnected) return
    for (const handle of framesRef.current) cancelAnimationFrame(handle)
    framesRef.current = []
    node.dataset.plOverlay = 'enter'
    // Two frames, not one: a style write and its flip inside the same frame
    // land in one style recalculation and the transition never starts.
    framesRef.current.push(
      requestAnimationFrame(() => {
        framesRef.current.push(
          requestAnimationFrame(() => {
            const current = rootRef.current
            if (current?.isConnected) current.dataset.plOverlay = 'open'
          }),
        )
      }),
    )
  }, [rootRef])

  // Layout, not passive: the entry styles have to be on the node before the
  // first paint, or the screen shows at its resting position for one frame
  // and then jumps back to animate in.
  useLayoutEffect(() => {
    const node = rootRef.current
    const opener = prefersReducedMotion() ? null : openedFrom()
    const hole =
      node && opener
        ? holeFor(opener.element, node.getBoundingClientRect())
        : null
    if (node && opener && hole) {
      openerRef.current = opener
      node.dataset.plOverlay = 'open'
      node.animate([{ clipPath: hole }, { clipPath: WHOLE_SCREEN }], {
        duration: GROW_MS,
        easing: 'cubic-bezier(.3,.95,.25,1)',
      })
      const wash = node.querySelector<HTMLElement>('[data-overlay-wash]')
      if (wash) wash.style.background = opener.fill
      wash?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 260,
        delay: 90,
        fill: 'backwards',
      })
    } else {
      armEnter()
    }
    return () => {
      for (const handle of framesRef.current) cancelAnimationFrame(handle)
      framesRef.current = []
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [armEnter, rootRef])

  return useCallback(() => {
    const node = rootRef.current
    if (!node) {
      onBack()
      return
    }
    // A second tap while the exit runs must not queue a second `onBack`: on
    // a stack two pops would take the screen behind with it.
    if (closingRef.current) return
    closingRef.current = true
    const opener = openerRef.current
    const hole = opener
      ? holeFor(opener.element, node.getBoundingClientRect())
      : null
    if (opener && hole) {
      const options = { duration: SHRINK_MS, fill: 'forwards' } as const
      node.animate([{ clipPath: WHOLE_SCREEN }, { clipPath: hole }], {
        ...options,
        easing: 'cubic-bezier(.5,0,.3,1)',
      })
      node
        .querySelector('[data-overlay-wash]')
        ?.animate([{ opacity: 0 }, { opacity: 1 }], options)
    } else {
      node.dataset.plOverlay = 'exit'
    }
    timerRef.current = window.setTimeout(
      () => {
        timerRef.current = null
        closingRef.current = false
        onBack()
        armEnter()
      },
      hole ? SHRINK_MS : EXIT_MS,
    )
  }, [armEnter, onBack, rootRef])
}

export type FullScreenOverlayProps = {
  title: string
  /** For a screen whose own content already says it, big: only read out. */
  quietTitle?: boolean
  onBack: () => void
  /** Something is open inside the screen, and the way back closes that first. */
  onBackInside?: () => void
  /** Rendered right of the title: one line of words, or one or two buttons. */
  actions?: ReactNode
  /**
   * Stands where the arrow and the title would, for a screen that is about
   * somebody and not a step deeper. The way out is then an X on the right.
   */
  lead?: ReactNode
  /** Another screen lies over this one: nothing here can be reached. */
  inert?: boolean
  children: ReactNode
  className?: string
}

export const FullScreenOverlay = memo(function FullScreenOverlay({
  title,
  quietTitle = false,
  onBack,
  onBackInside,
  actions,
  lead,
  inert,
  children,
  className,
}: FullScreenOverlayProps) {
  const { t } = useTranslation()
  const rootRef = useRef<HTMLDivElement | null>(null)
  const requestDismiss = useOverlayMotion(rootRef, onBack)

  return (
    <div
      aria-label={title}
      className={cn(
        'pl-overlay fixed inset-x-0 top-0 z-[60] flex flex-col bg-background',
        className,
      )}
      inert={inert}
      ref={rootRef}
      role="dialog"
      style={{
        bottom: 'var(--pl-tabbar-total)',
        paddingTop: 'max(var(--pl-safe-top), 8px)',
      }}
    >
      <header
        className={cn(
          'flex h-14 shrink-0 items-center gap-1 pr-4 pl-1.5',
          lead && 'h-[68px] gap-2 pr-3 pl-3',
        )}
      >
        {lead ? (
          <div className="min-w-0 flex-1">{lead}</div>
        ) : (
          <>
            <button
              aria-label={t('common.back')}
              className="pl-press-soft flex size-11 shrink-0 items-center justify-center rounded-xl text-foreground"
              onClick={onBackInside ?? requestDismiss}
              type="button"
              {...PRESS}
            >
              <ChevronLeft className="size-6" />
            </button>
            <h2
              className={cn(
                'min-w-0 flex-1 truncate font-display text-[min(25px,calc(25px-(402px-100vw)*0.11))] leading-tight font-semibold tracking-[-0.045em]',
                quietTitle && 'sr-only',
              )}
            >
              {title}
            </h2>
          </>
        )}
        {actions ? (
          <div className="ml-auto flex shrink-0 items-center gap-1.5 text-sm text-quiet">
            {actions}
          </div>
        ) : null}
        {lead ? (
          <IconButton
            className="bg-card"
            icon={X}
            label={t('common.close')}
            onClick={requestDismiss}
          />
        ) : null}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6">
        {children}
      </div>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0"
        data-overlay-wash
      />
    </div>
  )
})
