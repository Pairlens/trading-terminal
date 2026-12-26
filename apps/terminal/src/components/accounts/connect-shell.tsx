// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The window an account is connected in, whatever kind it is.
 *
 * One sentence at the top says what is being connected, and finishing it is
 * the whole flow: each answer becomes a word in the colour of what it means,
 * and pressing a word goes back to change it.
 */
import { Trans } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'

import { AccountLogo } from './account-look'
import type { ReactElement, ReactNode, Ref } from 'react'
import type { AccountKind } from '@/lib/accounts/account-values'

export function ConnectWindow({
  open,
  onOpenChange,
  sentence,
  values,
  words,
  children,
  foot,
  finished,
  layerRef,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** A translation key. Its tags are the words below. */
  sentence: string
  values?: Record<string, string>
  words: Record<string, ReactElement>
  children: ReactNode
  foot?: ReactNode
  /** Covers all of it once the account is in. */
  finished?: ReactNode
  /** What flies over the window is put in here. */
  layerRef?: Ref<HTMLDivElement>
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={!finished}
        aria-describedby={undefined}
        className="flex max-h-[min(820px,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden rounded-[24px] p-0 text-base max-md:top-auto max-md:bottom-0 max-md:h-[calc(100dvh-12px)] max-md:max-h-none max-md:max-w-none max-md:translate-y-0 max-md:rounded-b-none md:max-w-[min(860px,calc(100%-2rem))]"
      >
        <DialogTitle className="shrink-0 px-5 pt-7 pr-14 font-display text-[clamp(30px,5.4vw,46px)] leading-[1.34] font-bold tracking-[-0.06em] md:px-8 md:pr-16">
          <Trans i18nKey={sentence} values={values} components={words} />
        </DialogTitle>
        <div
          inert={Boolean(finished)}
          className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-1 md:px-8"
        >
          {children}
        </div>
        {foot && (
          <div
            inert={Boolean(finished)}
            className="flex shrink-0 flex-wrap items-center gap-2 px-5 pt-5 pb-[max(20px,env(safe-area-inset-bottom))] md:px-8 md:pb-[26px]"
          >
            {foot}
          </div>
        )}
        <div
          ref={layerRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden"
        />
        {finished}
      </DialogContent>
    </Dialog>
  )
}

/** What the sentence still has to be told. */
export function SentenceGap({ children }: { children?: ReactNode }) {
  return (
    <span className="mx-[0.06em] inline-flex h-[1.3em] items-center rounded-[0.3em] bg-well px-[0.44em] pb-[0.05em] align-middle leading-none text-quiet">
      {children}
    </span>
  )
}

/** An answer. Pressing it goes back to the question. */
export function SentenceWord({
  label,
  fill,
  logo,
  onClick,
  children,
}: {
  /** What pressing it does, for a screen reader. */
  label: string
  fill: string
  logo?: { kind: AccountKind; venue: string }
  onClick?: () => void
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        'mx-[0.06em] inline-flex h-[1.3em] max-w-full animate-in cursor-pointer items-center gap-[0.22em] rounded-[0.3em] px-[0.32em] pb-[0.05em] align-middle leading-none tracking-[inherit] outline-hidden transition-[scale] duration-300 ease-knob zoom-in-80 focus-visible:ring-4 focus-visible:ring-ring active:scale-[0.97] disabled:cursor-default',
        fill,
      )}
    >
      {logo && <AccountLogo {...logo} className="mt-[0.05em] size-[0.82em]" />}
      <span className="truncate pb-[0.06em]">{children}</span>
    </button>
  )
}

/** One of two or three big answers. */
export const CHOICE =
  'group/choice flex min-h-[168px] cursor-pointer flex-col items-start justify-between gap-5 rounded-2xl px-[22px] pt-5 pb-[22px] text-left outline-hidden transition-[translate] duration-200 ease-settle hover:-translate-y-1 focus-visible:ring-4 focus-visible:ring-ring active:translate-y-0.5 disabled:pointer-events-none motion-reduce:transition-none md:min-h-[228px]'

export function ChoiceWords({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <span>
      <span className="block font-display text-[clamp(28px,4vw,40px)] leading-[0.95] font-bold tracking-[-0.06em]">
        {title}
      </span>
      <span className="mt-2 block text-[15px] leading-[1.35] font-medium">
        {children}
      </span>
    </span>
  )
}
