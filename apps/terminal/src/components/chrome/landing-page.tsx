// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A whole page that says one thing: where another site sends you back to.
 *
 * These tabs may open in a browser that knows nothing of Pairlens, so they
 * stand alone. No rail, no store, no plugin: a colour, a big line, what to do
 * next.
 */
import { Button } from '@pairlens/ui/components/ui/button'
import { cn } from '@pairlens/ui/lib/utils'
import type { ComponentProps, ReactNode } from 'react'

import { EntryMark } from '@/components/entry/entry-mark'

const GROUND = {
  iris: 'bg-field-iris',
  gold: 'bg-field-gold',
  cream: 'bg-cream',
}

export function LandingPage({
  ground,
  picture,
  title,
  children,
  className,
  ...props
}: Omit<ComponentProps<'main'>, 'title'> & {
  ground: keyof typeof GROUND
  /** What stands over the line. */
  picture?: ReactNode
  title: ReactNode
}) {
  return (
    <main
      className={cn(
        'text-ink flex min-h-svh flex-col items-start p-6 transition-colors duration-500 sm:p-10',
        GROUND[ground],
        className,
      )}
      {...props}
    >
      <EntryMark />
      <div className="mt-auto flex w-full max-w-[860px] flex-col items-start pt-16">
        {picture}
        <h1 className="font-display ease-arrive mt-7 -ml-[0.04em] text-[clamp(44px,8.4vw,112px)] leading-[0.9] font-bold tracking-[-0.065em] text-balance transition-[translate,opacity] duration-500 starting:translate-y-6 starting:opacity-0">
          {title}
        </h1>
        {children}
      </div>
    </main>
  )
}

export function LandingText({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p
      className={cn(
        'mt-5 max-w-[34em] text-[15px] leading-relaxed font-medium sm:text-[17px]',
        className,
      )}
      {...props}
    />
  )
}

export function LandingButton({
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      nativeButton={false}
      className={cn(
        'bg-ink text-cream hover:bg-ink/90 mt-8 h-[54px] rounded-[16px] px-6 text-[17px] [&_svg]:size-5',
        className,
      )}
      {...props}
    />
  )
}
