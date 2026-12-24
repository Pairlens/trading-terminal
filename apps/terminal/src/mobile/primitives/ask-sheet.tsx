// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One question before something that is hard to take back, from the bottom of
 * the screen, where the thumb is. The way out is the quiet key, last.
 */

import { cn } from '@pairlens/ui'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'
import { BigButton } from './phone-kit'
import type { ReactNode } from 'react'

export function AskSheet({
  open,
  onOpenChange,
  title,
  body,
  yes,
  no,
  onYes,
  danger = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  body: ReactNode
  yes: string
  no: string
  onYes: () => void
  /** Something is gone after a yes. */
  danger?: boolean
}) {
  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent className="top-auto bottom-[max(12px,env(safe-area-inset-bottom))] w-[calc(100%-20px)] max-w-[460px]! translate-y-0 gap-0 rounded-[28px] px-5 pt-6 pb-5 duration-300 ease-arrive data-closed:slide-out-to-bottom-8 data-closed:zoom-out-100 data-open:slide-in-from-bottom-16 data-open:zoom-in-100 motion-reduce:animate-none">
        <AlertDialogTitle className="font-display text-[38px] leading-[0.95] font-bold tracking-[-0.06em] text-balance wrap-anywhere">
          {title}
        </AlertDialogTitle>
        <AlertDialogDescription className="mt-3 text-[15.5px] leading-[1.42] font-medium text-quiet">
          {body}
        </AlertDialogDescription>
        <div className="mt-5 grid gap-2">
          <BigButton
            className={cn(danger && 'bg-down-fill text-(--money-ink)')}
            onClick={onYes}
            tone="primary"
          >
            {yes}
          </BigButton>
          <BigButton
            className="bg-[color-mix(in_oklab,var(--foreground)_13%,var(--float))]"
            onClick={() => onOpenChange(false)}
          >
            {no}
          </BigButton>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}
