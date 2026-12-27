// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The optional Welcome tour: eleven pages, one colour each, that wipe over
 * each other. This file is the frame around them: which page it is, the way
 * on and back, and what is kept at the end.
 *
 * It asks nothing that gates anything. The country and the acknowledgments
 * belong to "Before you trade", analytics to the first question of all.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'

import { AccountPage, AccountSignIn } from './spotlight-account'
import { CurrencyPage, LanguagePage, ThemePage } from './spotlight-bodies'
import {
  AssistantPage,
  ClassesPage,
  PrivacyPage,
  RoutingPage,
  WorkspacesPage,
} from './story-scenes'
import { ReadyPage, WelcomePage } from './welcome-statue'
import { useOnboardingThemes } from './onboarding-themes'
import { STEPS } from './spotlight-steps'
import type { ReceiptLine } from './welcome-statue'
import type { ColorMode } from '@/lib/settings/color-mode'
// The one mobile-owned module the desktop onboarding touches: the viewport
// gate that picks the phone's drawing (see the barrel's contract).
import { useViewportMode } from '@/mobile'
import { EntryMark } from '@/components/entry/entry-mark'
import { OrderButton } from '@/components/terminal/order-button/order-button'
import { useNeedsTitlebar } from '@/components/tauri-drag-region'
import { SUPPORTED_LANGUAGES, applyLanguage } from '@/lib/settings/languages'
import { useDisplayCurrency } from '@/hooks/use-display-currency'
import { analyticsSetting } from '@/lib/analytics'
import { track } from '@/lib/analytics-events'
import { hasAppServer } from '@/lib/auth-client'
import { countryFlag, countryName } from '@/lib/countries'
import { currencyName } from '@/lib/currency-name'
import { walkIn } from '@/lib/motion/walk-in'
import {
  markOnboardingComplete,
  saveOnboardingSelections,
} from '@/lib/onboarding-state'
import { getCountryState } from '@/lib/region-settings'
import { useOptimisticSession } from '@/lib/session'
import { shownThemeId } from '@/lib/theme/house-theme'
import { warmTerminalRoutes } from '@/lib/warm-terminal'

import '@/components/entry/entry.css'
import './spotlight.css'

/** The page that is left stays put while the next one wipes over it. */
const WIPE_S = 0.6
/** As long as a real order asks for on a live account, near enough. */
const HOLD_MS = 900
/** Keys these take for themselves. */
const KEEPS_ARROWS = 'input, [role=slider], [data-game], [contenteditable]'

/** Without a server there is no account to offer. */
const PAGES = STEPS.filter((step) => step.id !== 'account' || hasAppServer)

export function OnboardingSpotlight() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const router = useRouter()
  const phone = useViewportMode() === 'mobile'
  const needsTitlebar = useNeedsTitlebar()
  const { theme: mode = 'dark', setTheme, resolvedTheme } = useTheme()
  const { currency, setCurrency, option } = useDisplayCurrency()
  const { session } = useOptimisticSession()
  const stage = useRef<HTMLDivElement>(null)

  const [turn, setTurn] = useState({ at: 0, count: 0, back: false })
  const [signingIn, setSigningIn] = useState(false)
  const step = PAGES[turn.at]
  const isLast = turn.at === PAGES.length - 1

  const themes = useOnboardingThemes(turn.at > 0)

  const goTo = useCallback((next: number) => {
    setTurn((now) =>
      next === now.at || next < 0 || next >= PAGES.length
        ? now
        : { at: next, count: now.count + 1, back: next < now.at },
    )
  }, [])
  const goOn = () => goTo(turn.at + 1)
  const goBack = () => goTo(turn.at - 1)

  useEffect(() => {
    track('onboarding_step_viewed', { step: step.id })
  }, [step.id])

  // One page from the end, start pulling the terminal down: the tour has one
  // exit and it is `/`, so by here that is not a guess.
  useEffect(() => {
    if (turn.at >= PAGES.length - 2) warmTerminalRoutes(router)
  }, [router, turn.at])

  useEffect(() => {
    if (signingIn) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey) return
      const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
      if (!move) return
      if ((event.target as Element | null)?.closest?.(KEEPS_ARROWS)) return
      goTo(turn.at + move)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goTo, signingIn, turn.at])

  const skip = () => {
    track('onboarding_skipped', { step: step.id })
    void navigate({ to: '/', replace: true })
  }

  const colorMode: ColorMode =
    mode === 'light' || mode === 'system' ? mode : 'dark'

  const enter = () => {
    saveOnboardingSelections({
      language: i18n.language,
      currency,
      theme: colorMode,
      palette: themes.activeThemeId,
    })
    markOnboardingComplete()
    track('onboarding_completed')
    void walkIn(stage.current, () => navigate({ to: '/', replace: true }))
  }

  const lines = useMemo((): Array<ReceiptLine> => {
    // Country and analytics are not asked here; the receipt reports what the
    // device already holds, from the gate and the first question.
    const country = getCountryState()
    const shown = shownThemeId(themes.activeThemeId)
    return [
      {
        label: t('onboarding.summary.labels.language'),
        value:
          SUPPORTED_LANGUAGES.find((l) => l.code === i18n.language)
            ?.nativeName ?? 'English',
      },
      ...(country.kind === 'declared'
        ? [
            {
              label: t('onboarding.summary.labels.country'),
              value: `${countryFlag(country.code)} ${countryName(country.code, i18n.language)}`,
            },
          ]
        : []),
      {
        label: t('onboarding.summary.labels.currency'),
        value: currencyName(currency, option.label, i18n.language),
      },
      {
        label: t('onboarding.summary.labels.theme'),
        value: t(`onboarding.themeStep.${colorMode}`),
      },
      {
        label: t('onboarding.summary.labels.palette'),
        value:
          themes.themes.find((theme) => theme.id === shown)?.name ?? 'Pairlens',
      },
      {
        label: t('onboarding.summary.labels.analytics'),
        value: t(
          analyticsSetting.get()
            ? 'onboarding.analytics.on'
            : 'onboarding.analytics.off',
        ),
      },
    ]
  }, [
    colorMode,
    currency,
    i18n.language,
    option.label,
    t,
    themes.activeThemeId,
    themes.themes,
  ])

  const page = () => {
    switch (step.id) {
      case 'language':
        return (
          <LanguagePage
            value={i18n.language}
            onPick={(code) => void applyLanguage(code)}
          />
        )
      case 'welcome':
        return <WelcomePage phone={phone} />
      case 'oneTerminal':
        return <ClassesPage />
      case 'routing':
        return <RoutingPage phone={phone} />
      case 'currency':
        return <CurrencyPage value={currency} onPick={setCurrency} />
      case 'copilot':
        return <AssistantPage />
      case 'themeStep':
        return (
          <ThemePage
            mode={colorMode}
            onMode={setTheme}
            isDark={resolvedTheme !== 'light'}
            themes={themes}
          />
        )
      case 'workspaces':
        return <WorkspacesPage phone={phone} />
      case 'privacy':
        return <PrivacyPage />
      case 'account':
        return <AccountPage signedInAs={session?.user.email ?? null} />
      case 'summary':
        return <ReadyPage phone={phone} lines={lines} />
    }
  }

  const offersAccount = step.id === 'account' && !session

  return (
    <div ref={stage} className="entry-stage fixed inset-0 overflow-hidden">
      {needsTitlebar && (
        <div
          data-tauri-drag-region
          className="fixed inset-x-0 top-0 z-[9999] h-8"
        />
      )}
      <div
        className="tour"
        data-phone={phone ? '' : undefined}
        data-titlebar={needsTitlebar ? '' : undefined}
        data-step={step.id}
        data-ground={step.ground}
      >
        <div className="tour-pages" inert={signingIn}>
          <AnimatePresence initial={false}>
            <motion.section
              key={step.id}
              className="tour-page entry-wipe"
              data-ground={step.ground}
              data-page={step.id}
              data-back={turn.back ? '' : undefined}
              aria-label={t('sectionTours.stepOf', {
                step: turn.at + 1,
                total: PAGES.length,
              })}
              // It does not move: it only has to be there until it is covered.
              initial={false}
              exit={{ opacity: 0.999, transition: { duration: WIPE_S } }}
              style={{ zIndex: turn.count }}
            >
              {page()}
            </motion.section>
          </AnimatePresence>
        </div>

        <header className="tour-top" inert={signingIn} data-leaves="">
          <EntryMark className="tour-mark" />
          <nav aria-label={t('onboarding.nav.pages')}>
            {PAGES.map((one, i) => (
              <button
                key={one.id}
                type="button"
                aria-label={t('sectionTours.stepOf', {
                  step: i + 1,
                  total: PAGES.length,
                })}
                aria-current={i === turn.at ? 'step' : undefined}
                data-done={i <= turn.at ? '' : undefined}
                onClick={() => goTo(i)}
              >
                <i />
              </button>
            ))}
          </nav>
          {!isLast && (
            <button type="button" className="tour-skip" onClick={skip}>
              {t('onboarding.nav.skip')}
            </button>
          )}
        </header>

        <footer className="tour-foot" inert={signingIn} data-leaves="">
          {isLast ? (
            <OrderButton
              className="tour-enter"
              label={t('onboarding.nav.enter')}
              tone="paper"
              holdMs={HOLD_MS}
              slide={phone}
              sentLabel={t('onboarding.nav.welcome')}
              onConfirm={() => Promise.resolve(true)}
              onDone={enter}
            />
          ) : (
            <button
              type="button"
              className="tour-next"
              onClick={() => (offersAccount ? setSigningIn(true) : goOn())}
            >
              {t(
                step.id === 'welcome'
                  ? 'onboarding.nav.begin'
                  : offersAccount
                    ? 'onboarding.account.create'
                    : 'onboarding.nav.continue',
              )}
              <ArrowRight strokeWidth={2.5} aria-hidden />
            </button>
          )}
          {offersAccount && (
            <button type="button" className="tour-without" onClick={goOn}>
              {t('onboarding.account.skip')}
            </button>
          )}
          {turn.at > 0 && (
            <button
              type="button"
              className="tour-back"
              aria-label={phone ? t('onboarding.nav.back') : undefined}
              onClick={goBack}
            >
              {phone ? (
                <ChevronLeft strokeWidth={2.5} aria-hidden />
              ) : (
                t('onboarding.nav.back')
              )}
            </button>
          )}
        </footer>

        {signingIn && (
          <AccountSignIn
            onBack={() => setSigningIn(false)}
            onDone={() => {
              setSigningIn(false)
              goOn()
            }}
          />
        )}
      </div>
    </div>
  )
}
