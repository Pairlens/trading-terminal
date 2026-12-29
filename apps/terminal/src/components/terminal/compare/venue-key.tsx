// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The way to the candles of a venue that only shows them to its customers: the
 * page that connects it, or the lock its keys are behind.
 */
import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'

import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'

export function VenueKey({
  market,
  sealed,
  className,
  children,
}: {
  market: string
  /** There are keys, and they are locked away. */
  sealed: boolean
  className: string
  children: ReactNode
}) {
  const [unlocking, setUnlocking] = useState(false)
  if (!sealed) {
    return (
      <Link className={className} search={{ connect: market }} to="/accounts">
        {children}
      </Link>
    )
  }
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => setUnlocking(true)}
      >
        {children}
      </button>
      <VaultUnlockDialog open={unlocking} onOpenChange={setUnlocking} />
    </>
  )
}
