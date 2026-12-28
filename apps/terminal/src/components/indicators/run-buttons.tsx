// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Run, where the eyes are. The one in the top bar is always there, and nobody
 * who opens the editor for the first time looks for it. So the chart carries
 * one while there is a reason to press it: before the first picture, and when
 * the code is not the code that drew it. Pressed, it flies up into the bar.
 */
import { Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Kbd } from '@pairlens/ui/components/ui/kbd'

import type { ReactNode, Ref } from 'react'
import { RUN_KEYS } from '@/lib/indicators/run-keys'

const ON_PRIMARY =
  'cursor-pointer bg-primary font-semibold text-primary-foreground outline-hidden transition-[filter,translate] duration-150 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card active:translate-y-0.5'

/** Before the first run: the candles wait, and this is what they wait for. */
export function FirstRun({
  pair,
  cold,
  buttonRef,
  onRun,
}: {
  pair: string
  /** Python has yet to start, which is worth a word before the wait. */
  cold: boolean
  buttonRef: Ref<HTMLButtonElement>
  onRun: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="absolute inset-0 z-[1] flex flex-col items-center justify-center gap-3 px-4 duration-500 animate-in ease-arrive fade-in-0 motion-reduce:animate-none">
      <button
        ref={buttonRef}
        type="button"
        onClick={onRun}
        className={cn(
          ON_PRIMARY,
          'flex min-h-16 max-w-full items-center gap-3.5 rounded-(--radius-callout) py-3 pr-5 pl-[18px] font-display text-[19px] leading-[1.05] tracking-[-0.045em] @min-[460px]:text-[23px]',
        )}
      >
        <Play className="size-6 shrink-0 fill-current" strokeWidth={2} />
        <span className="min-w-0 pb-0.5 text-left text-balance @min-[320px]:truncate">
          {t('indicatorsPage.runOn', { pair })}
        </span>
        <Kbd className="shrink-0 tracking-normal @max-[460px]:hidden">
          {RUN_KEYS}
        </Kbd>
      </button>
      {cold ? (
        <p className="max-w-[38ch] rounded-pick bg-card px-2.5 py-1 text-center text-[13px] leading-[1.42] text-balance text-muted-foreground">
          {t('indicatorsPage.firstRunNote')}
        </p>
      ) : null}
    </div>
  )
}

/** What a chart says about itself at its lower edge. */
export function ChartNote({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-9 z-[1] flex justify-center px-4 *:pointer-events-auto">
      {children}
    </div>
  )
}

/** The code moved on and the picture did not. */
export function RunEdited({
  label,
  buttonRef,
  onRun,
}: {
  label: string
  buttonRef: Ref<HTMLButtonElement>
  onRun: () => void
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onRun}
      className={cn(
        ON_PRIMARY,
        'flex h-9 max-w-full items-center gap-2.5 rounded-chip pr-2.5 pl-3 text-[13.5px] whitespace-nowrap duration-300 animate-in ease-drop fade-in-0 slide-in-from-bottom-3 motion-reduce:animate-none',
      )}
    >
      <Play className="size-[15px] shrink-0 fill-current" />
      <span className="truncate">{label}</span>
      <Kbd className="shrink-0 @max-[340px]:hidden">{RUN_KEYS}</Kbd>
    </button>
  )
}
