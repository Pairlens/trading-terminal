// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Rest on a row of a list and it grows into a closer look at what it names.
 *
 * The card stands on the next column, so the list being read stays in sight,
 * and it keeps still while the pointer goes down that list: only what is on it
 * changes. The pointer goes through it. A card that had to be avoided on the
 * way to the next row would cost the seconds it is there to save.
 *
 * The keyboard gets the same card: it opens for the row that has the focus,
 * the arrows go up and down the list and Escape closes it.
 *
 * A row says what it opens with `data-peek`, and what takes the focus in it
 * with `data-peek-link` (the row itself can be both). `data-peek-block` is for
 * a row with a colour of its own: the card stands beside it instead of growing
 * out of it. `data-peek-word` is for a name in a text, which is no list: the
 * card stands under it, and the arrows scroll the page as they always do.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { Kbd } from '@pairlens/ui/components/ui/kbd'
import { cn } from '@pairlens/ui/lib/utils'
import { rowOf, standCard, unmark } from './stand-card'
import type { ReactNode, RefObject } from 'react'

import type { Stood } from './stand-card'
import { useWatchlistsStore } from '@/stores/watchlists-store'

/** Long enough that a pointer crossing the board opens nothing. */
const REST_MS = 240
/** Once somebody is reading cards, the next list answers sooner. */
const AGAIN_MS = 120
/** What it takes to get from one row to the next. */
const LEAVE_MS = 90

export type Look = { id: string; keyboard: boolean }

/** There is one card, whichever of the lists it belongs to. */
let closeOpenOne: (() => void) | null = null
let closedAt = -Infinity

const idAt = (target: EventTarget | null): string | null =>
  target instanceof Element
    ? (target.closest<HTMLElement>('[data-peek]')?.dataset.peek ?? null)
    : null

const linkIn = (row: HTMLElement): HTMLElement | null =>
  row.matches('[data-peek-link]')
    ? row
    : row.querySelector<HTMLElement>('[data-peek-link]')

/** Which row of `list`, what scrolls, is being looked at closer. */
export function useRowHover(
  list: RefObject<HTMLElement | null>,
  /** Each time a card opens or goes to another row. */
  onLook?: () => void,
): {
  look: Look | null
  /** A pointer or the focus has been on the list. */
  near: boolean
} {
  const [look, setLook] = useState<Look | null>(null)
  const [near, setNear] = useState(false)
  const latest = useRef(onLook)
  latest.current = onLook

  useEffect(() => {
    const element = list.current
    if (!element) return
    let shown: Look | null = null
    /** The row the pointer is on, open or not. */
    let over: string | null = null
    let resting = 0
    let leaving = 0

    const stop = () => {
      window.clearTimeout(resting)
      window.clearTimeout(leaving)
    }
    const hide = () => {
      stop()
      if (!shown) return
      shown = null
      closedAt = performance.now()
      if (closeOpenOne === hide) closeOpenOne = null
      setLook(null)
    }
    const show = (id: string, keyboard: boolean) => {
      stop()
      if (closeOpenOne !== hide) closeOpenOne?.()
      closeOpenOne = hide
      if (shown?.id === id && shown.keyboard === keyboard) return
      shown = { id, keyboard }
      setLook(shown)
      latest.current?.()
    }

    const onPointer = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.buttons !== 0) return
      // Only a hand takes the card from the keyboard, not a list that moved.
      if (event.type === 'pointerover' && shown?.keyboard) return
      // The lists of the last row are open, and may lie over the next card.
      if (useWatchlistsStore.getState().menu) return
      setNear(true)
      const id = idAt(event.target)
      if (id === over) return
      over = id
      stop()
      if (!id) {
        leaving = window.setTimeout(hide, LEAVE_MS)
      } else if (shown) {
        show(id, false)
      } else {
        const lately = closeOpenOne ?? performance.now() - closedAt < 400
        resting = window.setTimeout(
          () => show(id, false),
          lately ? AGAIN_MS : REST_MS,
        )
      }
    }
    const onLeave = () => {
      over = null
      stop()
      if (shown && !shown.keyboard) {
        leaving = window.setTimeout(hide, LEAVE_MS)
      }
    }
    const onFocus = (event: FocusEvent) => {
      const id = idAt(event.target)
      if (!id || !(event.target as Element).matches(':focus-visible')) return
      setNear(true)
      show(id, true)
    }
    const onBlur = (event: FocusEvent) => {
      if (element.contains(event.relatedTarget as Node | null)) return
      if (shown?.keyboard) hide()
    }
    /** Something else took over: a dialog, the search, the assistant. */
    const onFocusElsewhere = (event: FocusEvent) => {
      if (!element.contains(event.target as Node)) hide()
    }
    const onScroll = (event: Event) => {
      if (!(event.target as Node).contains(element)) return
      window.clearTimeout(resting)
      // Going down with the arrows scrolls too, and the card comes along.
      if (shown?.keyboard) {
        setLook({ ...shown })
        return
      }
      over = null
      hide()
    }
    const onArrow = (event: KeyboardEvent) => {
      const step =
        event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
      const id = step && idAt(event.target)
      if (!id || event.altKey || event.ctrlKey || event.metaKey) return
      const all = [
        ...element.querySelectorAll<HTMLElement>(
          '[data-peek]:not([data-peek-word])',
        ),
      ]
      let at = all.findIndex((row) => row.dataset.peek === id)
      if (at < 0) return
      let link: HTMLElement | null = null
      // What cannot be opened has nothing to put the focus on.
      while (!link && all[(at += step)]) link = linkIn(all[at])
      if (!link) return
      event.preventDefault()
      link.focus({ preventScroll: true })
      all[at].scrollIntoView({ block: 'nearest' })
    }
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !shown) return
      event.preventDefault()
      event.stopPropagation()
      hide()
    }

    element.addEventListener('pointermove', onPointer)
    // The list can also be scrolled under a pointer that does not move.
    element.addEventListener('pointerover', onPointer)
    element.addEventListener('pointerleave', onLeave)
    element.addEventListener('focusin', onFocus)
    element.addEventListener('focusout', onBlur)
    element.addEventListener('keydown', onArrow)
    document.addEventListener('focusin', onFocusElsewhere)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', hide)
    window.addEventListener('keydown', onEscape, true)
    return () => {
      hide()
      element.removeEventListener('pointermove', onPointer)
      element.removeEventListener('pointerover', onPointer)
      element.removeEventListener('pointerleave', onLeave)
      element.removeEventListener('focusin', onFocus)
      element.removeEventListener('focusout', onBlur)
      element.removeEventListener('keydown', onArrow)
      document.removeEventListener('focusin', onFocusElsewhere)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', hide)
      window.removeEventListener('keydown', onEscape, true)
    }
  }, [list])

  return { look, near }
}

const CARD_ID = 'row-peek'

/** The card itself. `list` is what scrolls, `look` the row it stands beside. */
export function HoverCard({
  children,
  className,
  list,
  look: { id, keyboard },
}: {
  children: ReactNode
  className?: string
  list: HTMLElement
  look: Look
}) {
  const card = useRef<HTMLDivElement>(null)
  const veil = useRef<HTMLElement>(null)
  const bridge = useRef<HTMLElement>(null)
  const above = useRef<HTMLElement>(null)
  const below = useRef<HTMLElement>(null)
  const stood = useRef<Stood | null>(null)

  const stand = () => {
    stood.current =
      standCard(
        {
          card: card.current!,
          veil: veil.current!,
          bridge: bridge.current!,
          above: above.current!,
          below: below.current!,
        },
        list,
        id,
        stood.current,
      ) ?? stood.current
  }
  const latest = useRef(stand)
  latest.current = stand
  // Every time it is drawn, because the row may have moved, and every time
  // what is on it takes more room or less, because that is how tall it is.
  useLayoutEffect(stand)
  // Both before it is painted, so it never answers for a card that is gone.
  useLayoutEffect(() => {
    const sizes = new ResizeObserver(() => latest.current())
    sizes.observe(card.current!)
    return () => {
      sizes.disconnect()
      if (stood.current) unmark(stood.current.row)
    }
  }, [])

  // Read out after the name of the row that has the focus.
  useEffect(() => {
    const row = keyboard && rowOf(list, id)
    const link = row && linkIn(row)
    if (!link) return
    link.setAttribute('aria-describedby', CARD_ID)
    return () => link.removeAttribute('aria-describedby')
  }, [id, keyboard, list])

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[35]">
      <i className="peek-veil absolute" ref={veil} />
      <div
        className={cn(
          'peek pds-float absolute px-3.5 pt-3.5 pb-[13px]',
          className,
        )}
        id={CARD_ID}
        ref={card}
        role="tooltip"
      >
        {children}
      </div>
      <i className="absolute bg-float" ref={bridge} />
      <i className="peek-corner absolute size-2.5" data-end="top" ref={above} />
      <i
        className="peek-corner absolute size-2.5"
        data-end="bottom"
        ref={below}
      />
    </div>,
    document.body,
  )
}

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select'))

/**
 * A key that does something with the row while its card is open. The pointer
 * goes through the card, so this is how it is pressed.
 */
export function CardKey({
  letter,
  onPress,
}: {
  letter: string
  onPress: () => void
}) {
  const [down, setDown] = useState(false)
  const press = useRef(onPress)
  press.current = onPress

  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      if (event.key.toUpperCase() !== letter || isTyping(event.target)) return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      event.stopPropagation()
      setDown(true)
      if (!event.repeat) press.current()
    }
    const onUp = () => setDown(false)
    window.addEventListener('keydown', onDown, true)
    window.addEventListener('keyup', onUp, true)
    return () => {
      window.removeEventListener('keydown', onDown, true)
      window.removeEventListener('keyup', onUp, true)
    }
  }, [letter])

  return (
    <Kbd
      className={cn(
        down && '[&>kbd]:translate-y-0.5 [&>kbd]:shadow-[0_0_0_var(--lip)]',
      )}
    >
      {letter}
    </Kbd>
  )
}
