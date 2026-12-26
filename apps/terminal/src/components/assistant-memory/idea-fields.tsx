// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An idea as one sentence you can change: drag or type its two prices, pick
 * whose closes count and how long it lasts.
 */
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { parseMarketRef } from '@pairlens/shared/market-ref'

import { cn } from '@pairlens/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'
import { Switch } from '@pairlens/ui/components/ui/switch'

import { IdeaRuler } from './idea-ruler'
import type { CSSProperties } from 'react'
import type { Idea } from '@/lib/assistant-memory/memory'
import { Words, slot } from '@/components/chrome/words'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { useScrub } from '@/components/chrome/use-scrub'
import { flipIdea, priceStep } from '@/lib/assistant-memory/idea-draft'
import {
  daysAway,
  ideaLabels,
  ideaStart,
  ideaWrong,
} from '@/lib/assistant-memory/idea-words'
import { dayText } from '@/lib/format-time'
import { ideaTimeframes } from '@/lib/assistant-memory/memory'
import { useMarketData } from '@/lib/market-data-provider'
import { readAmount } from '@/lib/read-number'
import { plainNumber } from '@/lib/workflows/step-text'

const DAY_MS = 24 * 60 * 60_000
const LASTS_DAYS = [7, 14, 30, 90]

export function IdeaFields({
  idea,
  onChange,
  live,
  flipAround,
}: {
  idea: Idea
  onChange: (idea: Idea) => void
  /** Whether anybody can see it, so that the price is worth following. */
  live?: boolean
  /** The price now, where long or short is still to be picked. */
  flipAround?: number
}) {
  const { t, i18n } = useTranslation()
  const marketData = useMarketData()
  const [opened] = useState(() => Date.now())
  const { side, startsAt, wrongAt, timeframe, until } = idea
  const labels = ideaLabels(t, idea)
  const long = side === 'long'

  const market = parseMarketRef(idea.ref)?.market ?? ''
  const sizes = ideaTimeframes(marketData?.getTimeframes(market))
  const ends = LASTS_DAYS.map((days) => opened + days * DAY_MS)
  // The day it has already, unless that is one of them.
  const day = (at: number) => dayText(at, i18n.language)
  const kept = ends.find((at) => day(at) === day(until)) ?? until

  // Each stops short of the other, or it would be wrong from the start.
  const start = startsAt ? (
    <PriceWord
      label={labels.start ?? ''}
      max={long ? undefined : wrongAt - priceStep(wrongAt)}
      min={long ? wrongAt + priceStep(wrongAt) : undefined}
      onChange={(price) =>
        onChange({ ...idea, startsAt: { ...startsAt, price } })
      }
      value={startsAt.price}
    />
  ) : null
  const wrong = (
    <PriceWord
      label={labels.wrong}
      max={
        long && startsAt
          ? startsAt.price - priceStep(startsAt.price)
          : undefined
      }
      min={
        !long && startsAt
          ? startsAt.price + priceStep(startsAt.price)
          : undefined
      }
      onChange={(price) => onChange({ ...idea, wrongAt: price })}
      value={wrongAt}
    />
  )

  return (
    <>
      {flipAround === undefined ? null : (
        <div className="mt-3 -ml-1 flex gap-1" role="group">
          {(['long', 'short'] as const).map((one) => (
            <button
              aria-pressed={side === one}
              className={cn(PICK, side === one && PICK_ON)}
              key={one}
              onClick={() => {
                if (side !== one) onChange(flipIdea(idea, flipAround))
              }}
              type="button"
            >
              {one === 'long'
                ? t('assistantMemory.idea.long')
                : t('assistantMemory.idea.short')}
            </button>
          ))}
        </div>
      )}
      <h3 className="idea-sentence">
        <Words
          slots={{
            start: (
              <span className="whitespace-nowrap">
                <Words
                  slots={{ price: start }}
                  text={ideaStart(t, idea, slot('price'))}
                />
              </span>
            ),
            wrong: (
              <span className="whitespace-nowrap">
                <Words
                  slots={{ price: wrong }}
                  text={ideaWrong(t, idea, slot('price'))}
                />
              </span>
            ),
          }}
          text={t('assistantMemory.idea.both', {
            start: slot('start'),
            wrong: slot('wrong'),
          })}
        />
      </h3>
      <IdeaRuler idea={idea} live={live} />
      <p>
        <Words
          slots={{
            timeframe: (
              <PickWord
                label={t('assistantMemory.idea.candle')}
                onChange={(next) => {
                  const picked = sizes.find((size) => size === next)
                  if (picked) onChange({ ...idea, timeframe: picked })
                }}
                options={(sizes.includes(timeframe)
                  ? sizes
                  : [timeframe, ...sizes]
                ).map((size) => ({ value: size, label: size }))}
                value={timeframe}
              />
            ),
            day: (
              <PickWord
                label={t('assistantMemory.idea.until')}
                onChange={(next) => onChange({ ...idea, until: Number(next) })}
                options={(ends.includes(kept) ? ends : [kept, ...ends]).map(
                  (at) => ({
                    value: String(at),
                    label: day(at),
                    hint: daysAway(at, opened, i18n.language),
                  }),
                )}
                value={String(kept)}
              />
            ),
          }}
          text={t('assistantMemory.idea.checked', {
            timeframe: slot('timeframe'),
            day: slot('day'),
          })}
        />
      </p>
      <label className="idea-tell">
        <span>
          {startsAt
            ? t('assistantMemory.idea.tellEither')
            : t('assistantMemory.idea.tellWrong')}
        </span>
        <Switch
          checked={idea.tell}
          onCheckedChange={(tell) => onChange({ ...idea, tell })}
        />
      </label>
    </>
  )
}

/** A price in the sentence. Drag it, type it, or use the arrow keys. */
function PriceWord({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min?: number
  max?: number
  onChange: (price: number) => void
}) {
  // One step for a whole drag: past 100 it would jump under the hand.
  const [step, setStep] = useState(() => priceStep(value))
  const { typing, field, handle } = useScrub<HTMLSpanElement>({
    label,
    value,
    text: plainNumber(value),
    read: (typed) => {
      const price = readAmount(typed)
      return price && price > 0 ? price : null
    },
    min: min ?? step,
    max,
    step,
    onChange: (price, held) => {
      onChange(price)
      if (!held) setStep(priceStep(price))
    },
    onDragged: (price) => setStep(priceStep(price)),
  })
  if (typing)
    return (
      <input
        {...field}
        className="idea-word"
        style={{ '--chars': field.value.length } as CSSProperties}
      />
    )
  return (
    <span {...handle} className="idea-word">
      {plainNumber(value)}
    </span>
  )
}

/** A word in the sentence with a short list behind it. */
function PickWord({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: Array<{ value: string; label: string; hint?: string }>
  onChange: (value: string) => void
}) {
  const current = options.find((option) => option.value === value)
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        aria-label={`${label}: ${current?.label ?? ''}`}
        className="idea-word"
      >
        {current?.label}
        <ChevronDown aria-hidden className="ml-1 size-3 text-quiet" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuRadioGroup
          aria-label={label}
          onValueChange={(next: string) => onChange(next)}
          value={value}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem
              closeOnClick
              key={option.value}
              value={option.value}
            >
              {option.label}
              {option.hint ? (
                <span className="text-quiet">{option.hint}</span>
              ) : null}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
