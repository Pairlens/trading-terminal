// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The pieces the connect card in the chat and the connect window share. */
import { CircleAlert } from 'lucide-react'

import { Button } from '@pairlens/ui/components/ui/button'
import { cn } from '@pairlens/ui/lib/utils'

import type { ComponentProps, ReactNode } from 'react'

/** One way to connect an AI: a thing you may already have. */
export function Door({
  logo,
  icon,
  title,
  detail,
  onClick,
  testId,
  siwc,
}: {
  logo?: string
  icon?: ReactNode
  title: string
  detail?: string
  onClick: () => void
  testId?: string
  /** OpenAI asks for its own sign-in button to be marked. */
  siwc?: boolean
}) {
  return (
    <button
      type="button"
      className="ai-door"
      data-testid={testId}
      data-oai-siwc-button={siwc ? '' : undefined}
      onClick={onClick}
    >
      <span className="ai-door-tile" aria-hidden>
        {logo ? <img src={logo} alt="" /> : icon}
      </span>
      <span className="min-w-0">
        <b>{title}</b>
        {detail ? <small>{detail}</small> : null}
      </span>
    </button>
  )
}

/** The one button of a step. */
export function Go({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      className={cn(
        'h-[52px] shrink-0 rounded-[15px] px-6 font-display text-lg font-semibold tracking-[-0.03em]',
        className,
      )}
      {...props}
    />
  )
}

/** A quiet way sideways, drawn as a link. */
export function Aside({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      variant="link"
      className={cn(
        'h-auto justify-start gap-1.5 p-0 text-left text-[13px] font-semibold whitespace-normal text-foreground underline underline-offset-4 hover:decoration-2 [&_svg]:size-3.5',
        className,
      )}
      {...props}
    />
  )
}

/** What went wrong. Red cannot be read on this ground, so it is said in bold. */
export function Problem({ children }: { children: ReactNode }) {
  return (
    <p
      className="flex items-start gap-2 text-sm leading-[1.4] font-semibold"
      role="alert"
    >
      <CircleAlert aria-hidden className="mt-px size-4.5 shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  )
}
