// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a first launch draws over a terminal that is already live: the
 * analytics question first, then a short Get started checklist.
 *
 * The question BLOCKS: a dialog over a dimmed terminal (a sheet on a phone),
 * the same gate the marketing site uses, with no close button. It was a
 * corner card for one release, and people left it open, which also held
 * back every section tour (they wait for it). Yes and No still carry equal
 * weight, the Spanish regulator's reading of a fair first layer. The
 * checklist after it is a corner card (a sheet above the tab bar on a phone).
 *
 * Mounted once above both shells in `routes/_terminal.tsx`, so the phone gets
 * both without the mobile tree importing anything.
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from '@tanstack/react-router'
import { ArrowRight, Check, X } from 'lucide-react'

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'
import { cn } from '@pairlens/ui/lib/utils'

import { LegalNotice } from '@/components/legal-links'
import { useTipOnScreen } from '@/components/onboarding/use-section-tour'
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
import './first-run.css'

type GetStartedItem = 'tour' | 'connect' | 'sign_in'

/**
 * The checklist: in the corner beside the rail on the desktop, a sheet that
 * stands on the tab bar on the phone. z-48 puts it over the phone's sheets
 * (40) and timeframe popover (45), which are open on a first launch, and
 * under the tab bar (50) and every dialog.
 */
const CARD_FRAME =
  'first-run-card fixed inset-x-0 bottom-(--pl-tabbar-total,0px) z-[48] rounded-t-[28px] bg-solid p-3.5 pt-[22px] text-solid-foreground md:inset-x-auto md:bottom-5 md:left-[62px] md:w-[384px] md:rounded-[26px] md:rounded-bl-[7px] md:p-3.5 md:pt-5 md:shadow-2xl'

/**
 * Above everything a first launch can have open: the phone's overlays (60)
 * and a section tip (9998), which waits for this answer anyway. The scrim is
 * darker than a plain dialog's because it is a gate, and it does not blur: the
 * marketing site measured a full-screen blur holding iOS Safari on a black
 * screen.
 */
const CONSENT_OVERLAY = 'z-[9999] bg-background/80'
const CONSENT_POPUP =
  'z-[9999] block gap-0 rounded-[26px] bg-solid p-5 pt-6 text-solid-foreground ring-0 max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[94dvh] max-sm:max-w-none! max-sm:translate-y-0 max-sm:overflow-y-auto max-sm:rounded-b-none max-sm:pb-[max(20px,env(safe-area-inset-bottom))] sm:p-9 sm:pt-[34px] data-[size=default]:sm:max-w-[760px]'
/** Equal weight by rule: both choices are the same tile, only the words differ. */
const CONSENT_CHOICE =
  'flex min-h-[150px] cursor-pointer flex-col justify-between gap-3.5 rounded-[18px] bg-solid-foreground px-4 py-[18px] text-left text-solid outline-hidden transition-[translate] duration-150 focus-visible:ring-4 focus-visible:ring-field-iris active:translate-y-0.5 sm:min-h-[136px] sm:px-[22px] sm:py-5 motion-safe:sm:hover:-translate-y-1 motion-safe:sm:active:translate-y-0.5'

export function FirstRunCard() {
  const consentDue = useConsentDue()
  const dismissed = useGetStartedDismissed()
  // Decided at mount: a profile that finished the old onboarding or the tour
  // is not new, and finishing the tour mid-session must not pop a checklist.
  const newProfile = useRef(isNewProfile()).current

  // A tip about the page has the floor: the checklist comes in after it.
  const tip = useTipOnScreen()

  if (consentDue) return <ConsentCard />
  if (newProfile && !dismissed && !tip) return <GetStartedCard />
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
        <p className="text-[14.5px] font-semibold">
          {t('onboarding.analytics.status')}
        </p>
        <AlertDialogTitle className="mt-10 font-display text-[clamp(44px,16cqw,64px)] leading-[0.86] font-bold tracking-[-0.075em] text-balance text-inherit sm:mt-[52px] sm:text-[76px]">
          {t('onboarding.analytics.title')}
        </AlertDialogTitle>
        <AlertDialogDescription className="mt-4 max-w-[600px] text-base leading-[1.42] font-medium text-pretty text-inherit sm:mt-[18px] sm:text-[17px]">
          {t('onboarding.analytics.sub')}
        </AlertDialogDescription>
        <div className="mt-[22px] grid grid-cols-2 gap-[7px] sm:mt-7 sm:gap-2">
          {choices.map(({ enabled, option }) => (
            <button
              className={CONSENT_CHOICE}
              key={option}
              onClick={() => answerConsent(enabled)}
              type="button"
            >
              <span className="font-display text-[23px] leading-none font-semibold tracking-[-0.045em] sm:text-[25px]">
                {t(`onboarding.analytics.options.${option}.label`)}
              </span>
              <span className="text-[13.5px] leading-[1.36] font-medium sm:text-[14.5px]">
                {t(`onboarding.analytics.options.${option}.sub`)}
              </span>
            </button>
          ))}
        </div>
        <LegalNotice
          className="mt-4 text-[13.5px] font-medium text-inherit [&_a]:text-inherit [&_a]:decoration-current"
          kind="analytics"
        />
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
      <div className="flex items-start justify-between gap-2 pl-1.5">
        <h2
          className="font-display text-[40px] leading-[0.9] font-bold tracking-[-0.065em] md:text-[38px]"
          id="first-run-get-started-title"
        >
          {t('firstRun.getStarted.title')}
        </h2>
        <button
          aria-label={t('common.dismiss')}
          className="-mt-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-chip outline-hidden transition-colors hover:bg-solid-foreground/10 focus-visible:ring-2 focus-visible:ring-solid-foreground md:-mt-1.5 md:size-9"
          onClick={dismissGetStarted}
          type="button"
        >
          <X className="size-5" strokeWidth={2.25} />
        </button>
      </div>
      <div aria-hidden className="mt-3 flex gap-1 px-1.5 max-md:hidden">
        {items.map((item) => (
          <span
            className={cn(
              'h-[7px] flex-1 rounded-full',
              done[item] ? 'bg-solid-foreground' : 'bg-solid-foreground/15',
            )}
            key={item}
          />
        ))}
      </div>
      <ul className="mt-4 grid gap-[5px]">
        {items.map((item, i) => (
          <li key={item}>
            <button
              className="flex min-h-[58px] w-full cursor-pointer items-center gap-[13px] rounded-2xl bg-solid-foreground/8 py-1.5 pr-3.5 pl-3 text-left text-base leading-tight font-semibold outline-hidden transition-[background-color,translate] duration-150 focus-visible:ring-2 focus-visible:ring-solid-foreground enabled:hover:bg-solid-foreground/14 enabled:active:translate-y-0.5 disabled:cursor-default md:min-h-14 md:text-[15.5px]"
              disabled={done[item]}
              onClick={() => open(item)}
              type="button"
            >
              <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[11px] bg-solid-foreground font-display text-lg leading-none font-semibold text-solid md:size-8 md:rounded-[10px]">
                {done[item] ? (
                  <Check className="size-[18px]" strokeWidth={3} />
                ) : (
                  i + 1
                )}
              </span>
              <span
                className={cn(
                  'min-w-0 flex-1',
                  done[item] && 'line-through decoration-2',
                )}
              >
                {label[item]}
              </span>
              {done[item] ? null : (
                <ArrowRight
                  className="size-[18px] shrink-0"
                  strokeWidth={2.25}
                />
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
