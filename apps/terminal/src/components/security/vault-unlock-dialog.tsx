// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
'use client'

import * as React from 'react'
import { CircleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { Label } from '@pairlens/ui/components/ui/label'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { DoorButton } from './door-button'
import { useBlockedSeconds } from './use-lock-attempts'
import { SecretInput } from '@/components/chrome/secret-input'
import { shake } from '@/lib/motion/travel'
import { useVaultState } from '@/lib/security/vault/vault-session'
import { VaultProtectorError } from '@/lib/security/vault/vault-errors'
import { track } from '@/lib/analytics-events'

/**
 * Opening the vault when the screen is NOT locked.
 *
 * Two distinct states share one vocabulary: the screen lock covers the UI, the
 * vault seals the keys. A hard lock does both; unlocking the screen with the
 * shared password does both; but a vault that is sealed while the terminal is
 * perfectly usable — after a reload, or a hard lock the user dismissed — needs
 * its own small prompt rather than dropping a full-screen overlay over a
 * working terminal.
 *
 * The attempt backoff is the lock's, deliberately: one counter, one lockout.
 * The copy says so, because being told "try again in 90s" here after fumbling
 * a password at the lock screen otherwise reads as a bug.
 */
export function VaultUnlockDialog({
  open,
  onOpenChange,
  onUnlocked,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onUnlocked?: () => void
}) {
  const { t } = useTranslation()
  const vault = useVaultState()
  const [password, setPassword] = React.useState('')
  const [trying, setTrying] = React.useState<
    'password' | 'passkey' | 'biometric' | null
  >(null)
  const busy = trying !== null
  const popup = React.useRef<HTMLDivElement>(null)
  const [error, setError] = React.useState<string | null>(null)
  const blockedSeconds = useBlockedSeconds()

  React.useEffect(() => {
    if (!open) {
      setPassword('')
      setError(null)
      setTrying(null)
    }
  }, [open])

  const describe = (
    err: unknown,
    kind: 'password' | 'passkey' | 'biometric',
  ): string => {
    if (err instanceof VaultProtectorError) {
      switch (err.kind) {
        case 'wrong-password':
          return t('security.lock.wrongPassword')
        case 'cancelled':
          // Both prompts cancel the same way; only the caller knows which one
          // the user actually dismissed, and naming the wrong one reads as a
          // bug in a dialog that is already asking for trust.
          return kind === 'biometric'
            ? t('security.vault.biometricCancelled')
            : t('security.vault.passkeyCancelled')
        case 'no-match':
          return t('security.vault.passkeyNoMatch')
        case 'prf-unsupported':
          return t('security.vault.passkeyUnsupportedHint')
        case 'invalidated':
          // Not "wrong" and not "try again": nothing the user does at this
          // prompt will ever open it, so the copy has to point at Settings.
          return t('security.vault.biometricInvalidated')
        default:
          return err.message
      }
    }
    return err instanceof Error ? err.message : String(err)
  }

  const run = async (kind: 'password' | 'passkey' | 'biometric') => {
    if (busy) return
    setTrying(kind)
    setError(null)
    try {
      const { unlockVault } =
        await import('@/lib/security/vault/vault-protectors')
      await unlockVault(
        kind === 'password'
          ? { kind: 'password', password }
          : kind === 'biometric'
            ? {
                kind: 'biometric',
                reason: t('security.vault.biometricPromptReason'),
              }
            : { kind: 'passkey' },
      )
      track('security_vault_unlocked', { protector: kind })
      setPassword('')
      onOpenChange(false)
      onUnlocked?.()
    } catch (err) {
      setError(describe(err, kind))
      shake(popup.current)
    } finally {
      setTrying(null)
    }
  }

  // Shown on what is enrolled, not on a platform check: the record is what
  // knows whether there is a key to read, and a button offered without one is
  // a prompt that cannot appear. Closed during a lockout for the same reason
  // the password is: a penalty earned with wrong passwords must not be walked
  // around.
  const doors = [
    vault.hasBiometric &&
      (['biometric', 'security.vault.unlockWithBiometric'] as const),
    vault.hasPasskey &&
      (['passkey', 'security.vault.unlockWithPasskey'] as const),
  ].filter((door) => door !== false)
  const shut = busy || blockedSeconds > 0
  const trouble =
    blockedSeconds > 0
      ? t('security.lock.tooManyAttempts', { seconds: blockedSeconds })
      : error

  return (
    <Dialog open={open} onOpenChange={busy ? () => undefined : onOpenChange}>
      <DialogContent className="block max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[24px] p-6 sm:max-w-[440px]">
        <div ref={popup}>
          <DialogTitle className="pr-8 text-[32px] leading-[0.95] font-bold tracking-[-0.055em]">
            {t('security.vault.unlockTitle')}
          </DialogTitle>
          <DialogDescription className="mt-2.5 text-[15px] leading-snug">
            {t('security.vault.unlockSubtitle')}
          </DialogDescription>

          {doors.length > 0 && (
            <div className="mt-5 grid gap-2">
              {doors.map(([kind, label]) => (
                <DoorButton
                  key={kind}
                  reading={trying === kind}
                  disabled={shut}
                  onClick={() => void run(kind)}
                >
                  {t(label)}
                </DoorButton>
              ))}
            </div>
          )}

          {vault.hasPassword && (
            <form
              className="mt-5"
              onSubmit={(event) => {
                event.preventDefault()
                if (!shut && password) void run('password')
              }}
            >
              <Label htmlFor="pairlens-vault-unlock">
                {t(
                  doors.length > 0
                    ? 'security.lock.orPassword'
                    : 'security.lock.passwordLabel',
                )}
              </Label>
              <div className="mt-1.5 flex gap-2">
                <div className="min-w-0 flex-1">
                  <SecretInput
                    autoFocus={doors.length === 0}
                    id="pairlens-vault-unlock"
                    aria-label={t('security.lock.passwordLabel')}
                    autoComplete="current-password"
                    value={password}
                    disabled={busy}
                    onChange={(event) => {
                      setPassword(event.target.value)
                      setError(null)
                    }}
                  />
                </div>
                <Button
                  type="submit"
                  variant={doors.length > 0 ? 'secondary' : 'default'}
                  className="h-11 rounded-xl px-4 text-[15px]"
                  disabled={shut || !password}
                >
                  {trying === 'password' && <Spinner />}
                  {trying === 'password'
                    ? t('security.vault.unlocking')
                    : t('security.vault.unlockWithPassword')}
                </Button>
              </div>
            </form>
          )}

          {trouble && (
            <p
              role="status"
              className="mt-3 flex items-start gap-1.5 text-[13.5px] font-medium text-destructive"
            >
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {trouble}
            </p>
          )}
          <p className="mt-4 text-[13px] leading-snug text-muted-foreground">
            {t('settings.security.vaultSharedBackoff')}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  )
}
