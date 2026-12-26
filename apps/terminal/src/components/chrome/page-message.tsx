// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What stands where a page would be when it cannot be shown: what happened, in
 * one large sentence, and the way out under it.
 *
 * The same cream block as the page that catches a crash (`route-error.tsx`):
 * nothing here moves money, and everything on it waits for you.
 */
import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import type { ComponentProps, ReactNode } from 'react'

import { PAGE_FRAME } from '@/components/chrome/page-chrome'

export function MessageCard({
  title,
  body,
  children,
  more,
  className,
}: {
  title: string
  body?: ReactNode
  /** `MessageAction`s, the main one first. */
  children?: ReactNode
  /** Under the buttons. */
  more?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'bg-solid text-solid-foreground w-full max-w-[560px] rounded-[24px] p-6 sm:p-7',
        className,
      )}
      role="status"
    >
      <h1 className="font-display text-[clamp(32px,5vw,44px)] leading-[0.94] font-bold tracking-[-0.06em] text-balance">
        {title}
      </h1>
      {body ? (
        <p className="mt-4 text-[15px] leading-relaxed text-pretty">{body}</p>
      ) : null}
      {children ? (
        <div className="mt-6 flex flex-wrap items-center gap-2">{children}</div>
      ) : null}
      {more}
    </div>
  )
}

/** The way out. `quiet` for a second one beside it. */
export function MessageAction({
  quiet = false,
  className,
  ...props
}: ComponentProps<typeof Button> & { quiet?: boolean }) {
  return (
    <Button
      {...props}
      className={cn(
        'h-[46px] rounded-[13px] px-[18px] text-[15px]',
        quiet
          ? 'text-solid-foreground hover:bg-solid-foreground/10 hover:text-solid-foreground'
          : 'bg-solid-foreground text-solid hover:bg-solid-foreground/90',
        className,
      )}
      variant={quiet ? 'ghost' : 'default'}
    />
  )
}

/** The card alone on a page of the terminal, beside the rail. */
export function PageMessage(props: ComponentProps<typeof MessageCard>) {
  return (
    <main className={PAGE_FRAME}>
      <div className="flex flex-1 items-center justify-center p-6">
        <MessageCard {...props} />
      </div>
    </main>
  )
}
