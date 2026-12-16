// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The one card a first launch shows, drawn over a terminal that is already
 * live: the analytics question first, then a short Get started checklist.
 *
 * Non-blocking by decision. The terminal behind it works the whole time; the
 * card waits in a corner (above the tab bar on a phone). Yes and No carry
 * equal weight, the Spanish regulator's reading of a fair first layer.
 *
 * Mounted once above both shells in `routes/_terminal.tsx`, so the phone gets
 * it without the mobile tree importing anything.
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from '@tanstack/react-router'
import { Check, X } from 'lucide-react'

import { Button } from '@pairlens/ui/components/ui/button'
import { cn } from '@pairlens/ui/lib/utils'

import { LegalNotice } from '@/components/legal-links'
import { track } from '@/lib/analytics-events'
import { hasAppServer } from '@/lib/auth-client'
import { useOptimisticSession } from '@/lib/session'
import {
  answerConsent,
  dismissConsent,
  dismissGetStarted,
  isNewProfile,
  useConsentCardDue,
  useGetStartedDismissed,
} from '@/lib/first-run'
import { isOnboardingComplete } from '@/lib/onboarding-state'
import { useCredentialsStore } from '@/stores/credentials-store'
import { useWalletsStore } from '@/stores/wallets-store'

type GetStartedItem = 'tour' | 'connect' | 'sign_in'

/**
 * Corner on the desktop, above the tab bar on the phone. z-48 puts it over the
 * phone's sheets (40) and timeframe popover (45), which are open on a first
 * launch, and under the tab bar (50) and every dialog.
 */
const CARD_FRAME =
  'fixed z-[48] w-auto max-w-[360px] rounded-[14px] border border-border bg-card p-4 text-card-foreground shadow-[0_24px_60px_-30px_rgba(0,0,0,.7)] inset-x-3 bottom-[calc(var(--pl-tabbar-total,0px)+8px)] md:inset-x-auto md:bottom-10 md:left-[72px] md:w-[340px]'

export function FirstRunCard() {
  const consentDue = useConsentCardDue()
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
  return (
    <section
      aria-labelledby="first-run-consent-title"
      className={CARD_FRAME}
      role="dialog"
    >
      <button
        aria-label={t('common.dismiss')}
        className="absolute right-2.5 top-2.5 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground"
        onClick={dismissConsent}
        type="button"
      >
        <X className="size-4" />
      </button>
      <h2
        className="pr-6 text-[14px] font-semibold"
        id="first-run-consent-title"
      >
        {t('onboarding.analytics.title')}
      </h2>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        {t('onboarding.analytics.sub')}
      </p>
      {/* Stacked, not side by side: the labels run long in most locales and
          two equal full-width buttons keep the answers equally weighted. */}
      <div className="mt-3 flex flex-col gap-2">
        <Button
          className="h-auto min-h-8 w-full whitespace-normal py-1.5"
          onClick={() => answerConsent(true)}
          size="sm"
          variant="outline"
        >
          {t('onboarding.analytics.options.enabled.label')}
        </Button>
        <Button
          className="h-auto min-h-8 w-full whitespace-normal py-1.5"
          onClick={() => answerConsent(false)}
          size="sm"
          variant="outline"
        >
          {t('onboarding.analytics.options.disabled.label')}
        </Button>
      </div>
      <LegalNotice className="mt-2.5" kind="analytics" />
    </section>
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
