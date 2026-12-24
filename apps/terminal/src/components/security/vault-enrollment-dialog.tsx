// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
'use client'

import * as React from 'react'
import {
  Check,
  CircleAlert,
  FingerprintPattern,
  KeyRound,
  TriangleAlert,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { Label } from '@pairlens/ui/components/ui/label'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { VaultCeiling } from './vault-ceiling'
import { useBlockedSeconds } from './use-lock-attempts'
import type { ReactNode } from 'react'
import { SecretInput } from '@/components/chrome/secret-input'
import { redrawWhileReading } from '@/lib/motion/redraw'
import { shake } from '@/lib/motion/travel'
import { useVaultState } from '@/lib/security/vault/vault-session'
import { VaultProtectorError } from '@/lib/security/vault/vault-errors'
import { MIN_PASSWORD_LENGTH } from '@/lib/security/vault/vault-policy'
import { track } from '@/lib/analytics-events'

/**
 * Steps. `authorize` is not a formality: adding a protector requires PROVING
 * an existing one, because the runtime data key is non-extractable and the raw
 * bytes have to come back out of a protector the user can still answer.
 */
type Step = 'choose' | 'password' | 'authorize'

/** Long enough to see the tick land on the way in that was just added. */
const ADDED_MS = 1100

/**
 * Setting up the credential vault.
 *
 * Two protectors can start a vault and both are real: a passkey (WebAuthn PRF —
 * Touch ID, Windows Hello, or a USB security key) and a password. The copy
 * recommends enrolling both and does not force it, because the failure mode of
 * forcing is a user who abandons setup and stores keys unprotected instead.
 *
 * A third, Touch ID on macOS, can only be ADDED to a vault that already exists.
 * That asymmetry is deliberate and lives in `createVault`: the OS invalidates
 * the key whenever the enrolled fingerprints change, so a vault with nothing
 * else in it would be one System Settings visit away from unopenable. It also
 * only appears where the probe says a prompt can actually be raised — the
 * packaged desktop app cannot use passkeys at all (`tauri://localhost` is not a
 * WebAuthn origin), which is exactly the gap it fills.
 *
 * The password is deliberately THE SAME password as the terminal lock. A
 * second secret for the same device would be remembered worse, not better, and
 * a user who confuses the two ends up in the destructive reset. So: if a lock
 * password already exists this asks for it and verifies it; if not, this
 * writes the lock verifier from the password entered here. Turning the screen
 * lock ON stays a separate decision — enrolling a vault should not start
 * covering the screen on idle without being asked.
 */
export function VaultEnrollmentDialog({
  open,
  onOpenChange,
  onEnrolled,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onEnrolled?: () => void
}) {
  const { t } = useTranslation()
  const vault = useVaultState()
  const [step, setStep] = React.useState<Step>('choose')
  const [password, setPassword] = React.useState('')
  const [confirm, setConfirm] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  /** Whose prompt the browser or the Mac is showing right now. */
  const [reading, setReading] = React.useState<'passkey' | 'biometric' | null>(
    null,
  )
  const [error, setError] = React.useState<string | null>(null)
  const [passkeySupported, setPasskeySupported] = React.useState<
    boolean | null
  >(null)
  /**
   * Null until probed. Gated on the PROBE and never on `isStandalone`: a Mac
   * mini has no sensor and Windows has no implementation, so the platform is
   * not the question — whether this machine can actually raise a prompt is.
   */
  const [biometricSupported, setBiometricSupported] = React.useState<
    boolean | null
  >(null)
  /** Null until probed. True when the terminal lock already has a password. */
  const [hasLockPassword, setHasLockPassword] = React.useState<boolean | null>(
    null,
  )
  const [migrated, setMigrated] = React.useState(0)
  /**
   * What the `authorize` step is proving a password FOR. Without this the step
   * would always enroll a passkey, and the Touch ID card would silently add
   * the wrong kind of protector.
   */
  const [pendingEnroll, setPendingEnroll] = React.useState<
    'passkey' | 'biometric'
  >('passkey')
  const blockedSeconds = useBlockedSeconds()
  const body = React.useRef<HTMLDivElement>(null)
  const leaving = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  const ways =
    Number(vault.hasPasskey) +
    Number(vault.hasPassword) +
    Number(vault.hasBiometric)

  const secureContext =
    typeof window === 'undefined' ? true : window.isSecureContext

  React.useEffect(() => {
    if (!open) {
      clearTimeout(leaving.current)
      setStep('choose')
      setPassword('')
      setConfirm('')
      setError(null)
      setBusy(false)
      setMigrated(0)
      setPendingEnroll('passkey')
      return
    }
    let cancelled = false
    void (async () => {
      const [
        { isPasskeySupported },
        { isBiometricSupported },
        { loadVerifier },
      ] = await Promise.all([
        import('@/lib/security/vault/vault-passkey'),
        import('@/lib/security/vault/vault-biometric'),
        import('@/lib/security/lock-verifier'),
      ])
      const [supported, biometric] = await Promise.all([
        isPasskeySupported(),
        isBiometricSupported(),
      ])
      let verifier = false
      try {
        verifier = (await loadVerifier()) !== null
      } catch {
        // Keychain backend trouble — treat as "no password yet" and let the
        // write below surface the real failure rather than guessing here.
      }
      if (cancelled) return
      setPasskeySupported(supported)
      setBiometricSupported(biometric)
      setHasLockPassword(verifier)
    })()
    return () => {
      cancelled = true
    }
  }, [open])

  const finish = () => {
    onOpenChange(false)
    onEnrolled?.()
  }

  /**
   * Back to the ways in, where the new one now has its tick. A vault that
   * already existed was only waiting for this, so the window leaves by itself.
   */
  const added = (wasEnrolled: boolean) => {
    setStep('choose')
    if (wasEnrolled) leaving.current = setTimeout(finish, ADDED_MS)
  }

  const refuse = (text: string) => {
    setError(text)
    shake(body.current)
  }

  const describeError = (
    err: unknown,
    kind: 'password' | 'passkey' | 'biometric' = 'passkey',
  ): string => {
    if (err instanceof VaultProtectorError) {
      if (err.kind === 'wrong-password') {
        return t('settings.security.passwordWrong')
      }
      if (err.kind === 'cancelled') {
        // Naming the prompt the user actually dismissed. Both kinds cancel
        // identically, so only the caller can tell them apart.
        return kind === 'biometric'
          ? t('security.vault.biometricCancelled')
          : t('security.vault.passkeyCancelled')
      }
      if (err.kind === 'prf-unsupported') {
        return t('security.vault.passkeyUnsupportedHint')
      }
      if (err.kind === 'no-match') return t('security.vault.passkeyNoMatch')
      if (err.kind === 'invalidated') {
        return t('security.vault.biometricInvalidated')
      }
    }
    return err instanceof Error ? err.message : String(err)
  }

  /**
   * Touch ID is only ever ADDED to an existing vault — `createVault` refuses to
   * make it the first protector, because the OS invalidates the key whenever
   * the enrolled fingerprints change and a biometric-only vault is one System
   * Settings visit away from unopenable.
   */
  const enrollBiometric = async () => {
    if (busy) return
    if (vault.hasPassword) {
      // Prove the password first — the same shape the passkey path uses, and
      // for the same reason: the runtime data key is non-extractable, so the
      // raw bytes have to come back out of a protector the user can answer.
      setError(null)
      setPassword('')
      setPendingEnroll('biometric')
      setStep('authorize')
      return
    }
    setBusy(true)
    setReading('biometric')
    setError(null)
    try {
      const { addProtector } =
        await import('@/lib/security/vault/vault-protectors')
      // A passkey-only vault: the passkey authorizes.
      await addProtector(
        { kind: 'passkey' },
        {
          kind: 'biometric',
          label: t('security.vault.biometricLabel'),
          reason: t('security.vault.biometricPromptReason'),
        },
      )
      track('security_vault_enrolled', { protector: 'biometric' })
      added(true)
    } catch (err) {
      refuse(describeError(err, 'biometric'))
    } finally {
      setBusy(false)
      setReading(null)
    }
  }

  const enrollPasskey = async () => {
    if (busy) return
    // Adding a passkey to a vault that already exists has to prove an existing
    // protector first, and the only one it can be is the password (the card
    // that got us here is hidden once a passkey is enrolled). Sending the
    // component's `password` — cleared the moment the first step finished, and
    // empty by construction when this dialog is opened from Settings — would
    // grind PBKDF2 over "" and come back "Wrong password", one shared-backoff
    // failure at a time.
    if (vault.enrolled && vault.hasPassword) {
      setError(null)
      setPassword('')
      setPendingEnroll('passkey')
      setStep('authorize')
      return
    }
    setBusy(true)
    setReading('passkey')
    setError(null)
    try {
      const { createVault, addProtector } =
        await import('@/lib/security/vault/vault-protectors')
      if (vault.enrolled) {
        // A vault with no password protector: the existing passkey authorizes.
        await addProtector(
          { kind: 'passkey' },
          { kind: 'passkey', label: t('security.vault.choosePasskey') },
        )
      } else {
        await createVault({
          kind: 'passkey',
          label: t('security.vault.choosePasskey'),
        })
      }
      track('security_vault_enrolled', { protector: 'passkey' })
      added(vault.enrolled)
    } catch (err) {
      refuse(describeError(err))
    } finally {
      setBusy(false)
      setReading(null)
    }
  }

  /** The second-protector path: prove the password, enroll what was chosen. */
  const submitAuthorize = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const { addProtector } =
        await import('@/lib/security/vault/vault-protectors')
      await addProtector(
        { kind: 'password', password },
        pendingEnroll === 'biometric'
          ? {
              kind: 'biometric',
              label: t('security.vault.biometricLabel'),
              reason: t('security.vault.biometricPromptReason'),
            }
          : { kind: 'passkey', label: t('security.vault.choosePasskey') },
      )
      track('security_vault_enrolled', { protector: pendingEnroll })
      setPassword('')
      added(true)
    } catch (err) {
      refuse(describeError(err, pendingEnroll))
    } finally {
      setBusy(false)
      setReading(null)
    }
  }

  const submitPassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    // Only validate as a NEW password when we are actually setting one. When a
    // lock password already exists we are checking it, and rejecting it for
    // being short would lock out anyone who set one under an older rule.
    if (hasLockPassword === false) {
      if (password.length < MIN_PASSWORD_LENGTH) {
        refuse(
          t('settings.security.passwordTooShort', { min: MIN_PASSWORD_LENGTH }),
        )
        return
      }
      if (password !== confirm) {
        refuse(t('settings.security.passwordMismatch'))
        return
      }
    }
    setBusy(true)
    setError(null)
    try {
      const { createVerifier, saveVerifier, verifyPassword } =
        await import('@/lib/security/lock-verifier')
      if (hasLockPassword) {
        const result = await verifyPassword(password)
        if (result === 'wrong') {
          refuse(t('settings.security.passwordWrong'))
          setBusy(false)
          return
        }
      }
      const { createVault, addProtector } =
        await import('@/lib/security/vault/vault-protectors')
      if (vault.enrolled) {
        // Adding a password to a passkey-only vault: the passkey authorizes.
        await addProtector(
          { kind: 'passkey' },
          {
            kind: 'password',
            password,
            label: t('security.vault.choosePassword'),
          },
        )
      } else {
        // `migrated` is the number of keys that were already on this device
        // and have just moved under the vault — a desktop-only quantity, and
        // zero on browser. Counting protectors here (what this used to do)
        // claimed "we moved your keys" on every fresh enrollment that moved
        // nothing.
        const created = await createVault({
          kind: 'password',
          password,
          label: t('security.vault.choosePassword'),
        })
        setMigrated(created.migrated)
      }
      // The verifier is written AFTER the protector, never before: a crash
      // between the two must not leave a password that passes the lock screen
      // and cannot open the vault.
      if (!hasLockPassword) {
        await saveVerifier(await createVerifier(password))
      }
      track('security_vault_enrolled', { protector: 'password' })
      const wasEnrolled = vault.enrolled
      setPassword('')
      setConfirm('')
      added(wasEnrolled)
    } catch (err) {
      refuse(describeError(err))
    } finally {
      setBusy(false)
      setReading(null)
    }
  }

  const checking = step === 'authorize' || hasLockPassword === true
  /** Adding to a vault means proving it, and that is a guess like any other. */
  const outOfTries = vault.enrolled && blockedSeconds > 0
  const tiles: Array<ReactNode> = []

  if (passkeySupported !== false || vault.hasPasskey) {
    tiles.push(
      <WayTile
        key="passkey"
        big
        className="bg-field-iris"
        icon={FingerprintPattern}
        title={t('security.vault.choosePasskey')}
        hint={t('security.vault.choosePasskeyHint')}
        badge={t('security.vault.recommended')}
        done={vault.hasPasskey}
        reading={reading === 'passkey'}
        disabled={busy || passkeySupported === null || outOfTries}
        onClick={() => void enrollPasskey()}
      />,
    )
  }
  // Additive only, and deliberately so: Touch ID is never the first way in
  // (createVault refuses), because macOS invalidates the key whenever the
  // enrolled fingerprints change. Gated on the probe, so a Mac with no sensor
  // and every other computer simply never see it.
  if (vault.hasBiometric || (biometricSupported === true && vault.enrolled)) {
    tiles.push(
      <WayTile
        key="biometric"
        className="bg-field-cyan"
        icon={FingerprintPattern}
        title={t('security.vault.chooseBiometric')}
        hint={t('security.vault.chooseBiometricHint')}
        done={vault.hasBiometric}
        reading={reading === 'biometric'}
        disabled={busy || outOfTries}
        onClick={() => void enrollBiometric()}
      />,
    )
  }
  tiles.push(
    <WayTile
      key="password"
      big={tiles.length === 0}
      className="bg-field-gold"
      icon={KeyRound}
      title={t('security.vault.choosePassword')}
      hint={t(
        hasLockPassword && !vault.hasPassword
          ? 'security.vault.useExistingPassword'
          : 'security.vault.choosePasswordHint',
      )}
      done={vault.hasPassword}
      disabled={busy}
      onClick={() => {
        setError(null)
        setStep('password')
      }}
    />,
  )

  const [title, text] =
    ways === 0
      ? [
          t('security.vault.enrollTitle'),
          `${t('security.vault.enrollSubtitle')} ${t('security.vault.enrollRecommendBoth')}`,
        ]
      : ways === 1
        ? [t('security.vault.secondTitle'), t('security.vault.secondSubtitle')]
        : [t('security.vault.readyTitle'), t('security.vault.readySubtitle')]

  const trouble =
    blockedSeconds > 0
      ? t('security.lock.tooManyAttempts', { seconds: blockedSeconds })
      : error

  return (
    <Dialog open={open} onOpenChange={busy ? () => undefined : onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-[24px] p-6 max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[94dvh] max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:px-4 max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))] sm:max-w-[940px] sm:p-[34px] sm:pb-[30px]">
        <DialogTitle className="pr-10 text-[42px] leading-[0.88] font-bold tracking-[-0.07em] sm:text-[66px]">
          {title}
        </DialogTitle>
        <DialogDescription className="mt-3 max-w-[680px] text-[15px] leading-[1.4] font-medium sm:min-h-[46px] sm:text-[16.5px]">
          {text}
        </DialogDescription>

        {!secureContext ? (
          <>
            <p className="mt-6 flex items-start gap-2.5 rounded-[20px] bg-caution px-5 py-4 text-[15px] leading-snug font-semibold text-background">
              <TriangleAlert className="mt-0.5 size-[18px] shrink-0" />
              {t('security.vault.insecureContext')}
            </p>
            <Button
              variant="secondary"
              size="lg"
              className="mt-5 self-start justify-self-start"
              onClick={() => onOpenChange(false)}
            >
              {t('common.cancel')}
            </Button>
          </>
        ) : (
          <>
            <div ref={body} className="mt-6">
              {step === 'choose' ? (
                <div
                  className={cn(
                    'grid gap-2.5',
                    tiles.length === 2 && 'sm:grid-cols-[1.62fr_1fr]',
                    tiles.length === 3 && 'sm:grid-cols-[1.3fr_1fr_1fr]',
                  )}
                >
                  {tiles}
                </div>
              ) : (
                <PasswordPanel
                  adding={step === 'password' ? 'password' : pendingEnroll}
                  checking={checking}
                  password={password}
                  onPassword={setPassword}
                  confirm={confirm}
                  onConfirm={setConfirm}
                  busy={busy}
                  onSubmit={
                    step === 'authorize' ? submitAuthorize : submitPassword
                  }
                />
              )}
            </div>

            {trouble && (
              <p
                role="status"
                className="mt-4 flex items-start gap-2 text-[15px] font-semibold text-destructive"
              >
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {trouble}
              </p>
            )}
            {step === 'choose' && passkeySupported === false && ways === 0 && (
              <p className="mt-4 text-[13px] text-muted-foreground">
                {t('security.vault.passkeyUnsupported')}
              </p>
            )}
            {/* Said here and not on the form that caused it: the form is
                gone the moment the vault exists. Desktop only in practice,
                because a browser never holds a key before it has a vault. */}
            {step === 'choose' && migrated > 0 && (
              <p className="mt-4 text-[13px] font-medium">
                {t('settings.security.vaultMigrated', { count: migrated })}
              </p>
            )}

            <div className="mt-[22px] flex flex-wrap items-center gap-x-5 gap-y-4">
              <WaysBar ways={ways} of={Math.max(2, tiles.length)} />
              {step === 'choose' ? (
                <Button
                  className={BIG_BUTTON}
                  disabled={busy || ways === 0}
                  onClick={finish}
                >
                  {t('security.vault.doneButton')}
                </Button>
              ) : (
                <div className="flex gap-2 max-sm:w-full">
                  <Button
                    variant="secondary"
                    className={BIG_BUTTON}
                    disabled={busy}
                    onClick={() => {
                      setError(null)
                      setStep('choose')
                    }}
                  >
                    {t('common.back', 'Back')}
                  </Button>
                  <Button
                    type="submit"
                    form="pairlens-vault-form"
                    className={BIG_BUTTON}
                    disabled={busy || !password || blockedSeconds > 0}
                  >
                    {busy && <Spinner />}
                    {t('security.vault.enrollButton')}
                  </Button>
                </div>
              )}
            </div>

            {step !== 'choose' && (
              <p className="mt-5 text-[13px] text-muted-foreground">
                {t('settings.security.vaultSharedBackoff')}
              </p>
            )}
            {/* What it does and what it does not, on screen while the choice
                is made. */}
            {step === 'choose' && ways === 0 && (
              <VaultCeiling className="mt-6 grid gap-x-6 gap-y-3 sm:grid-cols-2" />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

const BIG_BUTTON =
  'h-[52px] rounded-2xl px-6 font-display text-[17px] font-semibold tracking-[-0.035em] max-sm:flex-1 sm:h-[58px] sm:px-7 sm:text-[19px]'

/** One way into the vault. Its tick lands once it works. */
function WayTile({
  icon: Icon,
  title,
  hint,
  badge,
  big = false,
  done,
  reading = false,
  disabled,
  onClick,
  className,
}: {
  icon: typeof KeyRound
  title: string
  hint: string
  badge?: string
  big?: boolean
  done: boolean
  reading?: boolean
  disabled: boolean
  onClick: () => void
  className: string
}) {
  const icon = React.useRef<SVGSVGElement>(null)
  React.useEffect(
    () => (reading ? redrawWhileReading(icon.current) : undefined),
    [reading],
  )
  return (
    <button
      type="button"
      // Not `disabled` once it is done: it stays as loud as it was, it only
      // has nothing left to do.
      disabled={disabled && !done && !reading}
      aria-disabled={done}
      aria-busy={reading}
      onClick={done || disabled ? undefined : onClick}
      className={cn(
        'relative flex min-w-0 flex-col justify-between gap-5 rounded-[24px] p-5 text-left text-ink transition-[transform,opacity] duration-200 outline-none focus-visible:ring-3 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-float disabled:opacity-55 sm:h-[300px] sm:p-[26px]',
        big ? 'max-sm:min-h-[210px]' : 'max-sm:min-h-[150px]',
        !done &&
          !disabled &&
          'cursor-pointer hover:-translate-y-1 active:translate-y-0.5',
        done && 'cursor-default',
        className,
      )}
    >
      <span className="flex items-center gap-3">
        <Icon
          ref={icon}
          className="size-11 shrink-0 overflow-visible sm:size-[54px]"
          aria-hidden
        />
        {badge && !done && (
          <span className="rounded-chip bg-ink px-3 py-2 text-[14px] leading-none font-semibold text-cream sm:text-[15px]">
            {badge}
          </span>
        )}
      </span>
      {done && (
        <span className="absolute top-5 right-5 flex size-11 animate-in items-center justify-center rounded-full bg-ink text-cream duration-300 ease-settle zoom-in-50 motion-reduce:animate-none sm:size-[52px]">
          <Check className="size-6 sm:size-7" strokeWidth={3} aria-hidden />
        </span>
      )}
      <span className="min-w-0">
        <span
          className={cn(
            'block font-display leading-[0.9] font-bold tracking-[-0.07em]',
            big ? 'text-[56px] sm:text-[82px]' : 'text-[42px] sm:text-[52px]',
          )}
        >
          {title}
        </span>
        <span className="mt-2.5 block text-[15px] leading-[1.35] font-medium sm:text-[16px]">
          {hint}
        </span>
      </span>
    </button>
  )
}

const PANEL = {
  password: { field: 'bg-field-gold', title: 'security.vault.choosePassword' },
  passkey: { field: 'bg-field-iris', title: 'security.vault.choosePasskey' },
  biometric: {
    field: 'bg-field-cyan',
    title: 'security.vault.chooseBiometric',
  },
} as const

const INK_FIELD =
  'h-[54px] rounded-2xl border-transparent bg-ink px-5 text-[17px] text-cream md:text-[17px]'

/** The tile that was picked, opened up: what it needs typed. */
function PasswordPanel({
  adding,
  checking,
  password,
  onPassword,
  confirm,
  onConfirm,
  busy,
  onSubmit,
}: {
  adding: keyof typeof PANEL
  /** An existing password is being checked, not a new one set. */
  checking: boolean
  password: string
  onPassword: (value: string) => void
  confirm: string
  onConfirm: (value: string) => void
  busy: boolean
  onSubmit: (event: React.FormEvent) => void
}) {
  const { t } = useTranslation()
  const { field, title } = PANEL[adding]
  const Icon = adding === 'password' ? KeyRound : FingerprintPattern
  return (
    <form
      id="pairlens-vault-form"
      onSubmit={onSubmit}
      className={cn(
        'grid animate-in gap-x-8 gap-y-6 rounded-[24px] p-5 text-ink duration-300 ease-settle zoom-in-98 motion-reduce:animate-none sm:min-h-[300px] sm:grid-cols-[1fr_1.15fr] sm:p-[26px]',
        field,
      )}
    >
      <div className="flex min-w-0 flex-col justify-between gap-5">
        <Icon className="size-11 sm:size-[54px]" aria-hidden />
        <div>
          <p className="font-display text-[42px] leading-[0.9] font-bold tracking-[-0.07em] sm:text-[58px]">
            {t(title)}
          </p>
          <p className="mt-2.5 text-[15px] leading-[1.35] font-medium">
            {adding !== 'password'
              ? t('security.vault.proofRequired')
              : checking
                ? t('security.vault.useExistingPassword')
                : t('security.vault.choosePasswordHint')}
          </p>
        </div>
      </div>
      <div className="flex min-w-0 flex-col justify-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="pairlens-vault-password">
            {t(
              checking
                ? 'settings.security.currentPassword'
                : 'settings.security.newPassword',
            )}
          </Label>
          <SecretInput
            autoFocus
            id="pairlens-vault-password"
            autoComplete={checking ? 'current-password' : 'new-password'}
            value={password}
            disabled={busy}
            onChange={(event) => onPassword(event.target.value)}
            className={INK_FIELD}
            eyeClassName="text-cream/60 hover:text-cream"
          />
        </div>
        {!checking && (
          <div className="grid gap-1.5">
            <Label htmlFor="pairlens-vault-confirm">
              {t('settings.security.confirmPassword')}
            </Label>
            <SecretInput
              id="pairlens-vault-confirm"
              autoComplete="new-password"
              value={confirm}
              disabled={busy}
              onChange={(event) => onConfirm(event.target.value)}
              className={INK_FIELD}
              eyeClassName="text-cream/60 hover:text-cream"
            />
          </div>
        )}
        <p className="flex items-start gap-2 text-[13.5px] leading-snug font-semibold">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t('settings.security.vaultNoRecovery')}
        </p>
      </div>
    </form>
  )
}

/** How many ways in there are, as a bar that fills. */
function WaysBar({ ways, of }: { ways: number; of: number }) {
  const { t } = useTranslation()
  return (
    <div className="min-w-[180px] flex-1 max-sm:min-w-full">
      <p className="text-[15px] font-semibold" aria-live="polite">
        {t('security.vault.ways', { count: ways })}
      </p>
      <div className="mt-2 flex gap-[5px]" aria-hidden>
        {Array.from({ length: of }, (_, at) => (
          <span
            key={at}
            className={cn(
              'h-3 flex-1 rounded-md transition-colors duration-300',
              at < ways ? 'bg-foreground' : 'bg-raised',
            )}
          />
        ))}
      </div>
    </div>
  )
}
