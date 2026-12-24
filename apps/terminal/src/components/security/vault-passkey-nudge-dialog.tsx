// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
'use client'

import * as React from 'react'
import { FingerprintPattern } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'

import { VaultEnrollmentDialog } from './vault-enrollment-dialog'
import { track } from '@/lib/analytics-events'

/**
 * Offered once, at the moment it becomes worth something: a venue was just
 * connected whose MARKET DATA needs the vault open, so from here on every
 * reload of a browser tab costs a password before the chart will draw.
 *
 * A passkey is the one protector that answers the screen lock and the vault in
 * a single gesture, so this is not a security upsell — the vault is already
 * protected by whatever started it. It is the difference between typing a
 * password to look at a price and touching a sensor. Which is why it is asked
 * HERE and not in Settings: the cost has just been created, and nobody goes
 * looking through Settings for a friction they have not met yet.
 *
 * Dismissal is honest. "Not now" is a real answer, the nudge does not return
 * for the same vault, and Settings → Security carries the same row forever.
 *
 * The desktop app never sees this: `tauri://localhost` is not a WebAuthn
 * origin, so the probe that gates this reports no passkey support there, and
 * desktop keys live in the OS keychain rather than the vault anyway.
 */
export function VaultPasskeyNudgeDialog({
  open,
  onOpenChange,
  venueLabel,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The venue whose connection prompted this, named in the copy. */
  venueLabel: string
}) {
  const { t } = useTranslation()
  const [enrollOpen, setEnrollOpen] = React.useState(false)

  return (
    <>
      <Dialog open={open && !enrollOpen} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="block rounded-[24px] bg-field-iris p-6 text-ink sm:max-w-[460px]"
        >
          <FingerprintPattern className="size-12" aria-hidden />
          <DialogTitle className="mt-7 text-[36px] leading-[0.92] font-bold tracking-[-0.06em] text-balance">
            {t('security.vault.passkeyNudgeTitle')}
          </DialogTitle>
          <DialogDescription className="mt-3 text-[15px] leading-[1.42] font-medium text-ink">
            {t('security.vault.passkeyNudgeBody', { venue: venueLabel })}
          </DialogDescription>

          <div className="mt-6 flex flex-wrap gap-1.5">
            <Button
              className="h-[46px] rounded-[13px] bg-ink px-[18px] text-[15px] text-cream hover:bg-ink/90"
              onClick={() => {
                track('security_passkey_nudge', { action: 'accepted' })
                setEnrollOpen(true)
              }}
            >
              {t('security.vault.passkeyNudgeAction')}
            </Button>
            <Button
              variant="ghost"
              className="h-[46px] rounded-[13px] px-[18px] text-[15px] text-ink hover:bg-ink/10 hover:text-ink"
              onClick={() => {
                track('security_passkey_nudge', { action: 'dismissed' })
                onOpenChange(false)
              }}
            >
              {t('security.vault.passkeyNudgeDismiss')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* The real flow, unchanged: adding a protector means proving one, and
          this dialog already owns that step. Duplicating it here to save a
          click is how the two copies drift. The offer counts as open until it
          is done: whoever mounts this may leave the page when it closes. */}
      <VaultEnrollmentDialog
        open={open && enrollOpen}
        onOpenChange={(next) => {
          setEnrollOpen(next)
          if (!next) onOpenChange(false)
        }}
      />
    </>
  )
}
