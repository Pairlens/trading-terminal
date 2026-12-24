// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A script's own inputs, one tile each: the number big enough to read across
 * the desk, its name under it. Press a tile to type, use the arrow keys to
 * step.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@pairlens/ui/components/ui/select'
import { Switch } from '@pairlens/ui/components/ui/switch'

import type { PreviewParams } from './preview-params'
import type {
  CustomIndicatorInputSpec,
  CustomIndicatorMeta,
} from '@pairlens/shared/plugin-types'
import { inputLabel } from '@/lib/indicators/input-label'

const SOURCES = ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4']

const TILE =
  'relative block min-w-0 rounded-[11px] bg-well px-[11px] pt-[9px] pb-2.5 has-focus-visible:ring-2 has-focus-visible:ring-foreground'
const NAME = 'mt-1 block truncate text-xs leading-tight text-muted-foreground'

export function ParamTiles({
  meta,
  params,
  className,
  onChange,
}: {
  meta: CustomIndicatorMeta
  params: PreviewParams
  className?: string
  onChange: (params: PreviewParams) => void
}) {
  const { t } = useTranslation()
  if (meta.inputs.length === 0) return null
  const changed = meta.inputs.some(
    (input) => params[input.key] !== input.default,
  )
  return (
    <div className={className}>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1.5">
        {meta.inputs.map((input) => (
          <Tile
            key={input.key}
            input={input}
            value={params[input.key] ?? input.default}
            onChange={(value) => onChange({ ...params, [input.key]: value })}
          />
        ))}
      </div>
      {changed ? (
        <button
          type="button"
          onClick={() =>
            onChange(
              Object.fromEntries(
                meta.inputs.map((input) => [input.key, input.default]),
              ),
            )
          }
          className="mt-2 cursor-pointer rounded-pick text-[13px] font-semibold outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('indicatorsPage.paramsReset')}
        </button>
      ) : null}
    </div>
  )
}

function Tile({
  input,
  value,
  onChange,
}: {
  input: CustomIndicatorInputSpec
  value: number | boolean | string
  onChange: (value: number | boolean | string) => void
}) {
  const label = inputLabel(input)
  if (input.kind === 'bool') {
    return (
      <label className={cn(TILE, 'cursor-pointer')}>
        <span className="flex h-[27px] items-center">
          <Switch
            size="sm"
            checked={value === true}
            onCheckedChange={(next) => onChange(next)}
            aria-label={label}
          />
        </span>
        <span className={NAME}>{label}</span>
      </label>
    )
  }
  if (input.kind === 'choice' || input.kind === 'source') {
    const options = (input.kind === 'choice' ? input.options : SOURCES).map(
      (option) => ({ value: option, label: option }),
    )
    return (
      <label className={cn(TILE, 'col-span-2')}>
        <Select
          items={options}
          value={String(value)}
          onValueChange={(next) => next && onChange(next)}
        >
          <SelectTrigger
            aria-label={label}
            className="h-[27px] w-full border-0 bg-transparent p-0 font-display text-lg font-semibold tracking-[-0.03em] focus-visible:ring-0"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className={NAME}>{label}</span>
      </label>
    )
  }
  return <NumberTile input={input} value={Number(value)} onChange={onChange} />
}

type NumberInput = Extract<CustomIndicatorInputSpec, { kind: 'int' | 'float' }>

/** What was typed as this input takes it, or null when it is no number. */
export function readParam(input: NumberInput, text: string): number | null {
  const typed = Number(text.trim().replace(',', '.'))
  if (text.trim() === '' || !Number.isFinite(typed)) return null
  const inside = Math.min(
    input.max ?? Infinity,
    Math.max(input.min ?? -Infinity, typed),
  )
  return input.kind === 'int' ? Math.round(inside) : inside
}

function NumberTile({
  input,
  value,
  onChange,
}: {
  input: NumberInput
  value: number
  onChange: (value: number) => void
}) {
  const [typed, setTyped] = useState<string | null>(null)
  const label = inputLabel(input)
  const step = input.step ?? (input.kind === 'int' ? 1 : 0.1)
  const take = (text: string) => {
    const next = readParam(input, text)
    if (next !== null && next !== value) onChange(next)
  }
  return (
    <label className={cn(TILE, 'cursor-text')}>
      <input
        aria-label={label}
        inputMode={input.kind === 'int' ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={typed ?? String(value)}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={() => {
          if (typed !== null) take(typed)
          setTyped(null)
        }}
        onKeyDown={(event) => {
          const way = { ArrowUp: 1, ArrowDown: -1 }[event.key]
          if (way !== undefined) {
            event.preventDefault()
            const from = readParam(input, typed ?? '') ?? value
            setTyped(null)
            // Through text, so 0.1 + 0.2 stays 0.3.
            take(String(Number((from + way * step).toFixed(8))))
          } else if (event.key === 'Enter') event.currentTarget.blur()
        }}
        className={cn(
          'block w-full bg-transparent font-display leading-none font-bold tracking-[-0.05em] tabular-nums outline-hidden',
          String(value).length > 5 ? 'h-[27px] text-lg' : 'text-[27px]',
        )}
      />
      <span className={NAME} title={label}>
        {label}
      </span>
    </label>
  )
}
