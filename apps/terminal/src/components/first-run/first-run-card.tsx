// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a first launch draws over a terminal that is already live: the
 * analytics question first, then a short Get started checklist.
 *
 * The question BLOCKS: a centered dialog over a dimmed, blurred terminal,
 * the same gate the marketing site uses, with no close button. It was a
 * corner card for one release, and people left it open, which also held
 * back every section tour (they wait for it). Yes and No still carry equal
 * weight, the Spanish regulator's reading of a fair first layer. The
 * checklist after it stays a corner card (above the tab bar on a phone).
 *
 * Mounted once above both shells in `routes/_terminal.tsx`, so the phone gets
 * both without the mobile tree importing anything.
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from '@tanstack/react-router'
import { Check, X } from 'lucide-react'

import { AiOrb } from '@pairlens/ui/components/ui/ai-orb'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'
import { cn } from '@pairlens/ui/lib/utils'

import { LegalNotice } from '@/components/legal-links'
import { track } from '@/lib/analytics-events'
import { hasAppServer } from '@/lib/auth-client'
import { useOptimisticSession } from '@/lib/session'
import {
  answerConsent,
  dismissGetStarted,
  isNewProfile,
  useConsentDue,
  useGetStartedDismissed,
} from '@/lib/first-run'
import { isOnboardingComplete } from '@/lib/onboarding-state'
import { useCredentialsStore } from '@/stores/credentials-store'
import { useWalletsStore } from '@/stores/wallets-store'

type GetStartedItem = 'tour' | 'connect' | 'sign_in'

/**
 * The checklist: corner on the desktop, above the tab bar on the phone. z-48
 * puts it over the phone's sheets (40) and timeframe popover (45), which are
 * open on a first launch, and under the tab bar (50) and every dialog.
 */
const CARD_FRAME =
  'fixed z-[48] w-auto max-w-[360px] rounded-[14px] border border-border bg-card p-4 text-card-foreground shadow-[0_24px_60px_-30px_rgba(0,0,0,.7)] inset-x-3 bottom-[calc(var(--pl-tabbar-total,0px)+8px)] md:inset-x-auto md:bottom-10 md:left-[72px] md:w-[340px]'

/**
 * Above everything a first launch can have open: the phone's overlays (60)
 * and a section tour (9998), which waits for this answer anyway. The scrim is
 * darker than a plain dialog's because it is a gate, and the blur steps up on
 * the desktop only: the marketing site measured a full-screen blur holding
 * iOS Safari on a black screen, so the phone keeps the shared dialog's light
 * one.
 */
const CONSENT_OVERLAY =
  'z-[9999] bg-black/60 md:supports-backdrop-filter:backdrop-blur-sm'
const CONSENT_POPUP =
  'z-[9999] gap-0 rounded-[18px] border border-border bg-card p-6 text-card-foreground ring-0 shadow-[0_26px_60px_-34px_rgba(0,0,0,.85)] data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-[520px] sm:p-8'
/** Equal weight by rule: both choices are the same tile, only the words differ. */
const CONSENT_CHOICE =
  'flex flex-col items-start gap-0.5 rounded-xl border border-border px-4 py-3 text-left transition-colors hover:border-primary/50 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

export function FirstRunCard() {
  const consentDue = useConsentDue()
  const dismissed = useGetStartedDismissed()
  // Decided at mount: a profile that finished the old onboarding or the tour
  // is not new, and finishing the tour mid-session must not pop a checklist.
  const newProfile = useRef(isNewProfile()).current

  if (consentDue) return <ConsentCard />
  if (newProfile && !dismissed) return <GetStartedCard />
  return null
}

function ConsentCard() {
  const { t } = useTranslation()
  const popupRef = useRef<HTMLDivElement>(null)
  const choices = [
    { enabled: true, option: 'enabled' },
    { enabled: false, option: 'disabled' },
  ] as const
  return (
    // Controlled open with no way to change it but an answer: Escape and a
    // press on the scrim do nothing, and there is deliberately no close.
    <AlertDialog open onOpenChange={() => {}}>
      <AlertDialogContent
        className={CONSENT_POPUP}
        // Focus the dialog itself, not the first answer: a ring on Yes the
        // moment the page loads would be a nudge. Not `false` either, which
        // leaves focus wherever it was (inside a phone sheet, or the page)
        // and lets Tab walk out of a dialog that is meant to hold it.
        initialFocus={popupRef}
        overlayClassName={CONSENT_OVERLAY}
        ref={popupRef}
      >
        <div className="flex items-center gap-2">
          <AiOrb size="18px" />
          <span className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-primary">
            {t('onboarding.analytics.status')}
          </span>
        </div>
        <AlertDialogTitle className="mt-3 text-balance font-serif text-[24px] font-semibold leading-[1.12] tracking-[-0.02em] text-foreground">
          {t('onboarding.analytics.title')}
        </AlertDialogTitle>
        <AlertDialogDescription className="mt-2.5 text-pretty text-[13.5px] leading-relaxed text-muted-foreground">
          {t('onboarding.analytics.sub')}
        </AlertDialogDescription>
        <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
          {choices.map(({ enabled, option }) => (
            <button
              className={CONSENT_CHOICE}
              key={option}
              onClick={() => answerConsent(enabled)}
              type="button"
            >
              <span className="text-[13.5px] font-semibold text-foreground">
                {t(`onboarding.analytics.options.${option}.label`)}
              </span>
              <span className="text-[12px] leading-snug text-muted-foreground">
                {t(`onboarding.analytics.options.${option}.sub`)}
              </span>
            </button>
          ))}
        </div>
        <LegalNotice className="mt-4" kind="analytics" />
      </AlertDialogContent>
    </AlertDialog>
  )
}

function GetStartedCard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { session } = useOptimisticSession()
  const credentials = useCredentialsStore((s) => s.credentials)
  const wallets = useWalletsStore((s) => s.wallets)

  const done: Record<GetStartedItem, boolean> = {
    tour: isOnboardingComplete(),
    connect: credentials.length + wallets.length > 0,
    sign_in: Boolean(session),
  }
  const items: Array<GetStartedItem> = hasAppServer
    ? ['tour', 'connect', 'sign_in']
    : ['tour', 'connect']
  const allDone = items.every((item) => done[item])

  // Finished is dismissed: an all-ticked checklist is a card with nothing to
  // say, and it should not come back on the next launch either.
  const recorded = useRef(false)
  useEffect(() => {
    if (allDone && !recorded.current) {
      recorded.current = true
      dismissGetStarted()
    }
  }, [allDone])

  // Each row lands where its step is done, not next to it: Connect opens the
  // account-type picker itself rather than the page around it.
  const open = (item: GetStartedItem) => {
    track('get_started_item_opened', { item })
    if (item === 'tour') void navigate({ to: '/onboarding' })
    else if (item === 'connect')
      void navigate({ to: '/accounts', search: { add: true } })
    else void navigate({ to: '/sign-in' })
  }

  const label: Record<GetStartedItem, string> = {
    tour: t('firstRun.getStarted.tour'),
    connect: t('firstRun.getStarted.connect'),
    sign_in: t('firstRun.getStarted.signIn'),
  }

  return (
    <section
      aria-labelledby="first-run-get-started-title"
      className={CARD_FRAME}
    >
      <button
        aria-label={t('common.dismiss')}
        className="absolute right-2.5 top-2.5 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground"
        onClick={dismissGetStarted}
        type="button"
      >
        <X className="size-4" />
      </button>
      <h2
        className="pr-6 text-[14px] font-semibold"
        id="first-run-get-started-title"
      >
        {t('firstRun.getStarted.title')}
      </h2>
      <ul className="mt-2 flex flex-col gap-1">
        {items.map((item) => (
          <li key={item}>
            <button
              className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors hover:bg-muted/60 disabled:cursor-default disabled:hover:bg-transparent"
              disabled={done[item]}
              onClick={() => open(item)}
              type="button"
            >
              <span
                className={cn(
                  'flex size-[18px] flex-none items-center justify-center rounded-full border',
                  done[item]
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-muted-foreground/40',
                )}
              >
                {done[item] && <Check className="size-3" strokeWidth={3} />}
              </span>
              <span
                className={cn(
                  done[item] && 'text-muted-foreground line-through',
                )}
              >
                {label[item]}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
