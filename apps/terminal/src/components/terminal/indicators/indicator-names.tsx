// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The names on the chart: a dot in the line's own colour, what it is, and what
 * it says under the pointer.
 *
 * Compared pairs come first, with how far each has moved since the left edge.
 *
 * The ones drawn on the candles sit in a row at the top. One that has a strip
 * of its own is named in that strip, so nobody has to match a colour to know
 * which line is the RSI. Pressing a name opens its settings, hanging from it.
 */
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useChartReadings } from './chart-readings'
import { IndicatorSetup } from './indicator-setup'
import type { CSSProperties, RefObject } from 'react'
import type {
  Chart,
  IndicatorInstance,
  IndicatorInstanceInput,
} from '@pairlens/fast-financial-charts/types'
import type { ChartEvents } from './chart-readings'
import { ChartName } from '@/components/terminal/chart-name'
import { useCompareNames } from '@/components/terminal/compare/compare-names'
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
  chartRef: RefObject<Chart | null>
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
  const { t } = useTranslation()
  const compared = useCompareNames(chartRef, events)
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
    const label = indicatorChipLabel(entry.type, entry.params)
    const value = readings.get(entry.id) ?? null
    return (
      <ChartName
        key={entry.id}
        label={label}
        color={entry.color}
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
        open={
          mine && actions
            ? {
                label: t('indicators.settings.edit', { type: label }),
                run: () => onSetup(setupId === entry.id ? null : entry.id),
              }
            : undefined
        }
        // A finger has no hover. It presses the name, and removes it there.
        remove={
          mine && actions
            ? {
                label: t('indicators.settings.remove', { name: label }),
                run: () => actions.removeIndicator(entry.id),
              }
            : undefined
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
        {compared}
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
