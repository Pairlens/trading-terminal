// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Hold a coin and its row becomes the head of a sheet.
 *
 * From there the list above is a wheel: it stops with one row in that head,
 * and the sheet reads whichever coin stands in it. The row never leaves the
 * list, so rolling on to the next coin is the scroll the phone already has.
 *
 * Like the stage, this moves things and React does not. React says which coin
 * is open and draws the sheet; where the list stands, which row is lit and how
 * both get there is plain DOM, before the first paint.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import { SWING_ROW_HEIGHT } from '../../primitives/swing-row'
import { listenForPull } from '../../stage/sheet-pull'
import type { RefObject } from 'react'
import { haptic } from '@/lib/haptics'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/** Long enough not to be a tap, short enough not to be a wait. */
const HOLD_MS = 320
/** A finger that moves this far is scrolling. */
const SLOP = 8
/** A finger that moves this far across the sheet wants the next coin. */
const SWIPE = 44
const OPEN_MS = 320
const LEAVE_MS = 240
const BACK_MS = 300
const EASE = 'cubic-bezier(.2,.95,.25,1)'

const rowsOf = (list: HTMLElement) =>
  Array.from(list.querySelectorAll<HTMLElement>('[data-coin]'))

/**
 * The router puts every list back where it stood when the address last moved,
 * and opening the sheet moves it: that is what the phone's back closes. The
 * wheel decides for itself where the list stands, so what the router
 * remembers of it goes out of date each time the wheel moves it.
 */
let moves = 0
function forget(list: HTMLElement): void {
  list.dataset.scrollRestorationId = `coins-${++moves}`
}

const rowAt = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>('[data-coin]') : null

export type CoinWheel = {
  /** The coin on the sheet. It stays until the sheet is out of sight. */
  coin: string | null
  list: RefObject<HTMLDivElement | null>
  sheet: RefObject<HTMLElement | null>
}

export function useCoinWheel({
  opened,
  onOpen,
  onClose,
}: {
  /** The coin the sheet was opened on, null while it is shut. */
  opened: string | null
  onOpen: (coin: string) => void
  onClose: () => void
}): CoinWheel {
  const list = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLElement>(null)
  const [coin, setCoin] = useState<string | null>(null)
  const [was, setWas] = useState(opened)
  if (opened !== was) {
    setWas(opened)
    if (opened !== null) setCoin(opened)
  }

  const latest = useRef({ opened, onOpen, onClose })
  latest.current = { opened, onOpen, onClose }
  /** Where the list was before, and where the row that was held stood. */
  const before = useRef<{ scroll: number; top: number } | null>(null)
  /** Which row stands in the head. */
  const at = useRef(-1)

  const light = useCallback((rows: Array<HTMLElement>) => {
    rows.forEach((row, index) =>
      row.toggleAttribute('data-docked', index === at.current),
    )
  }, [])

  const roll = useCallback((to: number) => {
    const element = list.current
    if (!element) return
    const last = rowsOf(element).length - 1
    element.scrollTo({
      top: Math.max(0, Math.min(last, to)) * SWING_ROW_HEIGHT,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    })
  }, [])

  // ── In and out ─────────────────────────────────────────────────────
  useLayoutEffect(() => {
    const element = list.current
    const frame = element?.parentElement
    if (!element || !frame) return
    const still = prefersReducedMotion()

    if (opened !== null) {
      const rows = rowsOf(element)
      const row = rows.find((one) => one.dataset.coin === opened)
      if (!row || !sheet.current) {
        // It left the list while the finger was on it.
        latest.current.onClose()
        return
      }
      const from = before.current
      at.current = rows.indexOf(row)
      sheet.current.style.transform = ''
      frame.style.setProperty('--coin-sheet', `${sheet.current.offsetHeight}px`)
      frame.setAttribute('data-coin-open', '')
      element.scrollTop = at.current * SWING_ROW_HEIGHT
      forget(element)
      light(rows)
      if (from && !still) {
        slide(element, from.top - row.getBoundingClientRect().top, OPEN_MS)
        sheet.current.animate(
          [{ transform: 'translateY(100%)' }, { transform: 'none' }],
          { duration: OPEN_MS, easing: EASE },
        )
      }
      sheet.current.focus({ preventScroll: true })
      return
    }

    if (!frame.hasAttribute('data-coin-open')) return
    const row = rowsOf(element).at(at.current)
    const stood = row?.getBoundingClientRect().top ?? 0
    const pulled = sheet.current?.style.transform || 'none'
    const focused = sheet.current?.contains(document.activeElement)
    element.style.transform = ''
    frame.removeAttribute('data-coin-open')
    row?.removeAttribute('data-docked')

    // Back to where the list was, unless the coin you read last is not there.
    const room = element.clientHeight
    const top = at.current * SWING_ROW_HEIGHT
    const kept = before.current?.scroll ?? 0
    element.scrollTop =
      top >= kept && top + SWING_ROW_HEIGHT <= kept + room
        ? kept
        : top - room / 3
    forget(element)
    if (focused) row?.querySelector('button')?.focus({ preventScroll: true })

    if (still || !sheet.current) {
      setCoin(null)
      return
    }
    if (row) slide(element, stood - row.getBoundingClientRect().top, BACK_MS)
    const leaving = sheet.current.animate(
      [{ transform: pulled }, { transform: 'translateY(100%)' }],
      { duration: LEAVE_MS, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'both' },
    )
    leaving.onfinish = () => setCoin(null)
    // Held again before it was gone: the new one starts from below.
    return () => leaving.cancel()
  }, [opened, light])

  // ── The finger on the list ─────────────────────────────────────────
  useEffect(() => {
    const element = list.current
    if (!element) return
    forget(element)
    let timer = 0
    let pressed: HTMLElement | null = null
    let x = 0
    let y = 0
    /** This press has opened the sheet, so its click is not a tap. */
    let spent = false

    const letGo = () => {
      window.clearTimeout(timer)
      pressed?.removeAttribute('data-holding')
      pressed = null
    }
    const open = (row: HTMLElement) => {
      letGo()
      before.current = {
        scroll: element.scrollTop,
        top: row.getBoundingClientRect().top,
      }
      latest.current.onOpen(row.dataset.coin!)
    }

    const onDown = (event: PointerEvent) => {
      letGo()
      spent = false
      const row = rowAt(event.target)
      if (!row || event.button !== 0 || !event.isPrimary) return
      if (latest.current.opened !== null) return
      pressed = row
      x = event.clientX
      y = event.clientY
      row.setAttribute('data-holding', '')
      timer = window.setTimeout(() => {
        spent = true
        haptic('impact')
        open(row)
      }, HOLD_MS)
    }
    const onMove = (event: PointerEvent) => {
      if (!pressed) return
      if (Math.hypot(event.clientX - x, event.clientY - y) > SLOP) letGo()
    }
    const onClick = (event: MouseEvent) => {
      const row = rowAt(event.target)
      const isOpen = latest.current.opened !== null
      const onPicture =
        event.target instanceof Element &&
        event.target.closest('[data-coin-picture]') !== null
      if (!spent && !isOpen && !(row && onPicture)) return
      event.preventDefault()
      event.stopPropagation()
      if (spent) spent = false
      else if (!isOpen) open(row!)
      else if (row) roll(rowsOf(element).indexOf(row))
      else latest.current.onClose()
    }
    // A long press on Android, and the menu key or the other mouse button in
    // a narrow window: there it is the way in that needs no hold.
    const onMenu = (event: MouseEvent) => {
      const row = rowAt(event.target)
      if (!row) return
      event.preventDefault()
      if (!spent && latest.current.opened === null) open(row)
    }
    const onScroll = () => {
      if (latest.current.opened === null) return
      const rows = rowsOf(element)
      const index = Math.max(
        0,
        Math.min(
          rows.length - 1,
          Math.round(element.scrollTop / SWING_ROW_HEIGHT),
        ),
      )
      if (index === at.current) return
      at.current = index
      light(rows)
      haptic('selection')
      setCoin(rows[index].dataset.coin!)
    }
    const noDrag = (event: Event) => event.preventDefault()

    element.addEventListener('pointerdown', onDown)
    element.addEventListener('click', onClick, true)
    element.addEventListener('contextmenu', onMenu)
    element.addEventListener('dragstart', noDrag)
    element.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', letGo)
    window.addEventListener('pointercancel', letGo)
    return () => {
      letGo()
      element.removeEventListener('pointerdown', onDown)
      element.removeEventListener('click', onClick, true)
      element.removeEventListener('contextmenu', onMenu)
      element.removeEventListener('dragstart', noDrag)
      element.removeEventListener('scroll', onScroll)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', letGo)
      window.removeEventListener('pointercancel', letGo)
    }
  }, [light, roll])

  // ── The finger on the sheet, and the keyboard ──────────────────────
  useEffect(() => {
    const element = list.current
    const card = sheet.current
    if (opened === null || !element || !card) return

    // A coin with more to say makes the sheet taller, and the wheel stops
    // where the sheet begins.
    const tall = new ResizeObserver(() =>
      element.parentElement?.style.setProperty(
        '--coin-sheet',
        `${card.offsetHeight}px`,
      ),
    )
    tall.observe(card)

    const move = (by: number) => {
      const to = by > 0 ? `translateY(${by}px)` : ''
      card.style.transform = to
      element.style.transform = to
    }
    const stopPull = listenForPull(card, {
      onStart: () => {},
      onPull: move,
      onEnd: (by, gone) => {
        if (gone) {
          latest.current.onClose()
          return
        }
        move(0)
        if (by <= 0 || prefersReducedMotion()) return
        slide(card, by, LEAVE_MS)
        slide(element, by, LEAVE_MS)
      },
    })

    let from: { x: number; y: number } | null = null
    const onDown = (event: PointerEvent) => {
      from = event.isPrimary ? { x: event.clientX, y: event.clientY } : null
    }
    const onUp = (event: PointerEvent) => {
      if (!from) return
      const dx = event.clientX - from.x
      const dy = event.clientY - from.y
      from = null
      if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy)) return
      roll(at.current + (dx < 0 ? 1 : -1))
    }
    const onCancel = () => {
      from = null
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') latest.current.onClose()
      else if (event.key === 'ArrowDown') roll(at.current + 1)
      else if (event.key === 'ArrowUp') roll(at.current - 1)
      else return
      event.preventDefault()
      event.stopPropagation()
    }

    card.addEventListener('pointerdown', onDown)
    card.addEventListener('pointerup', onUp)
    card.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey, true)
    return () => {
      tall.disconnect()
      stopPull()
      card.removeEventListener('pointerdown', onDown)
      card.removeEventListener('pointerup', onUp)
      card.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [opened, roll])

  return { coin, list, sheet }
}

/** From where it was to where it is. */
function slide(element: HTMLElement, by: number, duration: number): void {
  element.animate(
    [{ transform: `translateY(${by}px)` }, { transform: 'none' }],
    { duration, easing: EASE },
  )
}
