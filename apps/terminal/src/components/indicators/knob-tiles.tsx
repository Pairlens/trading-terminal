// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A script's numbers as tiles you drag: its inputs, and for a strategy its
 * exits and size.
 *
 * A tile whose value is written in the code edits the code. An input whose
 * default the script works out itself has no such place, so its tile only
 * changes what this preview is run with.
 */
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

import { SCRUB_NAME, SCRUB_TILE, ScrubTile } from './scrub-tile'

import type { PreviewParams } from './preview-params'
import type {
  CustomIndicatorInputSpec,
  CustomIndicatorMeta,
  CustomIndicatorStrategySpec,
} from '@pairlens/shared/plugin-types'
import type {
  KnobValue,
  ScriptKnobs,
  StrategyNumber,
} from '@/lib/indicators/script-knobs'
import { inputLabel } from '@/lib/indicators/input-label'
import {
  STRATEGY_NUMBERS,
  inputKnob,
  strategyKnob,
  strategyWithKnobs,
  writeNumber,
} from '@/lib/indicators/script-knobs'

const SOURCES = ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4']

type Change = {
  /** Write a value into the code. */
  onKnob: (id: string, value: KnobValue) => void
  /** Try a value the code has no place for. */
  onTry: (key: string, value: KnobValue) => void
  onDragged: () => void
}

/** `1,5`, `1.5`, ` 12 `. */
export function readTyped(typed: string): number | null {
  const text = typed.trim().replace(',', '.')
  const value = Number(text)
  return text === '' || !Number.isFinite(value) ? null : value
}

export function InputTiles({
  meta,
  knobs,
  params,
  small = false,
  className,
  onKnob,
  onTry,
  onDragged,
}: Change & {
  meta: CustomIndicatorMeta
  knobs: ScriptKnobs
  params: PreviewParams
  small?: boolean
  className?: string
}) {
  return (
    <div className={cn('grid gap-2', className)}>
      {meta.inputs.map((input) => (
        <InputTile
          key={input.key}
          input={input}
          knob={knobs.knobs.get(inputKnob(input.key))}
          value={params[input.key] ?? input.default}
          small={small}
          onDragged={onDragged}
          onChange={(value) => {
            const id = inputKnob(input.key)
            if (knobs.knobs.has(id)) onKnob(id, value)
            else onTry(input.key, value)
          }}
        />
      ))}
    </div>
  )
}

function InputTile({
  input,
  knob,
  value,
  small,
  onChange,
  onDragged,
}: {
  input: CustomIndicatorInputSpec
  /** Where the code says it, with the limits it has there now. */
  knob: { min?: number; max?: number; step?: number } | undefined
  value: KnobValue
  small: boolean
  onChange: (value: KnobValue) => void
  onDragged: () => void
}) {
  const label = inputLabel(input)
  if (input.kind === 'bool') {
    return (
      <label className={cn(SCRUB_TILE, 'cursor-pointer hover:bg-raised')}>
        <span className={SCRUB_NAME}>{label}</span>
        <span
          className={cn(
            'mt-[3px] flex items-center',
            small ? 'h-[28px]' : 'h-[38px]',
          )}
        >
          <Switch
            checked={value === true}
            onCheckedChange={(next) => onChange(next)}
            aria-label={label}
            className="data-checked:bg-(--section-indicators)"
          />
        </span>
      </label>
    )
  }
  if (input.kind === 'choice' || input.kind === 'source') {
    const options = (input.kind === 'choice' ? input.options : SOURCES).map(
      (option) => ({ value: option, label: option }),
    )
    return (
      <label className={cn(SCRUB_TILE, 'cursor-pointer hover:bg-raised')}>
        <span className={SCRUB_NAME}>{label}</span>
        <Select
          items={options}
          value={String(value)}
          onValueChange={(next) => next && onChange(next)}
        >
          <SelectTrigger
            aria-label={label}
            className={cn(
              'mt-[3px] w-full border-0 bg-transparent p-0 font-display font-bold tracking-[-0.045em] shadow-none focus-visible:ring-0 dark:bg-transparent dark:hover:bg-transparent',
              small
                ? 'text-xl data-[size=default]:h-[28px]'
                : 'text-[26px] data-[size=default]:h-[38px]',
            )}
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
      </label>
    )
  }
  return (
    <ScrubTile
      label={label}
      kind={input.kind}
      value={Number(value)}
      min={knob?.min ?? input.min}
      max={knob?.max ?? input.max}
      step={knob?.step ?? input.step}
      text={writeNumber(Number(value), input.kind)}
      read={readTyped}
      small={small}
      onChange={onChange}
      onDragged={onDragged}
    />
  )
}

const EXITS = [
  ['stop_loss', 'indicatorsPage.backtestExitStopLoss'],
  ['take_profit', 'indicatorsPage.backtestExitTakeProfit'],
  ['trailing_stop', 'indicatorsPage.backtestExitTrailingStop'],
  ['max_bars', 'indicatorsPage.backtestExitMaxBars'],
  ['position_size', 'indicatorsPage.positionSize'],
] as const satisfies ReadonlyArray<readonly [StrategyNumber, string]>

type Exit = (typeof EXITS)[number][0]

/** What a strategy runs with now. A missing exit is one that is off. */
export function exitValue(spec: CustomIndicatorStrategySpec, exit: Exit) {
  const value = {
    stop_loss: spec.risk?.stopLoss,
    take_profit: spec.risk?.takeProfit,
    trailing_stop: spec.risk?.trailingStop,
    max_bars: spec.risk?.maxBars,
    position_size: spec.positionSize,
  }[exit]
  return Math.max(0, value ?? 0)
}

/** `3.0%`, `0.25%`. */
export const shareText = (value: number, digits = 1): string => {
  const percent = Number((value * 100).toFixed(4))
  const most = String(percent).split('.').at(1)?.length ?? 0
  return `${percent.toFixed(Math.max(digits, most))}%`
}

const readShare = (typed: string): number | null => {
  const value = readTyped(typed.replace('%', ''))
  return value === null ? null : Number((value / 100).toFixed(8))
}

export function ExitTiles({
  meta,
  knobs,
  className,
  onKnob,
  onDragged,
}: Omit<Change, 'onTry'> & {
  meta: CustomIndicatorMeta & { strategy: CustomIndicatorStrategySpec }
  knobs: ScriptKnobs
  className?: string
}) {
  const { t } = useTranslation()
  const spec = strategyWithKnobs(meta.strategy, knobs)
  const off = (text: string) =>
    text.trim().toLowerCase() === t('indicatorsPage.off').toLowerCase()
  return (
    <div className={cn('grid grid-cols-2 gap-2', className)}>
      {EXITS.map(([exit, label]) => {
        const rule = STRATEGY_NUMBERS[exit]
        const value = exitValue(spec, exit)
        const id = strategyKnob(exit)
        const share = exit !== 'max_bars'
        return (
          <ScrubTile
            key={exit}
            label={t(label)}
            kind={rule.kind}
            value={value}
            min={rule.min}
            max={rule.max}
            step={rule.step}
            // The whole balance is all there is to put in.
            soft={exit !== 'position_size'}
            text={
              value === 0
                ? t('indicatorsPage.off')
                : share
                  ? shareText(value, exit === 'position_size' ? 0 : 1)
                  : String(value)
            }
            read={(typed) =>
              off(typed) ? 0 : share ? readShare(typed) : readTyped(typed)
            }
            small
            fixed={knobs.fixed.has(id)}
            className={exit === 'position_size' ? 'col-span-2' : undefined}
            onChange={(next) => onKnob(id, next)}
            onDragged={onDragged}
          />
        )
      })}
    </div>
  )
}
