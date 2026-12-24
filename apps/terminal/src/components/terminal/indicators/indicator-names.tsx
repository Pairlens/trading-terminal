// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The names on the chart: a dot in the line's own colour, what it is, and what
 * it says under the pointer.
 *
 * The ones drawn on the candles sit in a row at the top. One that has a strip
 * of its own is named in that strip, so nobody has to match a colour to know
 * which line is the RSI. Pressing a name opens its settings, hanging from it.
 */
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import { useChartReadings } from './chart-readings'
import { IndicatorSetup } from './indicator-setup'
import type { CSSProperties, RefObject } from 'react'
import type {
  FastFinancialChartRef,
  IndicatorInstance,
  IndicatorInstanceInput,
} from '@pairlens/fast-financial-charts/types'
import type { ChartEvents } from './chart-readings'
import {
  formatIndicatorNumber,
  indicatorChipLabel,
} from '@/lib/indicators/indicator-look'
import {
  useOptionalChartActions,
  useOptionalChartConfig,
} from '@/lib/chart-terminal-context'

/** The library places the bar 8px in from the corner. */
const INSET = 8
/** Room for the price axis and its gap. */
const AXIS = 82

/** How wide the bar's own figures get, until there is one to measure. */
const HUD = 460

type Room = { width: number; stripTop: number; stripHeight: number }

const NO_ROOM: Room = { width: 0, stripTop: 0, stripHeight: 0 }

/** How wide the plot is, and where the strips under it begin. */
function useRoom(ref: RefObject<HTMLElement | null>): Room {
  const [room, setRoom] = useState(NO_ROOM)
  useLayoutEffect(() => {
    // Ours, then the library's own wrapper, then the chart.
    const chart = ref.current?.parentElement?.parentElement
    if (!chart) return
    const strips = chart.querySelector<HTMLElement>('[data-chart-panes]')
    const measure = () => {
      const stripHeight = strips?.offsetHeight ?? 0
      const next: Room = {
        width: chart.clientWidth,
        stripTop: chart.clientHeight - stripHeight,
        stripHeight,
      }
      setRoom((prev) =>
        prev.width === next.width &&
        prev.stripTop === next.stripTop &&
        prev.stripHeight === next.stripHeight
          ? prev
          : next,
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(chart)
    if (strips) observer.observe(strips)
    return () => observer.disconnect()
  }, [ref])
  return room
}

/**
 * Sends the figures of the bar under the pointer below the names, on a chart
 * where the two would share a line. They stand at its other end, so with a few
 * names there is room for both and nothing moves.
 */
function useHudUnderNames(ref: RefObject<HTMLElement | null>, width: number) {
  // Every render: the values beside the names change width with the pointer.
  useLayoutEffect(() => {
    const row = ref.current
    const chart = row?.parentElement?.parentElement?.parentElement
    if (!row || !chart) return
    const hud = chart.querySelector<HTMLElement>('[data-chart-hud]')
    const free = width - INSET - AXIS - (hud?.offsetWidth || HUD)
    const reaches = Array.from(row.children).some(
      (child) =>
        child instanceof HTMLElement &&
        child.offsetLeft + child.offsetWidth > free,
    )
    chart.style.setProperty(
      '--chart-hud-drop',
      reaches ? `${row.offsetHeight}px` : '0px',
    )
  })
}

type IndicatorNamesProps = {
  indicators: Array<IndicatorInstance>
  chartRef: RefObject<FastFinancialChartRef | null>
  events: ChartEvents
  formatPrice: (value: number) => string
  /** The one whose settings are open. */
  setupId: string | null
  onSetup: (id: string | null) => void
}

export const IndicatorNames = memo(function IndicatorNames({
  indicators,
  chartRef,
  events,
  formatPrice,
  setupId,
  onSetup,
}: IndicatorNamesProps) {
  const ref = useRef<HTMLDivElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const room = useRoom(ref)
  useHudUnderNames(rowRef, room.width)
  const readings = useChartReadings(chartRef, events)
  const actions = useOptionalChartActions()
  const config = useOptionalChartConfig()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)

  const yours = useMemo(() => {
    const map = new Map<string, IndicatorInstanceInput>()
    for (const entry of config?.activeIndicators ?? []) {
      if (entry.id) map.set(entry.id, entry)
    }
    return map
  }, [config?.activeIndicators])

  const shown = indicators.filter((entry) => entry.visible)
  const onCandles = shown.filter((entry) => entry.pane === 'overlay')
  const inStrips = shown.filter((entry) => entry.pane !== 'overlay')
  // Without a strip to measure, a name is still better in the row on top than
  // nowhere.
  const placed = room.stripHeight > 0 ? inStrips : []
  const row = room.stripHeight > 0 ? onCandles : shown
  // One indicator being tried on joins yours; a template takes their place.
  const wholeSet =
    shown.length > 1 || yours.size > 0
      ? shown.every((entry) => !yours.has(entry.id))
      : false

  const name = (entry: IndicatorInstance, style?: CSSProperties) => {
    const mine = yours.has(entry.id)
    const value = readings.get(entry.id) ?? null
    return (
      <Name
        key={entry.id}
        entry={entry}
        value={
          value === null
            ? ''
            : entry.pane === 'overlay'
              ? formatPrice(value)
              : formatIndicatorNumber(value)
        }
        style={style}
        solid={setupId === entry.id || (!mine && !wholeSet)}
        anchorRef={setupId === entry.id ? setAnchor : undefined}
        onOpen={
          mine && actions
            ? () => onSetup(setupId === entry.id ? null : entry.id)
            : undefined
        }
        onRemove={
          mine && actions ? () => actions.removeIndicator(entry.id) : undefined
        }
      />
    )
  }

  const strip = placed.length > 0 ? room.stripHeight / placed.length : 0
  const target = setupId ? yours.get(setupId) : undefined

  return (
    // Zero size, so the space between the names stays the chart's.
    <div ref={ref} className="absolute top-0 left-0 size-0">
      <div
        ref={rowRef}
        className="pointer-events-none absolute top-[-3px] left-0 flex flex-wrap gap-x-1 gap-y-[3px]"
        style={{ width: Math.max(0, room.width - INSET - AXIS) }}
      >
        {row.map((entry) => name(entry))}
      </div>
      {placed.map((entry, index) =>
        name(entry, {
          position: 'absolute',
          left: 0,
          top: room.stripTop + index * strip + 5 - INSET,
        }),
      )}

      {actions && target ? (
        <IndicatorSetup
          key={target.id}
          target={target}
          anchor={anchor}
          onChange={actions.updateIndicator}
          onRemove={actions.removeIndicator}
          onClose={() => onSetup(null)}
        />
      ) : null}
    </div>
  )
})

function Name({
  entry,
  value,
  style,
  solid,
  anchorRef,
  onOpen,
  onRemove,
}: {
  entry: IndicatorInstance
  value: string
  style?: CSSProperties
  /** A block in its own colour: being set up, or only being tried on. */
  solid: boolean
  anchorRef?: (node: HTMLElement | null) => void
  onOpen?: () => void
  onRemove?: () => void
}) {
  const { t } = useTranslation()
  const label = indicatorChipLabel(entry.type, entry.params)
  const face = (
    <>
      <span
        className="size-[9px] shrink-0 rounded-full"
        style={{ backgroundColor: solid ? 'var(--ink)' : entry.color }}
      />
      {label}
      <span
        className={cn(
          'font-mono text-[11.5px] tabular-nums',
          solid ? 'text-ink' : 'text-muted-foreground',
        )}
      >
        {value}
      </span>
    </>
  )
  const box =
    'flex h-6 items-center gap-1.5 rounded-[7px] px-1.5 text-[12.5px] font-medium whitespace-nowrap pointer-coarse:h-7 pointer-coarse:px-2 pointer-coarse:text-[13px]'

  return (
    <span
      ref={anchorRef}
      style={{ ...style, ...(solid ? { backgroundColor: entry.color } : {}) }}
      className={cn(
        'group/name pointer-events-auto flex h-6 items-center rounded-[7px] pointer-coarse:h-7',
        solid
          ? 'text-ink'
          : 'bg-card/82 text-foreground hover:bg-raised focus-within:bg-raised',
      )}
    >
      {onOpen ? (
        <button
          type="button"
          className={cn(
            box,
            'cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
          )}
          aria-expanded={solid}
          aria-label={t('indicators.settings.edit', { type: label })}
          onClick={(event) => {
            event.stopPropagation()
            onOpen()
          }}
        >
          {face}
        </button>
      ) : (
        <span className={box}>{face}</span>
      )}
      {/* A finger has no hover. It presses the name, and removes it there. */}
      {onRemove ? (
        <button
          type="button"
          className="hidden h-6 w-[22px] cursor-pointer items-center justify-center rounded-[7px] opacity-70 group-focus-within/name:flex group-hover/name:flex hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
          aria-label={t('indicators.settings.remove', { name: label })}
          onClick={(event) => {
            event.stopPropagation()
            onRemove()
          }}
        >
          <X className="size-3" />
        </button>
      ) : null}
    </span>
  )
}
