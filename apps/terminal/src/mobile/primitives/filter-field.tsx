// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A line to type in that narrows the list under it. */
import { useRef } from 'react'
import { Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { PRESS } from './press'
import type { Ref } from 'react'

export function FilterField({
  value,
  onChange,
  label,
  capitals = false,
  inputRef,
  className,
}: {
  value: string
  onChange: (value: string) => void
  /** Read out, and what an empty field says. */
  label: string
  /** Tickers: the keyboard opens in capitals. */
  capitals?: boolean
  inputRef?: Ref<HTMLInputElement>
  className?: string
}) {
  const { t } = useTranslation()
  const rootRef = useRef<HTMLDivElement>(null)
  return (
    <div
      className={cn(
        'flex h-[52px] shrink-0 items-center gap-2.5 rounded-2xl bg-card pr-1 pl-4 text-quiet',
        className,
      )}
      onClick={() => rootRef.current?.querySelector('input')?.focus()}
      ref={rootRef}
    >
      <Search aria-hidden className="size-[19px] shrink-0" />
      <input
        aria-label={label}
        autoCapitalize={capitals ? 'characters' : 'none'}
        autoComplete="off"
        autoCorrect="off"
        className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-foreground outline-none placeholder:text-quiet"
        enterKeyHint="search"
        onChange={(event) => onChange(event.target.value)}
        placeholder={label}
        ref={inputRef}
        spellCheck={false}
        value={value}
      />
      {value ? (
        <button
          aria-label={t('common.clear')}
          className="pl-press-soft flex size-11 shrink-0 items-center justify-center rounded-xl"
          onClick={() => onChange('')}
          type="button"
          {...PRESS}
        >
          <X className="size-5" />
        </button>
      ) : null}
    </div>
  )
}
