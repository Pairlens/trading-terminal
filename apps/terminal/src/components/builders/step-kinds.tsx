// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a workflow or an alert flow is made of: one tile per kind of step, in
 * the order they run.
 *
 * Never a picture of the graph. A plan of thirty steps has to stay as easy to
 * read as one of three, so a kind that repeats is a small pile, and past six
 * kinds the rest is a number.
 */
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import type { StepScope } from '@/lib/registry-labels'
import type { StepTone } from '@/lib/steps/step-look'
import { stepTypeLabelById } from '@/lib/registry-labels'
import { countKinds, stepLook } from '@/lib/steps/step-look'

/** More kinds than this end in "+N". */
const MOST = 6

/** A tile's fill and what is drawn on it. `--section` comes from the page. */
export const STEP_TONE: Record<StepTone, string> = {
  start: 'bg-(--section) text-ink [--tile:var(--section)]',
  gain: 'bg-up-fill text-money-ink [--tile:var(--up-fill)]',
  loss: 'bg-down-fill text-money-ink [--tile:var(--down-fill)]',
  decide: 'bg-solid text-solid-foreground [--tile:var(--solid)]',
  do: 'bg-key text-foreground [--tile:var(--key)]',
}

/** One step's tile. */
export function StepTile({
  type,
  definition,
  count = 1,
  size = 'md',
  title,
  className,
  style,
}: {
  type: string
  definition?: { icon?: string; category?: string }
  /** How many there are. Two show as a pile of two, more as one of three. */
  count?: number
  size?: 'sm' | 'md' | 'lg'
  title?: string
  className?: string
  style?: React.CSSProperties
}) {
  const { icon: Icon, tone } = stepLook(type, definition)
  return (
    <span
      title={title}
      style={style}
      className={cn(
        'step-tile relative flex shrink-0 items-center justify-center',
        STEP_TONE[tone],
        size === 'sm' && 'size-7 rounded-[9px] [&_svg]:size-3.5',
        size === 'md' && 'size-[50px] rounded-[15px] [&_svg]:size-[23px]',
        size === 'lg' && 'size-14 rounded-[17px] [&_svg]:size-[26px]',
        count === 2 && 'mr-[7px]',
        count > 2 && 'mr-3.5',
        className,
      )}
    >
      {count > 2 ? <i className="step-pile step-pile-far" /> : null}
      {count > 1 ? (
        <>
          <i className="step-pile" />
          <i className="absolute inset-0 rounded-[inherit] bg-(--tile)" />
        </>
      ) : null}
      <Icon className="relative" strokeWidth={2.25} />
    </span>
  )
}

export function StepKinds({
  types,
  scope,
  size = 'lg',
  className,
}: {
  /** Every step's type, in running order. */
  types: Array<string>
  scope: StepScope
  size?: 'md' | 'lg'
  className?: string
}) {
  const { t } = useTranslation()
  const kinds = countKinds(types)
  const shown = kinds.slice(0, MOST)
  const more = kinds.length - shown.length
  const name = ({ type, count }: { type: string; count: number }) => {
    const label = stepTypeLabelById(t, scope, type)
    return count > 1 ? t('builders.stepTimes', { step: label, count }) : label
  }

  return (
    <span
      role="img"
      aria-label={kinds.map(name).join(', ')}
      className={cn(
        'step-kinds flex items-center',
        size === 'lg'
          ? 'h-28 gap-[9px] px-[18px] pt-2'
          : 'h-[92px] gap-2 px-[18px] pt-3',
        className,
      )}
    >
      {shown.map((kind, i) => (
        <StepTile
          key={kind.type}
          type={kind.type}
          count={kind.count}
          size={size}
          title={name(kind)}
          style={{ '--n': i } as React.CSSProperties}
        />
      ))}
      {more > 0 ? (
        <span className="px-1 font-display text-xl leading-none font-semibold tracking-[-0.03em] text-quiet">
          +{more}
        </span>
      ) : null}
    </span>
  )
}
