// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Setting an indicator up where it is drawn.
 *
 * A block in the line's own colour, hanging from its name on the chart. One
 * bar per setting: drag it, nudge it with the arrows, or just type the number.
 * Every change is on the chart at once, so there is nothing to apply, and the
 * chart stays usable while the block is open.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Popover } from '@base-ui/react/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@pairlens/ui/components/ui/select'
import { cn } from '@pairlens/ui'

import { getCatalogEntry, getIndicatorParamSpecs } from '../indicator-params'
import { fillOf, rangeOf, settle, valueAt } from './setup-value'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import type {
  IndicatorInstanceInput,
  IndicatorParams,
} from '@pairlens/fast-financial-charts/types'
import type { IndicatorParamSpec } from '../indicator-params'
import { INDICATOR_HUES } from '@/lib/indicators/indicator-hues'
import {
  customIndicatorDefaultParams,
  getIndicatorDisplayLabel,
} from '@/lib/indicators/custom-indicator-definitions'
import { isCustomIndicatorType } from '@/lib/indicators/custom-indicator-registry'

type Change = { params?: IndicatorParams; color?: string }

type IndicatorSetupProps = {
  target: IndicatorInstanceInput
  /** Its name on the chart. */
  anchor: HTMLElement | null
  onChange: (id: string, change: Change) => void
  onRemove: (id: string) => void
  onClose: () => void
}

/**
 * How often a drag reaches the chart. The engine waits 90ms before it computes,
 * and starts waiting again on every change: a change per frame would keep it
 * waiting until the hand stops. A script of the user's own runs in Python and
 * gets more room.
 */
const PACE_MS = 110
const PACE_SCRIPT_MS = 320

export function IndicatorSetup({
  target,
  anchor,
  onChange,
  onRemove,
  onClose,
}: IndicatorSetupProps) {
  const { t } = useTranslation()
  const id = target.id ?? ''
  const entry = getCatalogEntry(target.type)
  const specs = useMemo(
    () => getIndicatorParamSpecs(target.type),
    [target.type],
  )
  const defaults = useMemo(
    () => entry?.defaultParams ?? customIndicatorDefaultParams(target.type),
    [entry, target.type],
  )

  const [params, setParams] = useState<IndicatorParams>(() => ({
    ...defaults,
    ...target.params,
  }))
  const send = usePacedSend(
    useCallback(
      (next: IndicatorParams) => onChange(id, { params: next }),
      [id, onChange],
    ),
    isCustomIndicatorType(target.type) ? PACE_SCRIPT_MS : PACE_MS,
  )

  // Somebody else can change it while it is open, the assistant for one.
  const [seen, setSeen] = useState(target.params)
  if (seen !== target.params) {
    setSeen(target.params)
    if (!send.pending()) setParams({ ...defaults, ...target.params })
  }

  const put = (key: string, value: string | number | boolean) => {
    if (params[key] === value) return
    const next = { ...params, [key]: value }
    setParams(next)
    send(next)
  }

  const color = target.color ?? INDICATOR_HUES[0]
  const title = entry
    ? t(entry.labelKey)
    : getIndicatorDisplayLabel(target.type)
  const untouched = specs.every(
    (spec) => params[spec.key] === defaults[spec.key],
  )

  return (
    <Popover.Root
      open={anchor !== null}
      onOpenChange={(open, details) => {
        if (open) return
        // Looking at the chart is the point of this block, so touching the
        // chart does not put it away. Esc, its close button and its name do.
        if (
          details.reason === 'outside-press' ||
          details.reason === 'focus-out' ||
          details.reason === 'trigger-press'
        ) {
          return
        }
        // This Esc is spent. Unclaimed, the chart's own Esc hears it next and
        // leaves full screen from under the block it was meant for.
        if (details.reason === 'escape-key') details.event.preventDefault()
        onClose()
      }}
    >
      <Popover.Portal>
        <Popover.Positioner
          anchor={anchor}
          side="bottom"
          align="start"
          alignOffset={4}
          sideOffset={3}
          collisionPadding={8}
          className="isolate z-50 outline-none"
        >
          <Popover.Popup
            className="indicator-setup"
            data-wide={specs.length > 3 || undefined}
            style={{ '--line': color } as CSSProperties}
          >
            <header className="flex items-start gap-2">
              <Popover.Title className="flex-1 font-display text-[25px] leading-none font-bold tracking-[-0.05em] text-balance">
                {title}
              </Popover.Title>
              <button
                type="button"
                aria-label={t('common.done')}
                className="-mt-0.5 -mr-1 flex cursor-pointer items-center rounded-[6px] p-[3px] focus-visible:ring-2 focus-visible:ring-ink focus-visible:outline-hidden"
                onClick={onClose}
              >
                <X className="size-4" />
              </button>
            </header>

            {specs.length > 0 ? (
              <div className="indicator-setup-bars">
                {specs.map((spec) => (
                  <Setting
                    key={spec.key}
                    spec={spec}
                    value={params[spec.key]}
                    start={defaults[spec.key]}
                    onPut={(value) => put(spec.key, value)}
                  />
                ))}
              </div>
            ) : (
              <p className="mt-2.5 text-[13.5px] leading-[1.4]">
                {t('indicators.settings.noParams')}
              </p>
            )}

            <div
              role="group"
              aria-label={t('indicators.settings.color')}
              className="mt-3 flex gap-[5px] rounded-[12px] bg-ink p-[7px]"
            >
              {INDICATOR_HUES.map((hue, index) => (
                <button
                  key={hue}
                  type="button"
                  aria-label={t('indicators.settings.useColor', {
                    number: index + 1,
                  })}
                  aria-pressed={hue === color.toLowerCase()}
                  className="indicator-setup-hue"
                  style={{ backgroundColor: hue }}
                  onClick={() => onChange(id, { color: hue })}
                />
              ))}
            </div>

            <footer className="mt-2.5 flex gap-1.5 [&>button]:h-[34px] [&>button]:flex-1 [&>button]:cursor-pointer [&>button]:rounded-[10px] [&>button]:text-[13px] [&>button]:font-semibold [&>button]:whitespace-nowrap [&>button]:focus-visible:ring-2 [&>button]:focus-visible:ring-ink [&>button]:focus-visible:outline-hidden">
              {specs.length > 0 ? (
                <button
                  type="button"
                  className="bg-ink/14 transition-opacity hover:bg-ink/20 disabled:cursor-default disabled:opacity-50 disabled:hover:bg-ink/14"
                  disabled={untouched}
                  onClick={() => {
                    const next = { ...params, ...defaults }
                    setParams(next)
                    send(next)
                  }}
                >
                  {t('indicators.settings.reset')}
                </button>
              ) : null}
              <button
                type="button"
                className="bg-ink text-cream"
                onClick={() => {
                  onClose()
                  onRemove(id)
                }}
              >
                {t('indicators.settings.removeShort')}
              </button>
            </footer>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Sends the newest value at a steady pace, and never loses the last one. */
function usePacedSend(
  deliver: (params: IndicatorParams) => void,
  pace: number,
) {
  const waiting = useRef<IndicatorParams | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const deliverRef = useRef(deliver)
  useEffect(() => {
    deliverRef.current = deliver
  })
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = null
      if (waiting.current) deliverRef.current(waiting.current)
      waiting.current = null
    },
    [],
  )
  return useMemo(() => {
    const tick = () => {
      const next = waiting.current
      waiting.current = null
      if (!next) {
        timer.current = null
        return
      }
      deliverRef.current(next)
      timer.current = setTimeout(tick, pace)
    }
    return Object.assign(
      (params: IndicatorParams) => {
        waiting.current = params
        if (!timer.current) tick()
      },
      { pending: () => timer.current !== null },
    )
  }, [pace])
}

const BAR =
  'indicator-setup-bar group/bar relative flex h-[54px] items-center justify-between gap-2 overflow-hidden rounded-[12px] px-[13px] outline-none'
const BAR_LABEL =
  'relative max-w-[92px] text-[13px] leading-[1.15] font-semibold'

function Setting({
  spec,
  value,
  start,
  onPut,
}: {
  spec: IndicatorParamSpec
  value: string | number | boolean | undefined
  start: string | number | boolean | undefined
  onPut: (value: string | number | boolean) => void
}) {
  const { t } = useTranslation()
  const label = spec.label ?? t(spec.labelKey, { defaultValue: spec.key })

  if (spec.type === 'boolean') {
    const on = value === true
    return (
      <button
        type="button"
        role="switch"
        aria-checked={on}
        className={cn(BAR, 'cursor-pointer text-left')}
        onClick={() => onPut(!on)}
      >
        <i aria-hidden style={{ width: on ? '100%' : '0%' }} />
        <span className={BAR_LABEL}>{label}</span>
        <b>{on ? t('indicators.settings.on') : t('indicators.settings.off')}</b>
      </button>
    )
  }

  if (spec.type === 'select') {
    return (
      <div className={BAR}>
        <span className={BAR_LABEL}>{label}</span>
        <Select
          items={(spec.options ?? []).map((option) => ({
            value: option.value,
            label: option.label ?? t(option.labelKey),
          }))}
          value={typeof value === 'string' ? value : ''}
          onValueChange={(next) => {
            if (next !== null) onPut(next)
          }}
        >
          <SelectTrigger
            aria-label={label}
            className="h-9 border-0 bg-transparent px-1 font-display text-[19px] font-bold tracking-[-0.04em] text-ink shadow-none hover:bg-transparent focus-visible:ring-ink dark:bg-transparent [&_svg]:text-ink"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(spec.options ?? []).map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label ?? t(option.labelKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    )
  }

  return (
    <NumberBar
      spec={spec}
      label={label}
      value={typeof value === 'number' ? value : Number(value) || 0}
      start={typeof start === 'number' ? start : 0}
      onPut={onPut}
    />
  )
}

const NUDGE: Record<string, 1 | -1> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
}
/** A pause this long starts a new number instead of adding a digit. */
const TYPING_MS = 1100

function NumberBar({
  spec,
  label,
  value,
  start,
  onPut,
}: {
  spec: IndicatorParamSpec
  label: string
  value: number
  start: number
  onPut: (value: number) => void
}) {
  const range = useMemo(() => rangeOf(spec, start), [spec, start])
  const [dragging, setDragging] = useState(false)
  const typed = useRef({ text: '', at: 0 })

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    onPut(valueAt((event.clientX - box.left) / box.width, range))
  }

  const press = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const nudge = NUDGE[event.key]
    if (nudge) {
      event.preventDefault()
      const by = range.step * (event.shiftKey ? 10 : 1)
      onPut(settle(value + nudge * by, range))
      return
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      onPut(event.key === 'Home' ? range.min : range.reach)
      return
    }
    // The exact number, typed onto the bar that has the focus.
    const dot = event.key === '.' || event.key === ','
    if (!/^[0-9]$/.test(event.key) && !(dot && spec.type === 'float')) return
    event.preventDefault()
    const now = Date.now()
    const { text, at } = typed.current
    const next = (now - at < TYPING_MS ? text : '') + (dot ? '.' : event.key)
    typed.current = { text: next, at: now }
    const number = Number(next)
    // "0." is on its way to a number, and 0 may be below the limit.
    if (Number.isFinite(number) && number >= range.min) {
      onPut(settle(number, range))
    }
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={range.min}
      aria-valuemax={range.max}
      aria-valuenow={value}
      data-dragging={dragging || undefined}
      className={cn(BAR, 'cursor-ew-resize touch-none select-none')}
      onKeyDown={press}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.currentTarget.focus({ preventScroll: true })
        event.currentTarget.setPointerCapture(event.pointerId)
        setDragging(true)
        drag(event)
      }}
      onPointerMove={(event) => {
        if (dragging) drag(event)
      }}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
    >
      <i aria-hidden style={{ width: `${fillOf(value, range)}%` }} />
      <span className={BAR_LABEL}>{label}</span>
      <b>{value}</b>
    </div>
  )
}
