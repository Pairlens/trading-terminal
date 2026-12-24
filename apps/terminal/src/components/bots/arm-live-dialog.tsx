// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  KeyRound,
  LockKeyhole,
  MonitorSmartphone,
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

import { PhraseTiles } from './phrase-tiles'
import type { ReactNode } from 'react'
import type { BotDefinition } from '@pairlens/bot-engine/types'
import { AccountLogo } from '@/components/accounts/account-look'
import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { phraseFit, phraseLength } from '@/lib/bots/arm-phrase'
import { liveCredential } from '@/lib/bots/live-credential'
import { haptic } from '@/lib/haptics'
import { jumpTo, kick } from '@/lib/motion/travel'
import { useBotsStore } from '@/stores/bots-store'
import {
  CREDENTIAL_SCHEMAS,
  useCredentialsStore,
} from '@/stores/credentials-store'

type ArmLiveDialogProps = {
  /** Null closes the dialog, which mirrors the export dialog's shape. */
  bot: BotDefinition | null
  onOpenChange: (open: boolean) => void
  /**
   * Fired once the bot is armed, so the caller can select it. `landed` settles
   * when the letters have reached its tag, or at once when nothing moves.
   */
  onArmed?: (botId: string, venue: string, landed: Promise<unknown>) => void
}

/**
 * The one door between paper and real money.
 *
 * Everything here exists to make sure nobody arrives at a live bot by accident:
 * the venue and the exact credential are named, the machine-must-stay-on
 * caveat is restated at the moment it matters, and the confirm button stays
 * dead until the user has typed the phrase. With no credential for the venue
 * there is nothing to confirm: the dialog refuses and points at /accounts.
 */
export function ArmLiveDialog({
  bot,
  onOpenChange,
  onArmed,
}: ArmLiveDialogProps) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState('')
  const [writing, setWriting] = useState('')
  const [unlockOpen, setUnlockOpen] = useState(false)
  const credentials = useCredentialsStore((s) => s.credentials)
  // A sealed vault is not an empty credential list. Telling someone to add the
  // Binance key they already have, on the screen that arms real money, is
  // exactly the misdirection the `sealed` status exists to end.
  const sealed = useCredentialsStore((s) => s.sealed)
  const loadCredentials = useCredentialsStore((s) => s.load)
  const updateBot = useBotsStore((s) => s.updateBot)
  const setEnabled = useBotsStore((s) => s.setEnabled)
  const { markets } = useAvailableMarkets()
  const input = useRef<HTMLInputElement>(null)
  const row = useRef<HTMLLabelElement>(null)
  const go = useRef<HTMLButtonElement>(null)

  // Credentials live in the OS keychain, so the store is empty until asked.
  useEffect(() => {
    void loadCredentials()
  }, [loadCredentials])

  // Reset the typed phrase whenever a different bot is put up for arming.
  useEffect(() => {
    setTyped('')
    setWriting('')
  }, [bot?.id])

  // The words stay on the dialog while it closes. Without this it would say
  // “” for the time it takes to fade.
  const [shown, setShown] = useState(bot)
  if (bot !== null && bot !== shown) setShown(bot)

  // The key the runtime will use, and only that one. A practice key for the
  // same exchange cannot place these orders, so it must not open this door.
  const credential = useMemo(
    () => liveCredential(credentials, shown?.market),
    [credentials, shown?.market],
  )

  const venueLabel = useMemo(() => {
    if (!shown) return ''
    return (
      markets.find((m) => m.value === shown.market)?.label ??
      CREDENTIAL_SCHEMAS[shown.market]?.label ??
      shown.market.toUpperCase()
    )
  }, [markets, shown])

  const phrase = t('botsPage.armConfirmPhrase')
  const [before, after] = t('botsPage.armConfirmLabel', { phrase: '\n' }).split(
    '\n',
  )
  const confirmed = phraseFit(typed, phrase) === phraseLength(phrase)

  // The button nods once it is full, so the eye goes from the word to it.
  useEffect(() => {
    if (!confirmed) return
    const timer = setTimeout(() => kick(go.current, 0.8), 620)
    return () => clearTimeout(timer)
  }, [confirmed])

  const handleArm = () => {
    if (!bot || !credential) return
    if (!confirmed) {
      input.current?.focus()
      return
    }
    // Mode first, then enable: `setEnabled` also clears `needsRearm`, so a
    // re-armed bot and a newly promoted one end in the same state.
    updateBot(bot.id, { mode: 'live' })
    setEnabled(bot.id, true)
    haptic('impact')
    // It is armed. What follows only shows where the words went.
    const tag = document.querySelector(
      `[data-bot-mode="${CSS.escape(bot.id)}"]`,
    )
    const letters = Array.from(
      row.current?.querySelectorAll('[data-letter]') ?? [],
    )
    const landed = Promise.all(
      letters.map((letter, i) =>
        jumpTo(letter, tag, {
          ms: 440,
          delay: i * 38,
          spin: (i - letters.length / 2) * 7,
          stay: 0,
          slice: [i, letters.length],
        }).then(() => kick(tag, 1.6)),
      ),
    )
    onArmed?.(bot.id, venueLabel, landed)
    onOpenChange(false)
  }

  return (
    <Dialog open={bot !== null} onOpenChange={onOpenChange}>
      <DialogContent
        initialFocus={input}
        // Cancel is right there, with a word on it.
        showCloseButton={false}
        className="block max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[24px] p-5 sm:max-w-[780px] sm:px-8 sm:pt-[30px] sm:pb-[26px]"
      >
        <DialogTitle className="font-display text-[clamp(30px,6vw,46px)] leading-none font-bold tracking-[-0.06em] text-balance">
          {t('botsPage.armTitle')}
        </DialogTitle>
        <DialogDescription className="mt-3 text-base leading-[1.45] text-pretty text-foreground">
          {t('botsPage.armDescription', {
            name: shown?.name ?? '',
            pair: shown?.pair ?? '',
            venue: venueLabel,
          })}
        </DialogDescription>

        {credential ? (
          <>
            <div className="mt-[18px] grid gap-2.5 sm:grid-cols-2">
              <Fact
                icon={
                  <AccountLogo
                    kind="exchange"
                    venue={credential.market}
                    size={30}
                  />
                }
                label={t('botsPage.armVenueLabel')}
                value={venueLabel}
              />
              <Fact
                icon={<KeyRound className="m-[3px] size-6" />}
                label={t('botsPage.armCredentialLabel')}
                value={credential.label}
              />
            </div>
            <Notice icon={MonitorSmartphone}>
              {t('botsPage.armMachineCaveat')}
            </Notice>

            <p className="mt-[22px] text-sm font-medium">
              {before}
              <b className="font-semibold whitespace-nowrap">{phrase}</b>
              {after}
              {writing ? (
                <span className="ml-2.5 font-semibold">{writing}</span>
              ) : null}
            </p>
            <PhraseTiles
              phrase={phrase}
              label={t('botsPage.armConfirmLabel', { phrase })}
              typed={typed}
              onTyped={setTyped}
              onEnter={handleArm}
              writing={setWriting}
              inputRef={input}
              rowRef={row}
            />
          </>
        ) : sealed ? (
          <Notice icon={LockKeyhole}>
            {t('security.vault.sealed')}
            <Button
              variant="secondary"
              className="mt-3 flex"
              onClick={() => setUnlockOpen(true)}
            >
              {t('security.vault.sealedBannerAction')}
            </Button>
          </Notice>
        ) : (
          <Notice icon={TriangleAlert}>
            {t('botsPage.armNoCredential', { venue: venueLabel })}
            <Button
              variant="secondary"
              className="mt-3 flex w-fit"
              nativeButton={false}
              render={<Link to="/accounts" />}
              onClick={() => onOpenChange(false)}
            >
              {t('botsPage.armAddCredential')}
            </Button>
          </Notice>
        )}

        <VaultUnlockDialog open={unlockOpen} onOpenChange={setUnlockOpen} />

        <div className="mt-[22px] flex gap-2.5">
          <Button
            variant="secondary"
            className="h-12 min-w-[min(150px,34%)] rounded-xl text-[15px]"
            onClick={() => onOpenChange(false)}
          >
            {t('common.cancel')}
          </Button>
          {credential ? (
            <button
              ref={go}
              type="button"
              aria-disabled={!confirmed}
              onClick={handleArm}
              className={cn(
                'relative isolate h-12 min-w-0 flex-1 cursor-pointer overflow-hidden rounded-xl bg-raised px-4 text-[15px] font-semibold outline-hidden transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-float',
                confirmed
                  ? 'text-money-ink delay-[430ms]'
                  : 'cursor-default text-lip',
              )}
            >
              <i
                aria-hidden
                className={cn(
                  'absolute inset-0 -z-10 bg-up-fill motion-safe:transition-[clip-path]',
                  confirmed
                    ? 'delay-[220ms] duration-500 ease-pour [clip-path:inset(0)] hover:brightness-105'
                    : 'duration-150 [clip-path:inset(0_100%_0_0)]',
                )}
              />
              {t('botsPage.armConfirm')}
            </button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Fact({
  icon,
  label,
  value,
}: {
  icon: ReactNode
  label: string
  value: string
}) {
  return (
    <div className="flex min-w-0 items-center gap-[11px] rounded-[13px] bg-raised px-[13px] py-[11px]">
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0 leading-tight">
        <span className="block text-[12.5px] text-muted-foreground">
          {label}
        </span>
        <b className="block truncate text-sm font-semibold">{value}</b>
      </span>
    </div>
  )
}

/** The thing to know before going on, in the colour of what waits for you. */
function Notice({
  icon: Icon,
  children,
}: {
  icon: typeof KeyRound
  children: ReactNode
}) {
  return (
    <div className="mt-2.5 flex gap-3 rounded-[13px] bg-solid px-4 py-[15px] text-sm leading-[1.42] font-medium text-pretty text-solid-foreground">
      <Icon className="size-5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
