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
import { memo, useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { ChevronLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { WHOLE_SCREEN, holeFor, openedFrom } from '../lib/open-from'
import { PRESS } from './press'
import type { ReactNode, RefObject } from 'react'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/**
 * Keep focus events that belong to this overlay away from the sheet below.
 *
 * vaul 1.1.2 never forwards `modal={false}` to its internal Radix dialog, so
 * an open panel sheet keeps a live Radix focus trap: document-level
 * focusin/focusout listeners that drag focus back into the sheet the moment
 * anything outside it takes it. Every full-screen overlay renders ABOVE such
 * a sheet, so without this an overlay's text field (the All-pairs filter, a
 * rename input) takes a caret for one tick and loses it — on iOS that reads
 * as "the keyboard never opens". Radix listens on the bubble phase; catching
 * the events in the CAPTURE phase and stopping ones that involve this overlay
 * starves the trap without changing where focus actually goes. Dialogs
 * portaled to <body> from inside the overlay are covered too: their focus
 * transitions carry the overlay as relatedTarget.
 */
export function useSheetFocusShield(rootRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const involvesOverlay = (event: FocusEvent) => {
      const root = rootRef.current
      if (!root) return false
      return (
        root.contains(event.target as Node | null) ||
        root.contains(event.relatedTarget as Node | null)
      )
    }
    const shield = (event: FocusEvent) => {
      if (involvesOverlay(event)) event.stopPropagation()
    }
    document.addEventListener('focusin', shield, true)
    document.addEventListener('focusout', shield, true)
    return () => {
      document.removeEventListener('focusin', shield, true)
      document.removeEventListener('focusout', shield, true)
    }
  }, [rootRef])
}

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
 *     JSX declares the attribute either, which is what makes it survive a
 *     re-render from the screen's own state: Settings swapping list → section
 *     keeps the SAME element (same component, same position), so a
 *     JSX-declared attribute would snap back to `enter` and replay the
 *     animation on every keystroke inside a section.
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
 * `armEnter` runs again after a deferred `onBack` that did NOT unmount us
 * (Settings section → list), so the frame fades back in instead of staying
 * stuck at `exit`.
 */
export function useOverlayMotion(
  rootRef: RefObject<HTMLDivElement | null>,
  onBack: () => void,
  exitOnDismiss: boolean,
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
    // An in-screen back step (Settings section → list) swaps CHILDREN inside
    // this same fiber — running the exit there fades the whole frame off the
    // live terminal and replays the entry for a screen that never left. The
    // phase attribute must not be touched at all: staying at 'open' is what
    // makes the swap instant, matching the already-instant forward direction.
    if (!exitOnDismiss) {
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
  }, [armEnter, exitOnDismiss, onBack, rootRef])
}

export type FullScreenOverlayProps = {
  title: string
  /** For a screen whose own content already says it, big: only read out. */
  quietTitle?: boolean
  onBack: () => void
  /** Rendered right of the title: one line of words, or one or two buttons. */
  actions?: ReactNode
  /**
   * false ⇒ the dismiss control's `onBack` only swaps this frame's own
   * children (Settings section → list), so it must run instantly with no exit
   * phase. Default true: `onBack` unmounts the overlay and gets the exit.
   */
  exitOnDismiss?: boolean
  children: ReactNode
  className?: string
}

export const FullScreenOverlay = memo(function FullScreenOverlay({
  title,
  quietTitle = false,
  onBack,
  actions,
  exitOnDismiss = true,
  children,
  className,
}: FullScreenOverlayProps) {
  const { t } = useTranslation()
  const rootRef = useRef<HTMLDivElement | null>(null)
  useSheetFocusShield(rootRef)
  const requestDismiss = useOverlayMotion(rootRef, onBack, exitOnDismiss)

  return (
    <div
      aria-label={title}
      className={cn(
        'pl-overlay fixed inset-x-0 top-0 z-[60] flex flex-col bg-background',
        className,
      )}
      ref={rootRef}
      role="dialog"
      style={{
        bottom: 'var(--pl-tabbar-total)',
        paddingTop: 'max(var(--pl-safe-top), 8px)',
      }}
    >
      <header className="flex h-14 shrink-0 items-center gap-1 pr-4 pl-1.5">
        <button
          aria-label={t('common.back')}
          className="pl-press-soft flex size-11 shrink-0 items-center justify-center rounded-xl text-foreground"
          onClick={requestDismiss}
          type="button"
          {...PRESS}
        >
          <ChevronLeft className="size-6" />
        </button>
        <h2
          className={cn(
            'min-w-0 flex-1 truncate font-display text-[25px] leading-tight font-semibold tracking-[-0.045em]',
            quietTitle && 'sr-only',
          )}
        >
          {title}
        </h2>
        {actions ? (
          <div className="ml-auto flex shrink-0 items-center gap-1.5 text-sm text-quiet">
            {actions}
          </div>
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
