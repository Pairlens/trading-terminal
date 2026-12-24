// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { cn } from '@pairlens/ui'

import type { Ref } from 'react'

/** The keyhole of the lock. It grows from its eye, so you go in through it. */
export function Keyhole({
  className,
  ref,
}: {
  className?: string
  ref?: Ref<SVGSVGElement>
}) {
  return (
    <svg
      ref={ref}
      data-keyhole=""
      viewBox="0 0 460 720"
      fill="currentColor"
      aria-hidden
      className={cn('origin-[50%_32%] text-field-gold', className)}
    >
      <path d="M230 0a218 218 0 0 1 112 405l66 283a26 26 0 0 1-25 32H77a26 26 0 0 1-25-32l66-283A218 218 0 0 1 230 0z" />
    </svg>
  )
}
