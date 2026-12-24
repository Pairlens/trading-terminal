// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
'use client'

import * as React from 'react'
import { CircleAlert, FingerprintPattern, ShieldAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'
import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { Input } from '@pairlens/ui/components/ui/input'
import { Label } from '@pairlens/ui/components/ui/label'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { DoorButton } from './door-button'
import { Keyhole } from './keyhole'
import { useBlockedSeconds } from './use-lock-attempts'
import { useLockBiometric } from './use-lock-biometric'
import type { ChallengeOrder } from '@/lib/security/challenge-order'
import type { LockReason } from '@/lib/security/lock-config'
import { SecretEye, SecretInput } from '@/components/chrome/secret-input'
import { EntryMark } from '@/components/entry/entry-mark'
import { ENTRY_TITLE, entryTitle } from '@/components/entry/entry-title'
import { shouldAutoFocusFields } from '@/components/sign-in-focus'
import { throughKeyhole } from '@/lib/motion/through-keyhole'
import { shake } from '@/lib/motion/travel'
import {
  cancelTradeChallenge,
  getLockState,
  passTradeChallenge,
  unlockNow,
  useLockState,
} from '@/lib/security/lock-store'
import { getLockConfig, setLockEnabled } from '@/lib/security/lock-config'
import { useVaultState } from '@/lib/security/vault/vault-session'
import { track } from '@/lib/analytics-events'

import '@/components/entry/entry.css'

/** The literal a user types to confirm the destructive reset. Not localized
 * on purpose — a fixed token is unambiguous in every language. */
const RESET_PHRASE = 'RESET'

/** Removed as soon as React owns the screen. See __root.tsx's shield script. */
function dismissPrePaintShield(): void {
  document.getElementById('pairlens-lock-shield')?.remove()
}

/**
 * The lock surfaces.
 *
 * Mounted in the root shell ALONGSIDE the routed children, never instead of
 * them: `closeSplashScreen()` only runs when `_terminal` mounts, so a lock
 * that replaced the app would leave the desktop build stuck behind its
 * native splash. Rendering on top also means bots, alert rules and market
 * streams keep running while locked, and unlocking is instantaneous.
 */
export function TerminalLock() {
  const state = useLockState()

  React.useLayoutEffect(() => {
    // NOT `state.mode`: the hydration render always commits `unlocked`
    // (useLockState passes `() => UNLOCKED` as its server snapshot), so
    // trusting the rendered value here strips the shield one commit before
    // the store swaps in the real `locked` snapshot — which is the whole
    // frame of live balances the shield exists to cover. Ask the store.
    // The locked branch keeps the shield until LockOverlay's own DOM is
    // committed; by then there is a password prompt to look at instead of a
    // black rectangle.
    if (getLockState().mode !== 'locked') dismissPrePaintShield()
  }, [state.mode])

  if (state.mode === 'unlocked') return null
  if (state.mode === 'challenge') {
    return <TradeChallengeDialog order={state.order} />
  }
  return <LockOverlay reason={state.reason} />
}

// ── Shared password field behaviour ──────────────────────────────────

type VerifyState =
  | 'idle'
  | 'checking'
  | 'wrong'
  | 'unavailable'
  /**
   * The OS key behind the Touch ID protector is gone — the fingerprint set on
   * this Mac changed. No retry will ever work, so this must not read as "wrong"
   * and must point at the only thing that fixes it.
   */
  | 'biometric-invalidated'
  /**
   * The lock screen's own Face ID / fingerprint door refused, and not because
   * the prompt was dismissed. Distinct from `'wrong'`: nobody typed anything,
   * so the message has to send them to the password field rather than imply
   * they mistyped.
   */
  | 'biometric-failed'

/** Why it did not open. Nothing to say while it is still untried. */
function useTrouble(status: VerifyState, blockedSeconds: number) {
  const { t } = useTranslation()
  if (blockedSeconds > 0) {
    return t('security.lock.tooManyAttempts', { seconds: blockedSeconds })
  }
  if (status === 'wrong') return t('security.lock.wrongPassword')
  if (status === 'unavailable') return t('security.lock.keychainUnavailable')
  if (status === 'biometric-invalidated') {
    return t('security.vault.biometricInvalidated')
  }
  if (status === 'biometric-failed') return t('security.lock.biometricFailed')
  return null
}

// ── Full-screen lock ─────────────────────────────────────────────────

/** A way in that is not the password, in the order they are offered. */
type Door = { id: string; label: string; open: () => void; dead?: boolean }

function LockOverlay({ reason }: { reason: LockReason }) {
  const { t } = useTranslation()
  const [password, setPassword] = React.useState('')
  const [status, setStatus] = React.useState<VerifyState>('idle')
  const [trying, setTrying] = React.useState<'password' | 'door'>('password')
  const [resetOpen, setResetOpen] = React.useState(false)
  const [shown, setShown] = React.useState(false)
  const blockedSeconds = useBlockedSeconds()
  const vault = useVaultState()
  const { enrolled: biometricEnrolled } = useLockBiometric()
  const page = React.useRef<HTMLDivElement | null>(null)
  const keyhole = React.useRef<SVGSVGElement>(null)
  const field = React.useRef<HTMLInputElement>(null)
  const firstDoor = React.useRef<HTMLButtonElement>(null)
  /** Somebody pressed "lock" a moment ago and is watching it close. */
  const [closing] = React.useState(
    () => reason === 'manual' || reason === 'hard',
  )

  /**
   * Offered only when the vault has nothing better. A vault passkey or Touch ID
   * protector opens the screen AND the keys in one gesture; this one opens the
   * screen. Two buttons that both say "use your face" and do different amounts
   * would be the worst of both.
   */
  const showLockBiometric =
    biometricEnrolled && !vault.hasPasskey && !vault.hasBiometric

  // The overlay's DOM (dialog portal included) is committed by the time a
  // layout effect runs, and this frame has not painted yet — so handing the
  // screen over here is seamless. It is also the only thing that removes the
  // shield on the locked path: on a boot that client-renders instead of
  // hydrating, the first commit is already `locked`, and without this the
  // opaque `html::before` would hide AND hit-block the password prompt until
  // the 8s watchdog fired.
  React.useLayoutEffect(() => {
    dismissPrePaintShield()
    // Whatever opened it, this window or another one, the lock leaves through
    // its keyhole. Asked of the store because development mounts twice.
    return () => {
      if (page.current && getLockState().mode !== 'locked') {
        // With the box that measures it, or the picture forgets that it was
        // drawn for a phone.
        const stage = page.current.closest<HTMLElement>('.entry-stage')
        if (stage) throughKeyhole(stage)
      }
    }
  }, [])

  const refused = (why: VerifyState) => {
    setStatus(why)
    shake(keyhole.current)
  }

  /**
   * The non-password doors. WebAuthn user verification and a Touch ID gesture
   * are both identity checks — they satisfy the screen lock exactly the way the
   * password does, and they open the vault in the same step.
   */
  const unlockWithProtector = async (kind: 'passkey' | 'biometric') => {
    if (status === 'checking' || blockedSeconds > 0) return
    setTrying('door')
    setStatus('checking')
    try {
      const { unlockVault } =
        await import('@/lib/security/vault/vault-protectors')
      await unlockVault(
        kind === 'passkey'
          ? { kind: 'passkey' }
          : {
              kind: 'biometric',
              reason: t('security.vault.biometricPromptReason'),
            },
      )
      track('security_vault_unlocked', { protector: kind })
      setStatus('idle')
      unlockNow()
    } catch (err) {
      const { VaultProtectorError } =
        await import('@/lib/security/vault/vault-errors')
      // A dismissed biometric prompt is not a failed guess — it must not
      // count against the backoff, and the vault layer already makes sure it
      // doesn't. Just put the user back where they were.
      if (err instanceof VaultProtectorError && err.kind === 'cancelled') {
        setStatus('idle')
        return
      }
      // The protector is dead rather than refused. Saying "wrong" here sends
      // someone who did nothing wrong toward the destructive reset.
      if (err instanceof VaultProtectorError && err.kind === 'invalidated') {
        refused('biometric-invalidated')
        return
      }
      refused('wrong')
    }
  }

  /**
   * The lock screen's own biometric door. Opens the SCREEN — see the module
   * note in lock-biometric.ts for why it deliberately cannot open the vault.
   * When a vault is enrolled and sealed, the sealed banner takes it from here.
   */
  const unlockWithFace = async () => {
    if (status === 'checking' || blockedSeconds > 0) return
    setTrying('door')
    setStatus('checking')
    try {
      const { refreshLockBiometric, verifyLockBiometric } =
        await import('@/lib/security/lock-biometric')
      const result = await verifyLockBiometric()
      if (result === 'ok') {
        setStatus('idle')
        track('security_lock_biometric', { action: 'unlocked' })
        unlockNow()
        return
      }
      // A dismissed prompt is a change of mind, not a failure: no message, and
      // nothing counted against the backoff — biometrics are not guessable, so
      // spending an attempt here would only penalise a mis-tap.
      if (result === 'cancelled') {
        setStatus('idle')
        return
      }
      if (result === 'missing') {
        // The record went out from under us (cleared site data, a sibling
        // window turning it off). Correct the flag so the button stops being
        // offered, and let the password field — already on screen — do the work.
        setStatus('idle')
        void refreshLockBiometric()
        return
      }
      refused('biometric-failed')
    } catch {
      // `verifyLockBiometric` swallows its own failures, so this is the chunk
      // load. Leaving `checking` set would wedge the overlay: the biometric
      // button AND the password submit are both disabled by it, and the only
      // way out would be a reload.
      refused('biometric-failed')
    }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (status === 'checking' || blockedSeconds > 0 || !password) return
    setTrying('password')
    setStatus('checking')
    try {
      // PBKDF2, the vault unwrap and the reset routine are all pulled on
      // demand — none of them belongs in the root bundle.
      const { attemptLockUnlock } = await import('@/lib/security/lock-unlock')
      const result = await attemptLockUnlock(password)
      if (result === 'ok') {
        // One password, both doors — and with a vault password protector the
        // unwrap WAS the test, so there is no longer a second artifact that
        // can disagree with the first.
        setPassword('')
        setStatus('idle')
        // Also clears the attempt counter, in every window.
        unlockNow()
        return
      }
      if (result === 'missing') {
        // Only reachable with no vault password protector behind this door
        // (see `attemptLockUnlock`): the verifier is all there was, and it is
        // gone — a keychain reset, cleared browser storage. Anyone who can do
        // that already owns the account, so bricking the app to spite them is
        // the worse trade. Self-heal.
        setLockEnabled(false)
        setPassword('')
        setStatus('idle')
        unlockNow()
        return
      }
      // The attempt is already counted — `attemptLockUnlock` owns that, since
      // the two paths behind it count differently.
      refused('wrong')
    } catch {
      // The keychain BACKEND failed (locked login keychain, D-Bus down).
      // Distinct from 'missing': stay locked and offer a retry.
      refused('unavailable')
    }
  }

  const busy = status === 'checking'
  const shut = busy || blockedSeconds > 0
  const trouble = useTrouble(status, blockedSeconds)

  // Offered only when the protector is actually enrolled: the record is what
  // knows, and a button that cannot raise a prompt is worse than no button.
  const doors: Array<Door> = []
  if (vault.hasBiometric) {
    doors.push({
      id: 'biometric',
      label: t('security.vault.unlockWithBiometric'),
      open: () => void unlockWithProtector('biometric'),
      // Once it is dead, keep it dead: re-prompting only produces the same
      // failure and reads as a flaky sensor.
      dead: status === 'biometric-invalidated',
    })
  }
  if (vault.hasPasskey) {
    doors.push({
      id: 'passkey',
      label: t('security.vault.unlockWithPasskey'),
      open: () => void unlockWithProtector('passkey'),
    })
  }
  if (showLockBiometric) {
    doors.push({
      id: 'lock-biometric',
      label: t('security.lock.biometricUnlock'),
      open: () => void unlockWithFace(),
    })
  }
  const [mainDoor, ...otherDoors] = doors

  // The record of a face or a fingerprint is read a moment after the lock is
  // up. Nobody typed yet, so the way in that just appeared takes the focus.
  const hasDoor = Boolean(mainDoor)
  React.useEffect(() => {
    if (!hasDoor || document.activeElement !== field.current) return
    if (!field.current?.value) firstDoor.current?.focus()
  }, [hasDoor])

  const why =
    reason === 'idle'
      ? t('security.lock.reason.idle', {
          count: getLockConfig().triggers.onIdle.minutes,
        })
      : reason === 'startup' && mainDoor
        ? t('security.lock.subtitleAnyWay')
        : t(`security.lock.reason.${reason}`, {
            defaultValue: t('security.lock.subtitle'),
          })

  /** Somebody who types on the first door meant the password. */
  const typeAnywhere = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const { key, ctrlKey, metaKey, altKey, target, currentTarget } = event
    if (ctrlKey || metaKey || altKey || key.length !== 1 || key === ' ') return
    // The reset question is drawn elsewhere, but its keys arrive here too.
    if (!currentTarget.contains(target as Node)) return
    if (target instanceof HTMLInputElement) return
    field.current?.focus()
  }

  return (
    // Controlled `open` with a no-op change handler: Escape, outside press
    // and every other dismissal reason resolve to "stay open".
    <Dialog open onOpenChange={() => undefined}>
      <DialogContent
        showCloseButton={false}
        // Never the field on a phone, nor when there is a door above it:
        // focusing that pops the keyboard over the button people came for.
        initialFocus={
          mainDoor
            ? firstDoor
            : shouldAutoFocusFields((query) => window.matchMedia(query))
              ? field
              : page
        }
        onKeyDown={typeAnywhere}
        // Opaque and full-bleed on purpose: the terminal is fully rendered
        // behind this, and balances must not be legible through a blur, nor
        // through a fade while it arrives.
        className="entry-stage inset-0 top-0 left-0 block h-full max-h-none w-full max-w-none translate-x-0 translate-y-0 animate-none! rounded-none bg-background p-0 shadow-none ring-0 sm:max-w-none"
      >
        <div
          ref={(node) => {
            if (node) page.current = node
          }}
          tabIndex={-1}
          className="absolute inset-0 overflow-hidden bg-background text-foreground outline-none"
        >
          <EntryMark className="absolute top-[calc(var(--u)*36)] left-[calc(var(--u)*52)] w-[calc(var(--u)*134)] @max-[640px]/entry:hidden" />
          <Keyhole
            ref={keyhole}
            className={cn(
              'absolute top-1/2 right-[calc(var(--u)*120)] h-[calc(var(--u)*720)] w-[calc(var(--u)*460)] -translate-y-1/2',
              '@max-[640px]/entry:top-[calc(var(--u)*58)] @max-[640px]/entry:right-auto @max-[640px]/entry:left-1/2 @max-[640px]/entry:h-[calc(var(--u)*313)] @max-[640px]/entry:w-[calc(var(--u)*200)] @max-[640px]/entry:-translate-x-1/2 @max-[640px]/entry:translate-y-0',
              closing && 'entry-shut',
            )}
          />

          <div
            data-leaves=""
            className={cn(
              'absolute bottom-[calc(var(--u)*52)] left-[calc(var(--u)*52)] w-[calc(var(--u)*600)]',
              '@max-[640px]/entry:inset-x-[calc(var(--u)*18)] @max-[640px]/entry:bottom-[calc(var(--u)*14+env(safe-area-inset-bottom))] @max-[640px]/entry:w-auto',
              'entry-rise',
            )}
          >
            <DialogTitle
              className={cn(
                ENTRY_TITLE,
                '-ml-[0.05em] font-display font-bold tracking-[-0.08em]',
              )}
              style={entryTitle(t('security.lock.title'), {
                page: { size: 138, width: 600, height: 260 },
                phone: { size: 82, width: 360, height: 160 },
              })}
            >
              {t('security.lock.title')}
            </DialogTitle>
            <DialogDescription className="mt-[calc(var(--u)*22)] text-[calc(var(--u)*19)] font-medium text-quiet @max-[640px]/entry:mt-[calc(var(--u)*15)] @max-[640px]/entry:text-[calc(var(--u)*16.5)]">
              {why}
            </DialogDescription>

            {/* Above the password field, not below it: on a phone this is the
                way in, and a button under a focused field sits behind the
                software keyboard. */}
            {mainDoor && (
              <>
                <DoorButton
                  ref={firstDoor}
                  reading={busy && trying === 'door'}
                  disabled={shut || mainDoor.dead}
                  onClick={mainDoor.open}
                  className="mt-[calc(var(--u)*28)] h-[calc(var(--u)*84)] gap-[calc(var(--u)*15)] rounded-[calc(var(--u)*20)] text-[calc(var(--u)*25)] @max-[640px]/entry:mt-[calc(var(--u)*20)] @max-[640px]/entry:h-[calc(var(--u)*70)] @max-[640px]/entry:text-[calc(var(--u)*21.5)] [&>svg]:size-[calc(var(--u)*36)]"
                >
                  {mainDoor.label}
                </DoorButton>
                <p className="mx-0.5 mt-[calc(var(--u)*22)] mb-[calc(var(--u)*10)] text-[calc(var(--u)*15)] font-medium text-quiet @max-[640px]/entry:mt-[calc(var(--u)*15)] @max-[640px]/entry:mb-[calc(var(--u)*8)]">
                  {t('security.lock.orPassword')}
                </p>
              </>
            )}

            <form
              onSubmit={submit}
              className={cn(
                'flex items-center bg-card outline-ring focus-within:outline-2',
                mainDoor
                  ? 'h-[calc(var(--u)*62)] rounded-[calc(var(--u)*20)] pr-[calc(var(--u)*8)] @max-[640px]/entry:h-[calc(var(--u)*58)]'
                  : 'mt-[calc(var(--u)*26)] h-[calc(var(--u)*72)] rounded-[calc(var(--u)*20)] pr-[calc(var(--u)*8)] @max-[640px]/entry:mt-[calc(var(--u)*20)] @max-[640px]/entry:h-[calc(var(--u)*68)]',
              )}
            >
              <Label htmlFor="pairlens-lock-password" className="sr-only">
                {t('security.lock.passwordLabel')}
              </Label>
              <input
                ref={field}
                id="pairlens-lock-password"
                data-secret=""
                type={shown && !busy ? 'text' : 'password'}
                autoComplete="current-password"
                spellCheck={false}
                placeholder={t('security.lock.passwordLabel')}
                value={password}
                // Not disabled: that would drop the focus, and a wrong
                // password is corrected in place.
                readOnly={busy}
                aria-invalid={status === 'wrong'}
                aria-describedby="pairlens-lock-trouble"
                onChange={(event) => {
                  setPassword(event.target.value)
                  if (status === 'wrong') setStatus('idle')
                }}
                className={cn(
                  'h-full min-w-0 flex-1 bg-transparent pl-[calc(var(--u)*24)] font-display font-semibold tracking-[0.02em] outline-none placeholder:tracking-[-0.04em] placeholder:text-quiet @max-[640px]/entry:pl-[calc(var(--u)*18)]',
                  mainDoor
                    ? 'text-[max(16px,calc(var(--u)*19))]'
                    : 'text-[max(16px,calc(var(--u)*26))]',
                )}
              />
              <SecretEye
                open={shown && !busy}
                onToggle={() => setShown((was) => !was)}
                className="mr-1.5 size-10 shrink-0"
              />
              <button
                type="submit"
                disabled={shut || !password}
                className={cn(
                  'flex shrink-0 cursor-pointer items-center gap-2 font-display font-semibold tracking-[-0.035em] transition-transform outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-[3px] disabled:cursor-default',
                  mainDoor
                    ? 'h-[calc(var(--u)*46)] rounded-[calc(var(--u)*12)] bg-raised px-[calc(var(--u)*20)] text-[calc(var(--u)*17)]'
                    : 'h-[calc(var(--u)*56)] rounded-[calc(var(--u)*14)] bg-field-gold px-[calc(var(--u)*26)] text-[calc(var(--u)*20)] text-ink @max-[640px]/entry:h-[calc(var(--u)*54)] @max-[640px]/entry:px-[calc(var(--u)*20)]',
                )}
              >
                {busy && trying === 'password' && <Spinner />}
                {busy && trying === 'password'
                  ? t('security.lock.unlocking')
                  : t('security.lock.unlock')}
              </button>
            </form>

            <p
              id="pairlens-lock-trouble"
              role="status"
              className="mt-[calc(var(--u)*12)] min-h-[calc(var(--u)*22)] text-[max(13px,calc(var(--u)*15))] leading-snug font-semibold text-destructive"
            >
              {trouble}
            </p>

            <div className="mt-[calc(var(--u)*10)] -ml-3.5 flex flex-wrap items-center gap-1 @max-[640px]/entry:mt-1 @max-[640px]/entry:ml-0 @max-[640px]/entry:justify-center">
              {otherDoors.map((door) => (
                <button
                  key={door.id}
                  type="button"
                  disabled={shut || door.dead}
                  onClick={door.open}
                  className={QUIET_DOOR}
                >
                  <FingerprintPattern className="size-[18px]" aria-hidden />
                  {door.label}
                </button>
              ))}
              <button
                type="button"
                className={QUIET_DOOR}
                onClick={() => setResetOpen(true)}
              >
                {t('security.lock.forgot')}
              </button>
            </div>
          </div>
        </div>

        <ResetDialog open={resetOpen} onOpenChange={setResetOpen} />
      </DialogContent>
    </Dialog>
  )
}

const QUIET_DOOR =
  'flex h-11 cursor-pointer items-center gap-2 rounded-[13px] px-3.5 text-[15px] font-semibold outline-none transition-colors hover:bg-card focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50'

// ── Forgotten password: erase this device ────────────────────────────

function ResetDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const [phrase, setPhrase] = React.useState('')
  const [busy, setBusy] = React.useState(false)

  const confirm = async () => {
    setBusy(true)
    track('security_lock_reset')
    const { resetAndErase } = await import('@/lib/security/lock-reset')
    await resetAndErase()
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 text-[22px]">
            <ShieldAlert className="size-5 text-destructive" />
            {t('settings.security.resetConfirmTitle')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('settings.security.resetConfirmBody')}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-2">
          <Label htmlFor="pairlens-lock-reset-phrase">
            {t('settings.security.resetConfirmPhrase', {
              phrase: RESET_PHRASE,
            })}
          </Label>
          <Input
            id="pairlens-lock-reset-phrase"
            className="h-10 font-mono"
            value={phrase}
            autoComplete="off"
            onChange={(event) => setPhrase(event.target.value)}
          />
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>
            {t('common.cancel')}
          </AlertDialogCancel>
          {/* Not an AlertDialogAction: that closes the dialog on click, and
              this one must stay put while the erase runs. */}
          <Button
            variant="destructive"
            disabled={busy || phrase.trim() !== RESET_PHRASE}
            onClick={() => void confirm()}
          >
            {busy && <Spinner />}
            {t('settings.security.resetButton')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

// ── Before-trade identity check ──────────────────────────────────────

/**
 * A normal small modal, not the full-screen lock: gating one order should
 * not tear the whole UI down.
 */
function TradeChallengeDialog({ order }: { order?: ChallengeOrder }) {
  const { t } = useTranslation()
  const [password, setPassword] = React.useState('')
  const [status, setStatus] = React.useState<VerifyState>('idle')
  const [trying, setTrying] = React.useState<'password' | 'door'>('password')
  const { enrolled: biometricEnrolled } = useLockBiometric()

  /**
   * The same door as the lock screen, and it belongs here for the same reason
   * it belongs there: "confirm before every order" is a setting people turn off
   * when confirming means typing. A face is still an identity check.
   */
  const confirmWithFace = async () => {
    if (status === 'checking') return
    setTrying('door')
    setStatus('checking')
    try {
      const { refreshLockBiometric, verifyLockBiometric } =
        await import('@/lib/security/lock-biometric')
      const result = await verifyLockBiometric()
      if (result === 'ok') {
        setStatus('idle')
        track('security_lock_biometric', { action: 'unlocked' })
        passTradeChallenge()
        return
      }
      if (result === 'cancelled') {
        setStatus('idle')
        return
      }
      if (result === 'missing') {
        setStatus('idle')
        void refreshLockBiometric()
        return
      }
      setStatus('biometric-failed')
    } catch {
      // Same wedge as the lock overlay, with an order waiting on it: a stuck
      // `checking` disables both ways of answering, and the challenge would sit
      // there until its 2-minute timeout cancelled the order.
      setStatus('biometric-failed')
    }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (status === 'checking' || !password) return
    setTrying('password')
    setStatus('checking')
    try {
      const { attemptLockUnlock } = await import('@/lib/security/lock-unlock')
      const result = await attemptLockUnlock(password)
      if (result === 'ok' || result === 'missing') {
        // 'missing' self-heals the same way the overlay does — a check with
        // nothing to check against must not strand a pending order — and it
        // is only reachable at all when no vault password protector stands
        // behind this prompt.
        if (result === 'missing') setLockEnabled(false)
        setPassword('')
        setStatus('idle')
        passTradeChallenge()
        return
      }
      setStatus('wrong')
    } catch {
      setStatus('unavailable')
    }
  }

  const busy = status === 'checking'
  const trouble = useTrouble(status, 0)

  return (
    <Dialog
      open
      onOpenChange={(next: boolean) => {
        if (!next) cancelTradeChallenge()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="gap-0 rounded-[24px] p-6 sm:max-w-[440px]"
      >
        <DialogTitle className="text-[32px] leading-[0.95] font-bold tracking-[-0.055em]">
          {t('security.challenge.title')}
        </DialogTitle>
        <DialogDescription className="mt-2.5 text-[15px] leading-snug">
          {t('security.challenge.description')}
        </DialogDescription>

        {order && <AskedOrder order={order} />}

        {biometricEnrolled && (
          <Button
            variant="secondary"
            size="lg"
            className="mt-4 w-full"
            disabled={busy}
            onClick={() => void confirmWithFace()}
          >
            {busy && trying === 'door' ? (
              <Spinner />
            ) : (
              <FingerprintPattern className="size-[18px]" />
            )}
            {t('security.lock.biometricConfirm')}
          </Button>
        )}

        <form className="mt-4" onSubmit={submit}>
          <Label htmlFor="pairlens-challenge-password">
            {t('security.lock.passwordLabel')}
          </Label>
          <div className="mt-1.5">
            <SecretInput
              autoFocus={!biometricEnrolled}
              id="pairlens-challenge-password"
              autoComplete="current-password"
              value={password}
              disabled={busy}
              onChange={(event) => {
                setPassword(event.target.value)
                if (status === 'wrong') setStatus('idle')
              }}
            />
          </div>
          {trouble && (
            <p
              role="status"
              className="mt-2 flex items-start gap-1.5 text-[13px] font-medium text-destructive"
            >
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {trouble}
            </p>
          )}
          <div className="mt-5 flex gap-2">
            <Button type="submit" size="lg" disabled={busy || !password}>
              {busy && trying === 'password' && <Spinner />}
              {t('security.challenge.confirm')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="lg"
              disabled={busy}
              onClick={() => cancelTradeChallenge()}
            >
              {t('security.challenge.cancel')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** The order that waits for the answer. */
function AskedOrder({ order }: { order: ChallengeOrder }) {
  const { t, i18n } = useTranslation()
  // To the last digit: this is the number that is being confirmed.
  const amount = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 10,
  })
  return (
    <div className="mt-[18px] flex items-center gap-3 rounded-[14px] bg-card px-3.5 py-3 text-[15px] font-semibold">
      <span className="min-w-0 truncate">
        {t(`terminal.trade.${order.side}`)} {order.pair}
      </span>
      {order.amount && (
        <span className="ml-auto shrink-0 font-mono text-sm font-medium">
          {amount.format(order.amount.value)} {order.amount.unit}
        </span>
      )}
    </div>
  )
}
