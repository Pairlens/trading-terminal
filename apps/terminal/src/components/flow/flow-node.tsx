// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A step on the canvas, and what it can hold: one large number you drag, a
 * share as a bar, a word that opens a list, a row of choices.
 *
 * Every control in here takes `STEP_CONTROL`, so using it never moves the step,
 * pans the canvas or reaches the canvas's own keys.
 */
import { Handle, Position, useNodeConnections } from '@xyflow/react'
import { ChevronDown, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'

import { Switch } from '@pairlens/ui/components/ui/switch'

import { useFlowActions } from './flow-editor'
import type { NodeProps } from '@xyflow/react'
import type { ReactNode } from 'react'
import type { ScrubOptions } from '@/components/chrome/use-scrub'
import type { StepTone } from '@/lib/steps/step-look'
import { useScrub } from '@/components/chrome/use-scrub'
import { readNumber } from '@/lib/read-number'
import { stepTypeLabelById } from '@/lib/registry-labels'
import { STEP_WIDTH } from '@/lib/steps/graph-place'
import { stepLook } from '@/lib/steps/step-look'

export const STEP_CONTROL = 'nodrag nopan nokey'
const FOCUS =
  'outline-hidden focus-visible:ring-2 focus-visible:ring-current focus-visible:ring-offset-0'
/** A dent in the step, whatever colour the step is. */
const DENT = 'bg-[color-mix(in_oklab,currentColor_17%,transparent)]'

const TONE: Record<StepTone, string> = {
  start: 'text-ink [--node:var(--section)]',
  gain: 'text-money-ink [--node:var(--up-fill)]',
  loss: 'text-money-ink [--node:var(--down-fill)]',
  decide: 'text-solid-foreground [--node:var(--solid)]',
  do: 'text-foreground [--node:var(--raised)]',
}

function Port({
  side,
  id,
  at,
}: {
  side: 'in' | 'out'
  id?: string
  /** How far along the edge, in percent. */
  at: number
}) {
  const type = side === 'in' ? 'target' : 'source'
  const plugged =
    useNodeConnections({ handleType: type, handleId: id }).length > 0
  return (
    <Handle
      type={type}
      id={id}
      position={side === 'in' ? Position.Top : Position.Bottom}
      data-plugged={plugged || undefined}
      className="flow-port"
      style={{ left: `${at}%` }}
    />
  )
}

export type FlowOutput = { id: string; label?: string }

export function FlowNode({
  node,
  outputs,
  children,
}: {
  node: Pick<NodeProps, 'id' | 'type' | 'selected'>
  /** The ways out, when they are more or other than the step type's own. */
  outputs?: Array<FlowOutput>
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const { rules, remove } = useFlowActions()
  const definition = rules.define(node.type)
  const { icon: Icon, tone } = stepLook(node.type, definition)
  const name = stepTypeLabelById(t, rules.scope, node.type, definition?.label)
  const ways: Array<FlowOutput> = outputs ?? definition?.handles.outputs ?? []
  const fixed = rules.isFixed({
    id: node.id,
    type: node.type,
    position: { x: 0, y: 0 },
    data: {},
  })

  return (
    <div className="group/step relative" style={{ width: STEP_WIDTH }}>
      {(definition?.handles.inputs.length ?? 1) > 0 ? (
        <Port side="in" at={50} />
      ) : null}
      <div
        className={cn(
          'flow-step rounded-[18px] bg-(--node) px-4 pt-3.5 pb-4 text-[13px] leading-[1.35] outline-offset-3 transition-[outline-color] select-none',
          TONE[tone],
          node.selected
            ? 'outline-3 outline-foreground'
            : 'outline-3 outline-transparent',
        )}
      >
        <div className="flex h-[22px] items-center gap-2 text-[14.5px] font-semibold">
          <Icon
            aria-hidden
            className="size-[18px] shrink-0"
            strokeWidth={2.25}
          />
          <span className="min-w-0 truncate">{name}</span>
          {fixed ? null : (
            <button
              type="button"
              aria-label={t('flow.deleteStep')}
              title={t('flow.deleteStep')}
              onClick={() => remove([node.id], [])}
              className={cn(
                STEP_CONTROL,
                FOCUS,
                'ml-auto flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-0 transition-opacity group-hover/step:opacity-100 hover:bg-current/15 focus-visible:opacity-100',
              )}
            >
              <X className="size-4" strokeWidth={2.5} />
            </button>
          )}
        </div>
        {children}
        {ways.some((way) => way.label) ? (
          <div className="relative -mb-1.5 mt-3 h-4 text-[12.5px] font-semibold">
            {ways.map((way, index) => (
              <span
                key={way.id}
                className="absolute -translate-x-1/2 whitespace-nowrap"
                // The words stand over the ends, which are placed along the
                // whole step and not along its padding.
                style={{
                  left: `calc(${portAt(index, ways.length)}% * ${STEP_WIDTH / (STEP_WIDTH - 32)} - 16px)`,
                }}
              >
                {way.label}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      {ways.map((way, index) => (
        <Port
          key={way.id}
          side="out"
          // A single way out has never carried a name in saved graphs.
          id={ways.length > 1 ? way.id : undefined}
          at={portAt(index, ways.length)}
        />
      ))}
    </div>
  )
}

const portAt = (index: number, of: number) =>
  Math.round(((index + 1) / (of + 1)) * 1000) / 10

/** Under the name of a step, or under its number. */
export function NodeNote({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('mt-1 text-pretty opacity-80', className)}>
      {children}
    </div>
  )
}

/**
 * What one drag of a control has to do: remember the flow once, then write
 * every value it passes.
 */
export function useNodeData(id: string) {
  const { remember, write, change } = useFlowActions()
  return {
    onStart: remember,
    write: (data: Record<string, unknown>) => write(id, data),
    change: (data: Record<string, unknown>) => change(id, data),
  }
}

/** The number a step is about. */
export function NodeNumber({
  half = false,
  ...scrub
}: ScrubOptions & {
  /** One of two next to each other. */
  half?: boolean
}) {
  const { t } = useTranslation()
  const { typing, handle, field } = useScrub({ pixels: 9, ...scrub })
  const { text } = scrub
  const size = cn(
    'block w-full truncate font-display font-bold tracking-[-0.06em] tabular-nums',
    half
      ? 'text-[46px] leading-[50px]'
      : text.length > 8
        ? 'text-[32px] leading-[46px]'
        : text.length > 5
          ? 'text-[44px] leading-[52px]'
          : 'text-[58px] leading-[56px]',
  )
  return (
    <div
      {...handle}
      title={t('flow.dragToChange')}
      className={cn(
        STEP_CONTROL,
        FOCUS,
        'mt-1.5 cursor-ew-resize touch-none rounded-lg',
        half && 'w-14',
      )}
    >
      {typing ? (
        <input
          {...field}
          className={cn(size, 'bg-transparent outline-hidden')}
        />
      ) : (
        <b className={size}>{text}</b>
      )}
    </div>
  )
}

/** How much of the position, from 1 to 100%. */
export function NodeShare({
  name,
  label,
  value,
  onStart,
  onChange,
}: {
  /** In front of the number: "Close". */
  name: ReactNode
  label: string
  value: number
  onStart: () => void
  onChange: (value: number) => void
}) {
  const { typing, handle, field } = useScrub({
    label,
    value,
    text: `${Number(value.toFixed(2))}%`,
    read: readNumber,
    kind: 'float',
    min: 1,
    max: 100,
    step: 1,
    // One percent is a hundredth of the bar as it stands on the screen.
    pixels: (element) =>
      Math.max(0.5, element.getBoundingClientRect().width / 100),
    onStart,
    onChange,
  })
  return (
    <div className="mt-3 font-semibold">
      <div className="flex items-center justify-between gap-2">
        {name}
        {typing ? (
          <input
            {...field}
            className={cn(
              STEP_CONTROL,
              'w-16 bg-transparent text-right outline-hidden',
            )}
          />
        ) : (
          <span className="tabular-nums">{Number(value.toFixed(2))}%</span>
        )}
      </div>
      <div
        {...handle}
        className={cn(
          STEP_CONTROL,
          FOCUS,
          'mt-0.5 cursor-ew-resize touch-none rounded-[5px] py-1.5',
        )}
      >
        <span className={cn('block h-3.5 overflow-hidden rounded-[5px]', DENT)}>
          <span
            className="block h-full rounded-[5px] bg-current"
            style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
          />
        </span>
      </div>
    </div>
  )
}

/** A number inside a line of text: an amount, a price. */
export function NodeFigure({
  className,
  ...scrub
}: ScrubOptions & { className?: string }) {
  const { t } = useTranslation()
  const { typing, handle, field } = useScrub(scrub)
  return (
    <span
      {...handle}
      title={t('flow.dragToChange')}
      className={cn(
        STEP_CONTROL,
        FOCUS,
        DENT,
        'inline-flex h-6 min-w-0 cursor-ew-resize touch-none items-center rounded-[7px] px-1.5 font-semibold tabular-nums',
        className,
      )}
    >
      {typing ? (
        <input {...field} className="w-20 bg-transparent outline-hidden" />
      ) : (
        scrub.text
      )}
    </span>
  )
}

export type NodeChoice<T extends string> = {
  value: T
  label: string
  /** As it reads in the step, when that is shorter than in the list. */
  short?: string
  hint?: string
}

/** A word that opens its list. */
export function NodeWord<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string
  value: T
  options: ReadonlyArray<NodeChoice<T>>
  onChange: (value: T) => void
  className?: string
}) {
  const current = options.find((option) => option.value === value) ?? options[0]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`${label}: ${current.short ?? current.label}`}
            className={cn(
              STEP_CONTROL,
              FOCUS,
              'group/word -ml-1.5 inline-flex h-6 max-w-[calc(100%+6px)] cursor-pointer items-center gap-1 rounded-[7px] px-1.5 font-medium hover:bg-current/15 data-popup-open:bg-current/15',
              className,
            )}
          />
        }
      >
        <span className="truncate">{current.short ?? current.label}</span>
        <ChevronDown
          aria-hidden
          className="size-3.5 shrink-0 opacity-70 transition-transform group-data-popup-open/word:rotate-180"
          strokeWidth={2.5}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-56">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => next !== value && onChange(next as T)}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem
              key={option.value}
              value={option.value}
              closeOnClick
            >
              <span className="flex min-w-0 flex-col">
                <span>{option.label}</span>
                {option.hint ? (
                  <span className="text-xs text-muted-foreground">
                    {option.hint}
                  </span>
                ) : null}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** A few choices side by side. */
export function NodeTrack<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: ReadonlyArray<NodeChoice<T>>
  onChange: (value: T) => void
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('-mx-1.5 mt-3 flex gap-px rounded-[11px] p-[3px]', DENT)}
    >
      {options.map((option) => {
        const on = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            title={option.hint}
            onClick={() => on || onChange(option.value)}
            className={cn(
              STEP_CONTROL,
              FOCUS,
              'h-7 min-w-0 flex-auto cursor-pointer truncate rounded-[8px] px-1 text-[13px] font-semibold transition-colors',
              on ? 'bg-current' : 'hover:bg-current/12',
            )}
          >
            {/* Picked, it takes the step's two colours the other way round. */}
            <span className={cn(on && 'text-(--node)')}>{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/** On or off, with its name in front. */
export function NodeSwitch({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label
      className={cn(
        STEP_CONTROL,
        'mt-2 flex h-6 cursor-pointer items-center justify-between gap-2',
      )}
    >
      <span className="min-w-0 truncate opacity-80">{label}</span>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        className="data-checked:bg-(--section)"
      />
    </label>
  )
}

/** Something to type: an address, a chat id. */
export function NodeText({
  label,
  value,
  placeholder,
  onCommit,
}: {
  label: string
  value: string
  placeholder?: string
  onCommit: (value: string) => void
}) {
  return (
    <input
      key={value}
      aria-label={label}
      defaultValue={value}
      placeholder={placeholder}
      autoComplete="off"
      spellCheck={false}
      onBlur={(event) => {
        const next = event.target.value.trim()
        if (next !== value) onCommit(next)
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') {
          event.currentTarget.value = value
          event.currentTarget.blur()
        }
      }}
      className={cn(
        STEP_CONTROL,
        FOCUS,
        DENT,
        'mt-2.5 block h-8 w-full rounded-[9px] px-2.5 text-[13px] font-medium placeholder:text-current placeholder:opacity-55',
      )}
    />
  )
}
