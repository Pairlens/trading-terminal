// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
'use client'

import * as React from 'react'
import { FingerprintPattern } from 'lucide-react'

import { cn } from '@pairlens/ui'

import { redrawWhileReading } from '@/lib/motion/redraw'

/**
 * The way in that is not a password: a passkey, a finger, a face. It comes
 * first wherever it exists, and its fingerprint is drawn again and again while
 * the device reads.
 */
export function DoorButton({
  reading,
  disabled,
  onClick,
  children,
  className,
  ref,
}: {
  reading: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
  className?: string
  ref?: React.Ref<HTMLButtonElement>
}) {
  const icon = React.useRef<SVGSVGElement>(null)
  React.useEffect(
    () => (reading ? redrawWhileReading(icon.current) : undefined),
    [reading],
  )
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled}
      aria-busy={reading}
      onClick={onClick}
      className={cn(
        'flex h-14 w-full cursor-pointer items-center justify-center gap-3 rounded-2xl bg-field-gold px-4 font-display text-[18px] leading-none font-semibold tracking-[-0.04em] text-ink transition-transform outline-none focus-visible:ring-3 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-[3px] disabled:cursor-default [&>svg]:size-6',
        disabled && !reading && 'bg-well text-quiet',
        className,
      )}
    >
      <FingerprintPattern ref={icon} className="overflow-visible" aria-hidden />
      {children}
    </button>
  )
}
