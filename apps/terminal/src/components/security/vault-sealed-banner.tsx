// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
'use client'

import * as React from 'react'
import { LockKeyhole, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@pairlens/ui/components/ui/button'

import { VaultUnlockDialog } from './vault-unlock-dialog'
import { useVaultState } from '@/lib/security/vault/vault-session'
import { useVaultAttentionStore } from '@/stores/vault-attention-store'

/**
 * "Live bots are paused — unlock to resume."
 *
 * The whole point of parking bots instead of disabling them is that the state
 * is recoverable; the whole point of this banner is that the state is VISIBLE.
 * A parked bot nobody knows about is functionally the same as a disabled one.
 *
 * Only renders when bots are actually parked — a sealed vault with nothing
 * armed is not a problem and does not deserve a banner. Dismissible, and a
 * newly parked bot brings it back (see the store).
 */
export function VaultSealedBanner() {
  const { t } = useTranslation()
  const vault = useVaultState()
  const parked = useVaultAttentionStore((s) => s.parked)
  const dismissed = useVaultAttentionStore((s) => s.dismissed)
  const dismiss = useVaultAttentionStore((s) => s.dismiss)
  const [unlockOpen, setUnlockOpen] = React.useState(false)

  const show = vault.enrolled && !vault.unlocked && parked.length > 0
  if (!show || dismissed) return null

  return (
    <>
      <div
        role="status"
        className="mr-2.5 mb-2.5 flex shrink-0 items-center gap-3 rounded-board bg-field-orange py-2 pr-2 pl-4 text-ink"
      >
        <LockKeyhole className="size-[18px] shrink-0" aria-hidden />
        <p className="min-w-0 flex-1 text-[13.5px] leading-snug">
          <span className="font-semibold">
            {t('security.vault.sealedBanner', { count: parked.length })}
          </span>{' '}
          {t('security.vault.paperBotsRun')}
        </p>
        <Button
          className="bg-ink text-cream hover:bg-ink/90"
          onClick={() => setUnlockOpen(true)}
        >
          {t('security.vault.sealedBannerAction')}
        </Button>
        <button
          type="button"
          aria-label={t('common.dismiss', 'Dismiss')}
          className="flex size-8 cursor-pointer items-center justify-center rounded-chip outline-none hover:bg-ink/10 focus-visible:ring-2 focus-visible:ring-ink"
          onClick={dismiss}
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <VaultUnlockDialog open={unlockOpen} onOpenChange={setUnlockOpen} />
    </>
  )
}
