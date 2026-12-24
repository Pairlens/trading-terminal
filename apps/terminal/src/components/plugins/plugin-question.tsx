// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The window every question about a plugin is asked in: who it is, what is
 * being asked, and two buttons. What weighs most on the answer (what it cannot
 * do, or what it would be able to) gets a side of its own, as big as the
 * question.
 */
import { useRef } from 'react'

import { cn } from '@pairlens/ui'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'

import { PluginMark } from './plugin-mark'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode, Ref } from 'react'
import type { ThemePreviewColors } from './plugin-mark'

const HEADLINE =
  'font-display text-[clamp(34px,4vw,50px)] leading-[0.92] font-bold tracking-[-0.06em] text-balance'

export type PluginFace = {
  id?: string
  icon?: string
  themeColors?: ThemePreviewColors
}

export function PluginQuestion({
  open,
  onRefuse,
  face,
  title,
  description,
  children,
  refuse,
  refuseDisabled,
  action,
  extra,
  error,
  aside,
  markRef,
}: {
  open: boolean
  /** Said no: the button, Escape, or a press outside. */
  onRefuse: () => void
  face?: PluginFace
  title: string
  description: string
  children?: ReactNode
  /** The words on the way out. */
  refuse: string
  refuseDisabled?: boolean
  action: ReactNode
  /** Quiet, at the far end of the buttons. */
  extra?: ReactNode
  error?: string | null
  aside?: ReactNode
  markRef?: Ref<HTMLSpanElement>
}) {
  const cancel = useRef<HTMLButtonElement>(null)
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onRefuse()
      }}
    >
      <AlertDialogContent
        // Never the button that says yes: a stray Enter must not install.
        initialFocus={cancel}
        className={cn(
          'max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] gap-0 overflow-y-auto rounded-[24px] p-0 text-left data-[size=default]:max-w-(--wide) data-[size=default]:sm:max-w-(--wide)',
          aside
            ? '[--wide:560px] min-[1000px]:grid-cols-[minmax(0,1fr)_370px] min-[1000px]:[--wide:930px]'
            : '[--wide:540px]',
        )}
      >
        <div className="flex flex-col px-8 pt-[30px] pb-[26px] max-sm:px-6">
          {face?.id ? (
            <span ref={markRef} className="mb-5 flex size-14">
              <PluginMark
                id={face.id}
                icon={face.icon}
                themeColors={face.themeColors}
                size={56}
              />
            </span>
          ) : null}
          <AlertDialogTitle className={HEADLINE}>{title}</AlertDialogTitle>
          <AlertDialogDescription className="mt-3.5 text-[14.5px] leading-[1.45] text-pretty text-muted-foreground">
            {description}
          </AlertDialogDescription>
          {children}
          <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
            {action}
            <AlertDialogCancel
              ref={cancel}
              disabled={refuseDisabled}
              className="h-11 rounded-xl px-[18px] text-[15px]"
            >
              {refuse}
            </AlertDialogCancel>
            {extra ? <div className="ml-auto">{extra}</div> : null}
          </div>
          {error ? (
            <p
              role="alert"
              className="mt-3 text-sm leading-[1.4] break-words text-destructive"
            >
              {error}
            </p>
          ) : null}
        </div>
        {aside}
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** The other side: a word as big as the question, and a line for each thing. */
export function QuestionAside({
  icon: Icon,
  title,
  items,
  note,
  className,
}: {
  icon: LucideIcon
  title: string
  items: Array<{ icon: LucideIcon; text: string }>
  note?: string
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-col justify-between gap-8 px-[30px] pt-[30px] pb-7',
        className,
      )}
    >
      <Icon className="size-14" strokeWidth={1.75} aria-hidden />
      <div>
        <h3 className={HEADLINE}>{title}</h3>
        <ul className="mt-5 grid gap-[13px]">
          {items.map(({ icon: Item, text }) => (
            <li
              key={text}
              className="grid grid-cols-[24px_minmax(0,1fr)] gap-2.5 font-display text-xl leading-[1.15] font-semibold tracking-[-0.035em]"
            >
              <Item
                className="mt-px size-[21px]"
                strokeWidth={2.5}
                aria-hidden
              />
              {text}
            </li>
          ))}
        </ul>
        {note ? (
          <p className="mt-[22px] text-[14.5px] leading-[1.4]">{note}</p>
        ) : null}
      </div>
    </div>
  )
}

/** One thing it asks for: what kind of thing, and which. */
export function QuestionRow({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon
  label: string
  children: ReactNode
}) {
  return (
    <div className="grid grid-cols-[28px_132px_minmax(0,1fr)] items-baseline gap-x-2.5 border-t border-key py-[13px] text-[15px] max-sm:grid-cols-[28px_minmax(0,1fr)]">
      <Icon
        className="size-[19px] self-center text-muted-foreground max-sm:row-span-2"
        aria-hidden
      />
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-semibold break-words">{children}</dd>
    </div>
  )
}

export const QUESTION_ACTION = 'h-11 min-w-[136px] rounded-xl px-5 text-[15px]'
