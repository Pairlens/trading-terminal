// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { SECTION_TOURS } from './section-tours'
import { placeTip } from './tip-place'
import { setTipOnScreen, useSectionTour } from './use-section-tour'
import type { KeyboardEvent } from 'react'
import type { SectionTourId } from './section-tours'
import type { Box, Corner } from './tip-place'
import { sectionFill } from '@/components/chrome/rail-chrome'
import { useTradedClass } from '@/components/chrome/use-traded-class'
import './section-tour.css'

/** How long a page gets to draw the part a tip points at. */
const PATIENCE_MS = 1500
const LEAVE_MS = 160
/** Air between the part and the edge of the hole around it. */
const AIR = 6

const SHARP: Record<Corner, string> = {
  tl: 'rounded-tl-[7px]',
  tr: 'rounded-tr-[7px]',
  bl: 'rounded-bl-[7px]',
  br: 'rounded-br-[7px]',
}
const ORIGIN: Record<Corner, string> = {
  tl: '0% 0%',
  tr: '100% 0%',
  bl: '0% 100%',
  br: '100% 100%',
}

function find(selectors: Array<string>): HTMLElement | null {
  for (const selector of selectors) {
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      if (el.offsetWidth > 0 && el.offsetHeight > 0) return el
    }
  }
  return null
}

/** The part on screen, with some air, cut off where the window ends. */
function boxOf(el: HTMLElement): Box {
  const r = el.getBoundingClientRect()
  const x = Math.max(4, r.left - AIR)
  const y = Math.max(4, r.top - AIR)
  return {
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(Math.min(window.innerWidth - 4, r.right + AIR) - x),
    h: Math.round(Math.min(window.innerHeight - 4, r.bottom + AIR) - y),
  }
}

const same = (a: Box | null, b: Box | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.x === b.x &&
    a.y === b.y &&
    a.w === b.w &&
    a.h === b.h)

/**
 * First open of a section: a tip in the section's colour that points at the
 * real part of the page it talks about, with the rest dimmed.
 *
 * Entirely optional. A press outside, Escape and "Got it" all dismiss it, and
 * "Don't show section tips" opts out of all of them. Renders nothing once
 * seen, or while the first question of a new profile is still open.
 */
export function SectionTour({ sectionId }: { sectionId: SectionTourId }) {
  const { showTour, completeTour, skipAll } = useSectionTour(sectionId)
  if (!showTour) return null
  return (
    <Tips sectionId={sectionId} onDone={completeTour} onSkipAll={skipAll} />
  )
}

function Tips({
  sectionId,
  onDone,
  onSkipAll,
}: {
  sectionId: SectionTourId
  onDone: () => void
  onSkipAll: () => void
}) {
  const { t } = useTranslation()
  const tour = SECTION_TOURS[sectionId]
  const tradedClass = useTradedClass()
  const [index, setIndex] = useState(0)
  const [ready, setReady] = useState(false)
  const [target, setTarget] = useState<Box | null>(null)
  const [size, setSize] = useState({ w: 416, h: 340 })
  const [leaving, setLeaving] = useState(false)
  const card = useRef<HTMLElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const step = tour.steps[index]
  const isLast = index === tour.steps.length - 1

  // The page under it is live: panels load, the window is resized. So it
  // looks where its part is on every frame, and only draws when it moved.
  useEffect(() => {
    let frame = 0
    let scrolled = false
    const since = performance.now()
    const look = (now: number) => {
      const el = find(step.at)
      if (el && !scrolled) {
        scrolled = true
        el.scrollIntoView({ block: 'nearest' })
      }
      const box = el ? boxOf(el) : null
      setTarget((was) => (same(was, box) ? was : box))
      if (el || now - since > PATIENCE_MS) setReady(true)
      frame = requestAnimationFrame(look)
    }
    frame = requestAnimationFrame(look)
    return () => cancelAnimationFrame(frame)
  }, [step])

  // Before paint, so it never shows in the wrong place first.
  useLayoutEffect(() => {
    const el = card.current
    if (!el) return
    setSize((was) =>
      was.w === el.offsetWidth && was.h === el.offsetHeight
        ? was
        : { w: el.offsetWidth, h: el.offsetHeight },
    )
  })

  useEffect(() => {
    setTipOnScreen(true)
    return () => setTipOnScreen(false)
  }, [])

  const leave = useCallback((then: () => void) => {
    setLeaving(true)
    setTimeout(then, LEAVE_MS)
  }, [])
  const done = useCallback(() => leave(onDone), [leave, onDone])

  useEffect(() => {
    if (!ready) return
    next.current?.focus({ preventScroll: true })
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      done()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [ready, index, done])

  if (!ready) return null

  /** Tab stays inside: the page behind it is dimmed and not in use. */
  const hold = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return
    const all = [...(card.current?.querySelectorAll('button') ?? [])]
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    const to = (at + (event.shiftKey ? -1 : 1) + all.length) % all.length
    event.preventDefault()
    all.at(to)?.focus()
  }

  const at = placeTip(
    target,
    size,
    { w: window.innerWidth, h: window.innerHeight },
    step.inside,
  )
  const Icon = tour.icon

  return createPortal(
    <div
      className="section-tip fixed inset-0 z-[9998] overflow-hidden"
      data-leaving={leaving ? '' : undefined}
      onClick={done}
    >
      <div
        aria-hidden
        className="section-tip-hole"
        style={
          target
            ? {
                left: target.x,
                top: target.y,
                width: target.w,
                height: target.h,
              }
            : { left: '50%', top: '50%', width: 0, height: 0 }
        }
      />
      <section
        aria-describedby="section-tip-text"
        aria-labelledby="section-tip-title"
        aria-modal="true"
        className={cn(
          'section-tip-card absolute flex w-[416px] max-w-[calc(100vw-24px)] flex-col rounded-[26px] px-[26px] pt-6 pb-5',
          sectionFill(sectionId, tradedClass),
          at.corner && SHARP[at.corner],
        )}
        key={step.titleKey}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={hold}
        ref={card}
        role="dialog"
        style={{
          left: at.x,
          top: at.y,
          transformOrigin: at.corner ? ORIGIN[at.corner] : undefined,
        }}
      >
        <p className="flex items-center gap-2 text-[14.5px] font-semibold">
          <Icon className="size-[18px]" strokeWidth={2.25} aria-hidden />
          {t(tour.eyebrowKey)}
        </p>
        <h2
          className="mt-10 font-display text-[42px] leading-[0.9] font-bold tracking-[-0.065em] text-balance"
          id="section-tip-title"
        >
          {t(step.titleKey)}
        </h2>
        <p
          className="mt-3 text-[15.5px] leading-[1.42] font-medium text-pretty"
          id="section-tip-text"
        >
          {t(step.descriptionKey)}
        </p>
        <div className="mt-5 flex items-center gap-1">
          <button
            className="h-[50px] cursor-pointer rounded-[14px] bg-ink px-[22px] font-display text-lg leading-none font-semibold tracking-[-0.035em] text-cream outline-hidden transition-[translate] duration-150 focus-visible:ring-4 focus-visible:ring-ink/40 active:translate-y-[3px]"
            onClick={() => (isLast ? done() : setIndex(index + 1))}
            ref={next}
            type="button"
          >
            {t(isLast ? 'sectionTours.gotIt' : 'sectionTours.next')}
          </button>
          {index > 0 ? (
            <button
              className="h-[50px] cursor-pointer rounded-[14px] px-[18px] font-display text-lg leading-none font-semibold tracking-[-0.035em] outline-hidden transition-colors hover:bg-ink/10 focus-visible:ring-4 focus-visible:ring-ink/40"
              onClick={() => setIndex(index - 1)}
              type="button"
            >
              {t('sectionTours.back')}
            </button>
          ) : null}
          {tour.steps.length > 1 ? (
            <span className="ml-auto text-sm font-semibold tabular-nums">
              {t('sectionTours.stepOf', {
                step: index + 1,
                total: tour.steps.length,
              })}
            </span>
          ) : null}
        </div>
        <button
          className="mt-3.5 cursor-pointer self-start rounded text-[13.5px] font-semibold underline underline-offset-4 outline-hidden hover:decoration-2 focus-visible:ring-4 focus-visible:ring-ink/40"
          onClick={() => leave(onSkipAll)}
          type="button"
        >
          {t('sectionTours.dontShowTips')}
        </button>
      </section>
    </div>,
    document.body,
  )
}
