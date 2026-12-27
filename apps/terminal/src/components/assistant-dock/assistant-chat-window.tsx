// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The assistant's window: a solid speech bubble that grows out of the mark
 * that opened it (the caller measures where that is and passes the origin in).
 *
 * Top to bottom it is a title line that says what it is looking at, a row of
 * chips, and the conversation. The list of earlier conversations is drawn in
 * the same window, over the conversation: one window, one thing at a time.
 *
 * It is ALWAYS mounted and only animates between shown and hidden. Unmounting
 * on close would tear down the conversation inside it, and the whole point of
 * the dock is that minimizing it does not stop a run that is under way.
 *
 * It is as tall as what is in it, up to a limit, so a first question does not
 * open a wall over the chart.
 *
 * Purely presentational: no data, no chat state. The parent owns placement and
 * every string arrives translated.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { cn } from '@pairlens/ui'

import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import type { AssistantWindowOrigin } from '@/lib/assistant-core/use-window-origin'
import type { AssistantConversationMode } from './assistant-conversation'
import { ASSISTANT_ORIGIN_FALLBACK } from '@/lib/assistant-core/use-window-origin'

export type AssistantChatWindowProps = {
  open: boolean
  onClose: () => void
  /** Accessible name of the window, translated. */
  title: string
  /** The title line: what the assistant is looking at. */
  heading: ReactNode
  /** Icon buttons at the end of the title line, before the close button. */
  headerActions?: ReactNode
  closeLabel: string
  /** The row of chips under the title line. */
  bar?: ReactNode
  /** What the conversation is showing, which decides colour and width. */
  mode: AssistantConversationMode
  /** The list of earlier conversations, drawn over the conversation. */
  list?: ReactNode
  /**
   * How tall the AI switch wants the space over the composer to be. Null
   * while it is closed.
   */
  switchRoom?: number | null
  /** Which corner is the tight one: the one nearest the mark it came from. */
  tail?: 'top-left' | 'bottom-right'
  /**
   * The body. It owns its own scrolling: the conversation nests a message
   * list, an error strip and a composer, and a scroller out here would fight
   * the list's stick-to-bottom.
   */
  children: ReactNode
  /** Measured by the drag hook to keep the window inside the viewport. */
  windowRef?: React.RefObject<HTMLDivElement | null>
  /** Spread onto the title line, which is what you drag it by. */
  dragHandleProps?: React.HTMLAttributes<HTMLElement>
  dragging?: boolean
  /**
   * Where the window grows from and folds back into: the live position of
   * the mark that opens it, measured by the dock.
   */
  origin?: AssistantWindowOrigin
}

export function AssistantChatWindow({
  open,
  onClose,
  title,
  heading,
  headerActions,
  closeLabel,
  bar,
  mode,
  list,
  switchRoom = null,
  tail = 'top-left',
  children,
  windowRef,
  dragHandleProps,
  dragging = false,
  origin = ASSISTANT_ORIGIN_FALLBACK.floating,
}: AssistantChatWindowProps) {
  const reduceMotion = useReducedMotion() ?? false
  const ownRef = useRef<HTMLDivElement>(null)
  const frameRef = windowRef ?? ownRef
  const listing = Boolean(list)

  // Opening the list, asking the first question, meeting the connect card or
  // changing the AI changes how much there is to show. The window grows to it
  // instead of jumping. Everything smaller, a line of an answer, just happens.
  const sizeRef = useRef<{ width: number; height: number } | null>(null)
  const growthRef = useRef<Animation | null>(null)
  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    // Halfway through growing, it goes on from where it is.
    const growing = growthRef.current?.playState === 'running'
    const before = growing
      ? { width: frame.offsetWidth, height: frame.offsetHeight }
      : sizeRef.current
    growthRef.current?.cancel()
    growthRef.current = null

    const over = frame.querySelector<HTMLElement>('.ai-switch')
    frame.style.height =
      switchRoom !== null && over
        ? `${frame.offsetHeight - over.offsetHeight + switchRoom}px`
        : ''
    const after = { width: frame.offsetWidth, height: frame.offsetHeight }
    sizeRef.current = after
    if (!before || !open || reduceMotion) return
    if (
      Math.abs(before.height - after.height) < 4 &&
      before.width === after.width
    )
      return
    growthRef.current = frame.animate(
      [
        { width: `${before.width}px`, height: `${before.height}px` },
        { width: `${after.width}px`, height: `${after.height}px` },
      ],
      switchRoom === null
        ? { duration: 280, easing: 'cubic-bezier(.2,.9,.25,1)' }
        : { duration: 360, easing: 'cubic-bezier(.3,1.04,.4,1)' },
    )
    // Only these three change the size on purpose.
  }, [mode, listing, switchRoom])
  // The size it has at rest, told by the browser. Asked for after every render,
  // the browser had to lay out the whole page on the spot to answer, also for
  // a window that is closed.
  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    const watch = new ResizeObserver(() => {
      if (growthRef.current?.playState === 'running') return
      sizeRef.current = { width: frame.offsetWidth, height: frame.offsetHeight }
    })
    watch.observe(frame)
    return () => watch.disconnect()
  }, [frameRef])

  // Whoever opens it wants to write, so the caret is already there (and Escape
  // closes it again). Not on the first render: a window that was left open must
  // not take the keyboard from the page it comes back on.
  const wasOpenRef = useRef(open)
  useEffect(() => {
    const opened = open && !wasOpenRef.current
    wasOpenRef.current = open
    if (!opened) return
    // It is `visibility: hidden` until its opening motion has started, and a
    // hidden field refuses the caret: ask again on the next few frames.
    let frameId = 0
    let tries = 0
    const take = () => {
      const frame = frameRef.current
      if (!frame || frame.contains(document.activeElement)) return
      frame.querySelector('textarea')?.focus({ preventScroll: true })
      tries += 1
      if (tries < 6) frameId = requestAnimationFrame(take)
    }
    frameId = requestAnimationFrame(take)
    return () => cancelAnimationFrame(frameId)
  }, [open, frameRef])

  // Escape closes only when focus sits inside the window, and only when nothing
  // nested (a menu, the list) already handled the key. Everything else keeps
  // its own Escape behaviour.
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.stopPropagation()
    onClose()
  }

  return (
    <motion.div
      ref={frameRef}
      role="dialog"
      data-assistant-window=""
      data-open={open ? '' : undefined}
      data-mode={
        (listing || switchRoom !== null) && mode === 'blank' ? 'talk' : mode
      }
      data-tail={tail}
      aria-label={title}
      // Collapsed is hidden, never unmounted. A run in flight has to
      // survive the user putting the window away, so the conversation
      // below stays mounted and only its visibility animates.
      aria-hidden={!open}
      inert={!open}
      onKeyDown={handleKeyDown}
      initial={false}
      animate={open ? 'open' : 'closed'}
      variants={
        reduceMotion
          ? {
              open: { opacity: 1, visibility: 'visible' },
              closed: { opacity: 0, visibility: 'hidden' },
            }
          : {
              // Out of the mark on the way in, and a shorter, plainer
              // curve on the way back: an opening window is worth
              // watching, a closing one is in the way.
              open: {
                opacity: 1,
                scale: 1,
                x: 0,
                y: 0,
                visibility: 'visible',
                transition: { duration: 0.26, ease: [0.16, 1, 0.3, 1] },
              },
              closed: {
                opacity: 0,
                scale: 0.12,
                x: origin.offset.x,
                y: origin.offset.y,
                visibility: 'hidden',
                transition: { duration: 0.18, ease: [0.4, 0, 0.9, 0.4] },
              },
            }
      }
      style={{
        transformOrigin: origin.transformOrigin,
        pointerEvents: open ? 'auto' : 'none',
      }}
      className={cn(
        'assistant assistant-window relative flex max-w-[calc(100vw-2rem)] flex-col overflow-hidden',
        // The dock sets the room when the window has been dragged somewhere.
        'max-h-[min(660px,var(--assistant-room,calc(100svh-7.5rem)))]',
        mode === 'connect' && !listing ? 'w-[480px]' : 'w-[420px]',
        listing &&
          'min-h-[min(560px,var(--assistant-room,calc(100svh-7.5rem)))]',
      )}
    >
      {/* The title line is what you drag it by: grab anywhere on it that is
          not a control and the window follows. `select-none` so a drag does
          not smear a text selection across the title. */}
      <header
        {...dragHandleProps}
        data-window-grab=""
        className={cn(
          'flex h-[46px] shrink-0 touch-none items-center gap-0.5 pr-2.5 pl-[18px] select-none',
          dragging ? 'cursor-grabbing' : 'cursor-grab',
        )}
      >
        {heading}
        {headerActions}
        <button
          type="button"
          className="assistant-head-button"
          onClick={onClose}
          aria-label={closeLabel}
          title={closeLabel}
        >
          <X className="size-[17px]" />
        </button>
      </header>

      <div
        className="flex min-h-0 flex-auto flex-col"
        inert={listing}
        aria-hidden={listing || undefined}
        // Under the list the conversation is only in the way, but it stays in
        // the layout so its scroll position is where it was.
        style={listing ? { visibility: 'hidden' } : undefined}
      >
        {bar ? (
          <div className="flex shrink-0 items-center gap-1 px-2.5 pb-2.5">
            {bar}
          </div>
        ) : null}
        {children}
      </div>

      {list ? (
        <div className="absolute inset-x-0 top-[46px] bottom-0 flex flex-col">
          {list}
        </div>
      ) : null}
    </motion.div>
  )
}
