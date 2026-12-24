// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The timeframes: a row under the price, and all of them one press further.
 *
 * The row holds the four you pinned and the one you are on. The rest open in a
 * panel that hangs from the row, where holding one down pins it. A venue with
 * no more than six fits in the row whole, and then there is no panel.
 *
 * Beside a sheet there is no room for a row, and one chip next to the price
 * says the timeframe and opens the same panel.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PRESS } from '../primitives/press'
import { usePinnedTimeframes } from './use-pinned-timeframes'
import type { ReactNode, PointerEvent as ReactPointerEvent } from 'react'
import type { TimeframeOption } from '@/lib/chart-timeframes'
import { haptic } from '@/lib/haptics'
import { supportedTimeframeOptions } from '@/lib/chart-timeframes'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { track } from '@/lib/analytics-events'

const LONG_PRESS_MS = 500
const PRESS_SLOP_PX = 10
/** What the row has room for. */
const ROW = 6

export const TimeframeRow = memo(function TimeframeRow({
  small,
  chip,
  children,
}: {
  /** The price stands beside a sheet, so the row is gone. */
  small: boolean
  /** Whether the timeframe is worth a chip there. */
  chip: boolean
  /** One more thing at the end of the row. */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const { timeframe, supportedTimeframes } = useChartConfig()
  const { setTimeframe } = useChartActions()
  const { pinned, touch, promote } = usePinnedTimeframes()
  const [open, setOpen] = useState(false)
  const [wasSmall, setWasSmall] = useState(small)
  if (small !== wasSmall) {
    setWasSmall(small)
    setOpen(false)
  }

  // Only what this venue serves. The pins are a preference over the whole
  // list, so on a venue with four they thin out, and come back untouched.
  const options = useMemo(
    () => supportedTimeframeOptions(supportedTimeframes),
    [supportedTimeframes],
  )
  const whole = options.length <= ROW - (children ? 1 : 0)
  // Always from short to long. A row that changed its order after every pick
  // would move the target from under the thumb.
  const row = whole
    ? options
    : options.filter(
        ({ value }) => pinned.includes(value) || value === timeframe,
      )

  const select = useCallback(
    (value: string) => {
      haptic('selection')
      setTimeframe(value)
      touch(value)
      track('timeframe_changed', { timeframe: value })
      setOpen(false)
    },
    [setTimeframe, touch],
  )

  /**
   * Pinning moves the cell to the other group under a finger that is still
   * down, so the click of the release lands on whatever slid into its place
   * and would change the chart to it. The cell is gone by then, so one
   * listener on the document takes exactly one click, and gives up on its own
   * when none comes.
   */
  const pin = useCallback(
    (value: string) => {
      promote(value, timeframe)
      const swallow = (event: MouseEvent) => {
        event.stopPropagation()
        event.preventDefault()
        stop()
      }
      const stop = () => {
        document.removeEventListener('click', swallow, true)
        clearTimeout(timer)
      }
      const timer = setTimeout(stop, 900)
      document.addEventListener('click', swallow, true)
    },
    [promote, timeframe],
  )

  const label =
    options.find((option) => option.value === timeframe)?.short ?? timeframe

  return (
    <>
      <div className="pl-times" data-off={small ? '' : undefined}>
        {row.map((option) => {
          const on = option.value === timeframe
          return (
            <button
              aria-pressed={on}
              className="pl-time pl-press"
              data-move={on && !small ? 'time' : undefined}
              data-on={on ? '' : undefined}
              key={option.value}
              onClick={() =>
                on ? setOpen(!whole && !open) : select(option.value)
              }
              type="button"
              {...PRESS}
            >
              {option.short}
            </button>
          )
        })}
        {whole ? null : (
          <button
            aria-expanded={open}
            aria-label={t('chart.toolbar.timeframe')}
            className="pl-time pl-press"
            data-more=""
            onClick={() => setOpen(!open)}
            type="button"
            {...PRESS}
          >
            <ChevronDown className="size-[18px]" />
          </button>
        )}
        {children}
      </div>

      {small && chip ? (
        <button
          aria-expanded={open}
          aria-label={t('chart.toolbar.timeframe')}
          className="pl-time-chip pl-press"
          data-move="time"
          onClick={() => setOpen(!open)}
          type="button"
          {...PRESS}
        >
          {label}
          <ChevronDown className="size-[17px]" />
        </button>
      ) : null}

      {open ? (
        <TimeframePanel
          current={timeframe}
          onClose={() => setOpen(false)}
          onPin={pin}
          onSelect={select}
          options={options}
          pinned={pinned}
          small={small}
        />
      ) : null}
    </>
  )
})

function TimeframePanel({
  options,
  pinned,
  current,
  small,
  onSelect,
  onPin,
  onClose,
}: {
  options: Array<TimeframeOption>
  pinned: Array<string>
  current: string
  small: boolean
  onSelect: (value: string) => void
  onPin: (value: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  // A venue with few of them can leave either group empty, and a heading over
  // nothing reads as a failed load.
  const groups = [
    {
      key: 'mobile.chart.pinned',
      items: options.filter(({ value }) => pinned.includes(value)),
      pins: false,
    },
    {
      key: 'mobile.chart.moreLongPress',
      items: options.filter(({ value }) => !pinned.includes(value)),
      pins: true,
    },
  ].filter(({ items }) => items.length > 0)

  return (
    <>
      <button
        aria-label={t('mobile.shell.dismiss')}
        className="pl-times-away"
        onClick={onClose}
        type="button"
      />
      <div
        aria-label={t('chart.toolbar.timeframe')}
        className="pl-times-panel"
        data-small={small ? '' : undefined}
        role="dialog"
      >
        {groups.map(({ key, items, pins }) => (
          <section key={key}>
            <p>{t(key)}</p>
            <div>
              {items.map((option) => (
                <TimeframeCell
                  key={option.value}
                  on={option.value === current}
                  onHold={pins ? () => onPin(option.value) : undefined}
                  onSelect={() => onSelect(option.value)}
                  option={option}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  )
}

const TimeframeCell = memo(function TimeframeCell({
  option,
  on,
  onSelect,
  onHold,
}: {
  option: TimeframeOption
  on: boolean
  onSelect: () => void
  onHold?: () => void
}) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const originRef = useRef<{ x: number; y: number } | null>(null)

  const cancel = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
    originRef.current = null
  }, [])
  useEffect(() => cancel, [cancel])

  const down = (event: ReactPointerEvent<HTMLButtonElement>) => {
    PRESS.onPointerDown(event)
    if (!onHold) return
    originRef.current = { x: event.clientX, y: event.clientY }
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      // The finger has not moved, so the tick is the only thing that can say
      // it worked before the cell does.
      haptic('impact')
      onHold()
    }, LONG_PRESS_MS)
  }
  const move = (event: ReactPointerEvent) => {
    const origin = originRef.current
    if (!origin) return
    if (
      Math.abs(event.clientX - origin.x) > PRESS_SLOP_PX ||
      Math.abs(event.clientY - origin.y) > PRESS_SLOP_PX
    ) {
      cancel()
    }
  }
  const up = (event: ReactPointerEvent<HTMLButtonElement>) => {
    PRESS.onPointerUp(event)
    cancel()
  }

  return (
    <button
      aria-pressed={on}
      className="pl-press"
      onClick={onSelect}
      onContextMenu={(event) => event.preventDefault()}
      onPointerCancel={up}
      onPointerDown={down}
      onPointerLeave={up}
      onPointerMove={move}
      onPointerUp={up}
      type="button"
    >
      {option.short}
    </button>
  )
})
