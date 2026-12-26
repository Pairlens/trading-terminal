// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The sheet you pick a market or a venue in.
 *
 * It grows out of what was pressed when that is under it (`lib/open-from.ts`)
 * and comes up from below otherwise. Pull it down and it goes, by the same
 * rules as the sheet of Watchlist and Trade.
 *
 * Its exit is its own. The overlay stack unmounts a screen the moment its
 * entry is removed, so the entry is handed back only once the sheet is gone.
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

import { cn } from '@pairlens/ui'
import { holeFor, openFrom, openedFrom } from '../lib/open-from'
import { listenForPull } from '../stage/sheet-pull'
import type { CSSProperties, ReactNode, RefObject } from 'react'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

const GROW_MS = 380
const LEAVE_MS = 260
const WHOLE_SHEET = 'inset(0px 0px 0px 0px round 28px 28px 0px 0px)'

export type PickerMotion = {
  rootRef: RefObject<HTMLDivElement | null>
  /** True while it leaves: a row pressed then is not a choice. */
  isClosing: () => boolean
  /** `down` for a pick; without it, back into what it came out of. */
  close: (way?: 'down') => void
  /**
   * The next screen takes this one's place and grows out of `from`. A copy of
   * the sheet stays under it until it is covered, so nothing shows through.
   */
  handOver: (from: HTMLElement) => void
}

const COVERED_AFTER = 460

/**
 * `onClose` has to be the host's close for this very overlay: the sheet pays
 * it late, and by then something else may be on top.
 */
export function usePickerMotion(
  onClose: () => void,
  overlay: unknown,
): PickerMotion {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const closingRef = useRef(false)
  const pulledRef = useRef(0)
  // Closed, opened again and closed again inside a quarter of a second owes
  // the stack two closes.
  const owedRef = useRef<Array<{ timer: number; close: () => void }>>([])
  const handsOverRef = useRef(false)

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    return () => {
      if (!handsOverRef.current) return
      const copy = root.cloneNode(true) as HTMLElement
      copy.removeAttribute('data-pl-overlay')
      copy.setAttribute('aria-hidden', 'true')
      copy.inert = true
      copy.style.zIndex = '59'
      document.body.append(copy)
      for (const [i, list] of root.querySelectorAll('*').entries()) {
        if (list.scrollTop > 0) {
          copy.querySelectorAll('*')[i].scrollTop = list.scrollTop
        }
      }
      const from = copy.querySelector<HTMLElement>('[data-hands-over]')
      if (from) openFrom(from)
      window.setTimeout(() => copy.remove(), COVERED_AFTER)
    }
  }, [])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    root.dataset.plOverlay = 'open'
    if (prefersReducedMotion()) return
    const opener = openedFrom()
    const hole = opener
      ? holeFor(opener.element, root.getBoundingClientRect())
      : null
    if (!opener || !hole) {
      root.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], {
        duration: GROW_MS,
        easing: 'cubic-bezier(.2,.9,.25,1)',
      })
      return
    }
    openerRef.current = opener.element
    root.animate([{ clipPath: hole }, { clipPath: WHOLE_SHEET }], {
      duration: GROW_MS,
      easing: 'cubic-bezier(.3,1,.3,1)',
    })
    const wash = root.querySelector<HTMLElement>('[data-sheet-wash]')
    if (!wash) return
    wash.style.background = opener.fill
    wash.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 220,
      delay: 60,
      fill: 'backwards',
    })
  }, [])

  const close = useCallback(
    (way?: 'down') => {
      if (closingRef.current) return
      closingRef.current = true
      // The keyboard goes with the sheet, not after it.
      const focused = document.activeElement
      if (focused instanceof HTMLElement) focused.blur()

      const root = rootRef.current
      let lasts = 0
      if (root) {
        root.dataset.plOverlay = 'leaving'
        root.style.pointerEvents = 'none'
      }
      if (root && !prefersReducedMotion()) {
        lasts = LEAVE_MS
        const from = pulledRef.current
        const hole =
          way === undefined && from === 0 && openerRef.current
            ? holeFor(openerRef.current, root.getBoundingClientRect())
            : null
        root.animate(
          hole
            ? [{ clipPath: WHOLE_SHEET }, { clipPath: hole }]
            : [
                { transform: `translateY(${from}px)` },
                { transform: 'translateY(100%)' },
              ],
          {
            duration: LEAVE_MS,
            easing: hole
              ? 'cubic-bezier(.5,0,.3,1)'
              : 'cubic-bezier(.5,0,.8,.4)',
            fill: 'forwards',
          },
        )
      }
      const owed = { timer: 0, close: onClose }
      owed.timer = window.setTimeout(() => {
        owedRef.current = owedRef.current.filter((o) => o !== owed)
        owed.close()
      }, lasts)
      owedRef.current.push(owed)
    },
    [onClose],
  )

  // Unmounted on the way out: what is owed is paid now. The close knows its
  // own entry, so one that is already gone costs nothing.
  useEffect(
    () => () => {
      for (const owed of owedRef.current) {
        window.clearTimeout(owed.timer)
        owed.close()
      }
      owedRef.current = []
    },
    [],
  )

  // The same button again: it closes a sheet that is up, and brings back one
  // that was leaving.
  const overlayRef = useRef(overlay)
  useEffect(() => {
    if (overlay === overlayRef.current) return
    overlayRef.current = overlay
    if (!closingRef.current) {
      close()
      return
    }
    closingRef.current = false
    pulledRef.current = 0
    const root = rootRef.current
    if (!root) return
    for (const animation of root.getAnimations()) animation.cancel()
    root.dataset.plOverlay = 'open'
    root.style.pointerEvents = ''
    root.style.transform = ''
  }, [overlay, close])

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    return listenForPull(root, {
      onStart: () => {
        for (const animation of root.getAnimations()) animation.cancel()
      },
      onPull: (by) => {
        if (closingRef.current) return
        pulledRef.current = by
        root.style.transform = `translateY(${by}px)`
      },
      onEnd: (by, gone) => {
        if (closingRef.current) return
        if (gone) {
          close()
          return
        }
        pulledRef.current = 0
        root.style.transform = ''
        root.animate(
          [{ transform: `translateY(${by}px)` }, { transform: 'none' }],
          { duration: 300, easing: 'cubic-bezier(.2,1.2,.35,1)' },
        )
      },
    })
  }, [close])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])

  const handOver = useCallback((from: HTMLElement) => {
    from.dataset.handsOver = ''
    handsOverRef.current = true
    closingRef.current = true
  }, [])

  const isClosing = useCallback(() => closingRef.current, [])
  return { rootRef, isClosing, close, handOver }
}

export function PickerSheet({
  motion,
  label,
  className,
  style,
  children,
}: {
  motion: PickerMotion
  /** What a screen reader calls it. */
  label: string
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  return (
    <div
      aria-label={label}
      className={cn(
        'pl-overlay pl-picker fixed inset-x-0 flex flex-col overflow-hidden rounded-t-[28px] bg-card',
        className,
      )}
      ref={motion.rootRef}
      role="dialog"
      style={style}
    >
      <span aria-hidden className="pl-grip" />
      {children}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 opacity-0"
        data-sheet-wash
      />
    </div>
  )
}
