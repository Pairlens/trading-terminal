// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The plugins that can answer one question, first one first.
 *
 * Drag one to where it belongs, press one to put it first, or move the focused
 * one with the arrow keys. While a drag is on, everything moves by transform
 * and React hears of it once, at the end; then the line glides from where the
 * hand left it to the order it is in.
 */
import { useLayoutEffect, useRef } from 'react'
import { ChevronRight, GripVertical } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { PluginMark } from './plugin-mark'
import { pluginShortName } from './plugin-names'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { Answerer, AnswererState } from './who-answers'
import './who-answers.css'

const MISSING: Record<Exclude<AnswererState, 'ready'>, string> = {
  key: 'pluginStore.needsAKey',
  desktop: 'pluginStore.desktopOnly',
  off: 'pluginStore.off',
}

/** Between two of them, chevron included. */
const GAP = 32

type Grab = {
  el: HTMLElement
  all: Array<HTMLElement>
  rects: Array<DOMRect>
  from: number
  to: number
  x: number
  moved: boolean
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function AnswerLine({
  line,
  own,
  small,
  label,
  onOrder,
}: {
  line: ReadonlyArray<Answerer>
  /** The user's own order: whoever is first wears the action colour. */
  own: boolean
  small?: boolean
  /** What they answer, for a screen reader. */
  label: string
  onOrder: (ids: Array<string>) => void
}) {
  const { t } = useTranslation()
  const box = useRef<HTMLUListElement>(null)
  const grab = useRef<Grab | null>(null)
  const from = useRef<Map<string, number> | null>(null)
  const refocus = useRef<string | null>(null)
  const ids = line.map(({ plugin }) => plugin.manifest.id)
  const answers = line.findIndex(({ state }) => state === 'ready')
  const movable = line.length > 1

  const items = () => [
    ...(box.current?.querySelectorAll<HTMLElement>('.answer') ?? []),
  ]

  const glide = () => {
    const was = from.current
    from.current = null
    if (!was || calm()) return
    for (const el of items()) {
      const before = was.get(el.dataset['id'] ?? '')
      if (before === undefined) continue
      const d = before - el.getBoundingClientRect().left
      if (Math.abs(d) < 0.5) continue
      el.animate(
        [
          { transform: `translateX(${d}px)` },
          { transform: `translateX(${-d * 0.04}px)`, offset: 0.7 },
          { transform: 'none' },
        ],
        { duration: 320, easing: 'cubic-bezier(.2, .9, .2, 1)' },
      )
    }
  }

  const put = (next: Array<string>) => {
    from.current = new Map(
      items().map((el) => [
        el.dataset['id'] ?? '',
        el.getBoundingClientRect().left,
      ]),
    )
    delete box.current?.dataset['moving']
    for (const el of items()) {
      el.style.transform = ''
      delete el.dataset['lifted']
    }
    if (next.join() === ids.join()) glide()
    else onOrder(next)
  }

  useLayoutEffect(() => {
    glide()
    const id = refocus.current
    refocus.current = null
    if (id) {
      items()
        .find((el) => el.dataset['id'] === id)
        ?.focus({ preventScroll: true })
    }
    // The order is the only thing that moves anybody.
  }, [ids.join()])

  const first = (id: string) =>
    put([id, ...ids.filter((other) => other !== id)])

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !movable) return
    const el = event.currentTarget
    el.setPointerCapture(event.pointerId)
    const all = items()
    const at = all.indexOf(el)
    grab.current = {
      el,
      all,
      rects: all.map((one) => one.getBoundingClientRect()),
      from: at,
      to: at,
      x: event.clientX,
      moved: false,
    }
  }

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const g = grab.current
    if (!g) return
    let dx = event.clientX - g.x
    if (!g.moved) {
      if (Math.abs(dx) < 4) return
      g.moved = true
      if (box.current) box.current.dataset['moving'] = ''
      g.el.dataset['lifted'] = ''
    }
    const me = g.rects[g.from]
    const start = g.rects[0].left
    const end = g.rects[g.rects.length - 1].right
    dx = Math.max(start - me.left - 14, Math.min(end - me.right + 14, dx))
    g.el.style.transform = `translateX(${dx}px) scale(1.04)`

    const middle = me.left + me.width / 2 + dx
    g.to = g.rects.filter(
      (rect, i) => i !== g.from && rect.left + rect.width / 2 < middle,
    ).length
    g.all.forEach((el, i) => {
      if (i === g.from) return
      const room =
        i < g.from && i >= g.to
          ? me.width + GAP
          : i > g.from && i <= g.to
            ? -me.width - GAP
            : 0
      el.style.transform = room ? `translateX(${room}px)` : ''
    })
  }

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const g = grab.current
    grab.current = null
    if (!g) return
    const next = [...ids]
    if (event.type === 'pointercancel') return put(next)
    // Not dragged is pressed, and pressed goes first.
    next.splice(g.moved ? g.to : 0, 0, ...next.splice(g.from, 1))
    put(next)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, at: number) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    const to = at + step
    if (to < 0 || to >= ids.length) return
    const next = [...ids]
    next.splice(to, 0, ...next.splice(at, 1))
    refocus.current = ids[at]
    put(next)
  }

  return (
    <ul
      ref={box}
      aria-label={label}
      className="answer-line -mx-3.5 -my-1 flex min-w-0 items-center overflow-x-auto overflow-y-hidden px-3.5 py-1 [scrollbar-width:none]"
      style={{ gap: GAP }}
    >
      {line.map(({ plugin: { manifest }, state }, at) => {
        const name = pluginShortName(manifest)
        const on = at === answers
        const missing = state === 'ready' ? null : t(MISSING[state])
        return (
          <li key={manifest.id} className="shrink-0">
            <button
              type="button"
              data-id={manifest.id}
              aria-label={
                movable
                  ? t('pluginStore.answers.place', {
                      name: missing ? `${name} (${missing})` : name,
                      place: at + 1,
                      total: line.length,
                    })
                  : name
              }
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onKeyDown={(event) => onKeyDown(event, at)}
              onClick={(event) => {
                // A press with the pointer was handled when it was let go.
                if (event.detail > 0 || at === 0) return
                refocus.current = manifest.id
                first(manifest.id)
              }}
              className={cn(
                'answer group/answer relative flex items-center bg-well font-medium whitespace-nowrap text-muted-foreground transition-colors duration-200 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring',
                small
                  ? 'h-10 gap-2 rounded-xl pr-1.5 pl-1.5 text-[13px]'
                  : 'h-[52px] gap-[9px] rounded-[15px] pr-1.5 pl-[7px] text-sm',
                movable ? 'cursor-grab touch-none' : 'pr-3.5',
                on && 'bg-raised font-semibold text-foreground',
                on && own && 'bg-primary text-primary-foreground',
              )}
            >
              {at > 0 ? (
                <ChevronRight
                  className="answer-then absolute top-1/2 -left-6 size-4 -translate-y-1/2 text-muted-foreground transition-opacity duration-150"
                  aria-hidden
                />
              ) : null}
              <PluginMark
                id={manifest.id}
                icon={manifest.icon}
                themeColors={manifest.theme?.previewColors}
                size={small ? 28 : 38}
                className={cn(
                  'transition-opacity',
                  !on && 'opacity-50 group-hover/answer:opacity-100',
                )}
              />
              <span className="grid justify-items-start leading-tight">
                {name}
                {missing ? (
                  <span className="text-xs font-normal first-letter:uppercase">
                    {missing}
                  </span>
                ) : null}
              </span>
              {movable ? (
                <GripVertical
                  className="ml-[3px] size-4 opacity-40 transition-opacity group-hover/answer:opacity-100 group-focus-visible/answer:opacity-100"
                  aria-hidden
                />
              ) : null}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
