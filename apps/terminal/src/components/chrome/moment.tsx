// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A small window that says one thing.
 *
 * Blocked country, a session that went to sleep, the ask for a star: they all
 * interrupt, so they all have the same shape and are read in a second. One big
 * line, one short paragraph, one button that is hard to miss and one way out
 * beside it. The ground says what kind of interruption it is, and everything
 * printed on a coloured one is ink.
 */
import {
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { Button } from '@pairlens/ui/components/ui/button'
import { cn } from '@pairlens/ui/lib/utils'
import type { ComponentProps, ReactNode } from 'react'

export type MomentGround = 'float' | 'solid' | 'iris' | 'gold'

const GROUND: Record<MomentGround, string> = {
  float: '',
  solid: 'bg-solid text-solid-foreground',
  iris: 'bg-field-iris text-ink',
  gold: 'bg-field-gold text-ink',
}

/** The button that moves on, and the plain one beside it, per ground. */
const FIRST: Record<MomentGround, string> = {
  float: '',
  solid: 'bg-solid-foreground text-solid hover:bg-solid-foreground/90',
  iris: 'bg-ink text-cream hover:bg-ink/90',
  gold: 'bg-ink text-cream hover:bg-ink/90',
}
const SECOND: Record<MomentGround, string> = {
  float: '',
  solid:
    'text-solid-foreground hover:bg-solid-foreground/10 hover:text-solid-foreground',
  iris: 'text-ink hover:bg-ink/10 hover:text-ink',
  gold: 'text-ink hover:bg-ink/10 hover:text-ink',
}

const BUTTON =
  'h-[46px] rounded-[13px] px-[18px] text-[15px] [&_svg]:size-[18px]'

export function Moment({
  ground = 'float',
  className,
  children,
  ...props
}: ComponentProps<typeof DialogContent> & { ground?: MomentGround }) {
  return (
    <DialogContent
      showCloseButton={false}
      className={cn(
        'block rounded-[24px] p-6 sm:max-w-[460px]',
        GROUND[ground],
        className,
      )}
      {...props}
    >
      {children}
    </DialogContent>
  )
}

export function MomentTitle({
  className,
  ...props
}: ComponentProps<typeof DialogTitle>) {
  return (
    <DialogTitle
      className={cn(
        'text-[36px] leading-[0.92] font-bold tracking-[-0.06em] text-balance',
        className,
      )}
      {...props}
    />
  )
}

export function MomentText({
  ground = 'float',
  className,
  ...props
}: ComponentProps<typeof DialogDescription> & { ground?: MomentGround }) {
  return (
    <DialogDescription
      className={cn(
        'mt-3 text-[15px] leading-[1.42] text-pretty',
        ground !== 'float' && 'font-medium text-inherit',
        className,
      )}
      {...props}
    />
  )
}

export function MomentActions({ children }: { children: ReactNode }) {
  return <div className="mt-6 flex flex-wrap gap-1.5">{children}</div>
}

export function MomentButton({
  ground = 'float',
  second = false,
  className,
  ...props
}: ComponentProps<typeof Button> & {
  ground?: MomentGround
  /** The way out, drawn plain. */
  second?: boolean
}) {
  return (
    <Button
      type="button"
      variant={second ? 'ghost' : 'default'}
      className={cn(BUTTON, (second ? SECOND : FIRST)[ground], className)}
      {...props}
    />
  )
}
