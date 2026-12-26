// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The size in the "New bot" sentence: a share of equity, an amount of the
 * quote, or an amount of the coin. Each row keeps its number beside it, and
 * typing one picks its row.
 */
import { Popover } from '@base-ui/react/popover'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import {
  SIZING_KINDS,
  SIZING_LABEL,
  SIZING_START,
  readSize,
  sizingText,
} from './guard-bars'

import type { BotSizing } from '@pairlens/bot-engine/types'
import {
  ASK_POPUP,
  ASK_POSITIONER,
  ASK_TEXT,
  ASK_TRIGGER,
  useWordRoll,
} from '@/components/chrome/ask-word'

const SHARES = [0.1, 0.25, 0.5, 1]

export function SizeWord({
  sizing,
  pair,
  onChange,
}: {
  sizing: BotSizing
  pair: string
  onChange: (sizing: BotSizing) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const word = sizingText(sizing, pair)
  const { trigger, text } = useWordRoll(word)
  const label = t('botsPage.sizingKind')

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        ref={trigger}
        aria-label={`${label}: ${word}`}
        className={ASK_TRIGGER}
      >
        <span ref={text} className={ASK_TEXT}>
          {word}
        </span>
        <ChevronDown
          aria-hidden
          strokeWidth={2.75}
          className="mt-[0.1em] size-[0.42em] shrink-0 transition-transform duration-300 ease-settle group-data-popup-open/word:rotate-180"
        />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align="start"
          sideOffset={-1}
          collisionAvoidance={{ side: 'none', align: 'shift' }}
          className={ASK_POSITIONER}
        >
          <Popover.Popup
            aria-label={label}
            className={cn(
              ASK_POPUP,
              'grid w-[min(400px,calc(100vw-2rem))] gap-0.5',
            )}
          >
            {SIZING_KINDS.map((kind) => (
              <SizeRow
                key={kind}
                kind={kind}
                chosen={sizing.kind === kind}
                value={sizing.kind === kind ? sizing.value : SIZING_START[kind]}
                pair={pair}
                onChange={onChange}
                onDone={() => setOpen(false)}
              />
            ))}
            <div className="grid grid-cols-4 gap-1 px-1.5 pt-1 pb-1.5">
              {SHARES.map((share) => (
                <button
                  key={share}
                  type="button"
                  onClick={() => {
                    onChange({ kind: 'percent-equity', value: share })
                    setOpen(false)
                  }}
                  className="h-10 cursor-pointer rounded-chip bg-[color-mix(in_oklab,currentColor_9%,transparent)] font-display text-[17px] font-semibold tracking-[-0.03em] outline-hidden transition-colors hover:bg-[color-mix(in_oklab,currentColor_17%,transparent)] focus-visible:ring-2 focus-visible:ring-current"
                >
                  {share * 100}%
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function SizeRow({
  kind,
  chosen,
  value,
  pair,
  onChange,
  onDone,
}: {
  kind: BotSizing['kind']
  chosen: boolean
  value: number
  pair: string
  onChange: (sizing: BotSizing) => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState<string | null>(null)
  const [base, quote] = pair.split('-')
  const percent = kind === 'percent-equity'
  const shown = percent ? Math.round(value * 10_000) / 100 : value
  const take = (size: number) =>
    onChange({ kind, value: percent ? Math.min(100, size) / 100 : size })

  return (
    <label
      className={cn(
        'flex min-h-[50px] cursor-text items-center gap-3 rounded-[13px] py-1.5 pr-2 pl-3 transition-colors hover:bg-[color-mix(in_oklab,currentColor_8%,transparent)]',
        chosen && 'bg-[color-mix(in_oklab,currentColor_12%,transparent)]',
      )}
    >
      <span className="min-w-0 flex-1 font-display text-lg leading-[1.15] font-semibold tracking-[-0.035em]">
        {t(SIZING_LABEL[kind])}
      </span>
      <input
        inputMode="decimal"
        autoComplete="off"
        value={typed ?? String(shown)}
        onFocus={(event) => {
          event.currentTarget.select()
          if (!chosen) take(shown)
        }}
        onChange={(event) => {
          setTyped(event.target.value)
          const size = readSize(event.target.value)
          if (size !== null) take(size)
        }}
        onBlur={() => setTyped(null)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onDone()
        }}
        className="h-9 w-24 rounded-chip bg-[color-mix(in_oklab,currentColor_9%,transparent)] px-2.5 text-right font-display text-lg font-semibold tracking-[-0.03em] tabular-nums outline-hidden focus-visible:ring-2 focus-visible:ring-current"
      />
      <span className="w-11 truncate text-[13px] font-semibold opacity-65">
        {percent ? '%' : kind === 'fixed-quote' ? quote : base}
      </span>
    </label>
  )
}
