// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A few words at the pointer while a tool is in hand: which point the next
 * click makes, whether the tool stays, and the price the magnet holds on to.
 */
import { useEffect, useRef, useState } from 'react'
import { Pin } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import type { CSSProperties } from 'react'
import type {
  DrawingPlacing,
  DrawingToolType,
} from '@pairlens/fast-financial-charts/types'

import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import { hueVars } from '@/lib/drawings/hue'
import { BY_HAND, OPEN_ENDED } from '@/lib/drawings/tools'

/** Beside the pointer, clear of the point it is about to make. */
const ASIDE = 18
const AXIS = 80

type Said = Pick<
  DrawingPlacing,
  'tool' | 'placed' | 'needed' | 'caught' | 'isStraight' | 'isPressed'
> & { price: number | null }

const sameWords = (a: Said | null, b: Said): boolean =>
  a !== null &&
  (Object.keys(b) as Array<keyof Said>).every((key) => a[key] === b[key])

const nextStep = (t: TFunction, { tool, placed, needed }: Said): string => {
  if (needed === BY_HAND) return t('chart.drawing.placing.draw')
  if (needed === OPEN_ENDED) {
    return placed < 2
      ? t('chart.drawing.placing.point', { number: placed + 1 })
      : t('chart.drawing.placing.pointOrEnd', { number: placed + 1 })
  }
  if (needed === 1) {
    return tool === 'text'
      ? t('chart.drawing.placing.write')
      : t('chart.drawing.placing.one')
  }
  return t('chart.drawing.placing.pointOf', {
    number: placed + 1,
    points: needed,
  })
}

export function PlacingChip({
  events,
  keeps,
  colorOf,
  formatPrice,
}: {
  events: ChartEvents
  keeps: boolean
  colorOf: (tool: DrawingToolType) => string
  formatPrice: (value: number) => string
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const at = useRef({ x: 0, y: 0 })
  const [said, setSaid] = useState<Said | null>(null)
  /** With a tool that stays, how to put it away is news after the first one. */
  const [isDone, setIsDone] = useState(false)
  const count = useRef<number | null>(null)

  const place = () => {
    const chip = ref.current
    const plot = chip?.parentElement
    if (!chip || !plot) return
    const { x, y } = at.current
    const isLeft = x + ASIDE + chip.offsetWidth > plot.clientWidth - AXIS
    const left = isLeft ? x - ASIDE - chip.offsetWidth : x + ASIDE
    const top = Math.min(y + ASIDE, plot.clientHeight - chip.offsetHeight - 8)
    chip.dataset.side = isLeft ? 'left' : 'right'
    chip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`
  }

  useEffect(
    () =>
      events.subscribe((event) => {
        if (event.type === 'drawingsChange') {
          const { length } = event.payload.drawings
          if (count.current !== null && length > count.current) setIsDone(true)
          count.current = length
          return
        }
        if (event.type !== 'drawingPlacing') return
        if (!event.payload) {
          setSaid(null)
          setIsDone(false)
          count.current = null
          return
        }
        const { x, y, price, ...rest } = event.payload
        at.current = { x, y }
        const next: Said = {
          tool: rest.tool,
          placed: rest.placed,
          needed: rest.needed,
          caught: rest.caught,
          isStraight: rest.isStraight,
          isPressed: rest.isPressed,
          price: rest.caught ? price : null,
        }
        count.current ??= -1
        setSaid((was) => (sameWords(was, next) ? was : next))
        place()
      }),
    [events],
  )
  // Other words are another width.
  useEffect(place, [said, isDone, keeps])

  if (!said || (said.needed === BY_HAND && said.isPressed)) return null
  const below = said.isStraight
    ? t('chart.drawing.placing.straight')
    : said.caught && said.price !== null
      ? `${t(`chart.drawing.placing.${said.caught}`)} ${formatPrice(said.price)}`
      : keeps && isDone && said.placed === 0
        ? t('chart.drawing.placing.escape')
        : null

  return (
    <div
      ref={ref}
      aria-hidden
      className="draw-chip draw-hue"
      style={hueVars(colorOf(said.tool))}
    >
      <b>
        {nextStep(t, said)}
        {said.needed > 1 ? (
          <span className="draw-chip-dots">
            {Array.from({ length: said.needed }, (_, index) => (
              <i
                key={index}
                data-state={
                  index < said.placed
                    ? 'done'
                    : index === said.placed
                      ? 'next'
                      : undefined
                }
              />
            ))}
          </span>
        ) : null}
        {keeps ? <Pin strokeWidth={2.25} /> : null}
      </b>
      {below ? <span>{below}</span> : null}
    </div>
  )
}
