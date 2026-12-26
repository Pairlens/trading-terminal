// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { cn } from '@pairlens/ui/lib/utils'

import { Logo } from '@pairlens/design-system/logo'

/** The logo in the top corner of a page before the terminal. */
export function EntryMark({ className }: { className?: string }) {
  return (
    <Logo label="Pairlens" className={cn('w-[134px] shrink-0', className)} />
  )
}
