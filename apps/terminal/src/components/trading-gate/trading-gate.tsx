// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The "Before you trade" gate: at most two short screens, asked once.
 *
 *   1. Where do you trade from?  The country list, with a suggestion from
 *      this device preselected but not confirmed, and no "prefer not to say".
 *   2. The acknowledgments.      The same eight the Welcome tour used to ask,
 *      word for word, every one required, with the Terms & Conditions
 *      linked beside them.
 *
 * Only the missing half is asked: a profile with a declared country that
 * meets a Terms bump sees step 2 alone, and one that cleared its country in
 * Settings sees step 1 alone.
 *
 * Opened through `requestTradingSetup` (lib/trading-readiness.ts) by the
 * connect wizard, the attended order path, LP writes and bridges. Mounted
 * once, above both shells, so the phone and the desktop share it; the mobile
 * tree never imports it.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LEGAL_ACKNOWLEDGMENT_COUNT } from '@pairlens/shared/legal-acknowledgments'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { Button } from '@pairlens/ui/components/ui/button'

import type { TradingGateTrigger } from '@/lib/trading-readiness'
import type { CountrySuggestion } from '@/lib/location/location-suggestion'
import {
  CountryPicker,
  LegalCard,
} from '@/components/onboarding/spotlight/spotlight-bodies'
import { LegalLink } from '@/components/legal-links'
import { track } from '@/lib/analytics-events'
import { suggestCountry } from '@/lib/location/location-suggestion'
import {
  completeTradingSetup,
  getTradingReadiness,
  registerTradingGateHost,
  settleTradingSetup,
  useTradingGateRequest,
} from '@/lib/trading-readiness'

type GateStep = 'country' | 'terms'

/** First four ticked → the card turns to the second four, as it always has. */
const FLIP_DELAY_MS = 280
const FIRST_PAGE = [0, 1, 2, 3]

export function TradingGateHost() {
  const request = useTradingGateRequest()

  useEffect(() => registerTradingGateHost(), [])

  // Keyed per request so every opening starts clean: a half-ticked list from
  // a sheet the person closed last week is not an answer.
  if (!request) return null
  return <TradingGateDialog key={request.id} trigger={request.trigger} />
}

function TradingGateDialog({ trigger }: { trigger: TradingGateTrigger }) {
  const { t } = useTranslation()

  // Decided once, when the sheet opens: which halves are missing.
  const [steps] = useState<Array<GateStep>>(() => {
    const readiness = getTradingReadiness()
    const missing: Array<GateStep> = []
    if (readiness.country.kind !== 'declared') missing.push('country')
    if (!readiness.legalAccepted) missing.push('terms')
    return missing
  })
  const [index, setIndex] = useState(0)
  const step = steps[index] as GateStep | undefined

  const [country, setCountry] = useState<string | undefined>(undefined)
  const [suggestion, setSuggestion] = useState<CountrySuggestion | null>(null)
  const [accepted, setAccepted] = useState<Array<number>>([])
  const [page, setPage] = useState<0 | 1>(0)
  const cardRef = useRef<HTMLDivElement>(null)
  const flipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    track('trading_gate_shown', { trigger })
  }, [trigger])

  useEffect(() => () => clearTimeout(flipTimer.current), [])

  // Prefill only. The person still has to press Continue on it.
  useEffect(() => {
    if (!steps.includes('country')) return
    let cancelled = false
    void suggestCountry()
      .then((found) => {
        if (cancelled || !found) return
        setSuggestion(found)
        setCountry((current) => current ?? found.code)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [steps])

  const items = useMemo(
    () =>
      Array.from({ length: LEGAL_ACKNOWLEDGMENT_COUNT }, (_, i) =>
        t(`onboarding.legal.items.${i}`),
      ),
    [t],
  )

  // Nothing missing (a second request raced the first one's completion):
  // nothing to ask, so answer at once.
  useEffect(() => {
    if (steps.length === 0) settleTradingSetup(true)
  }, [steps])

  const toggle = (item: number) => {
    setAccepted((prev) => {
      const next = prev.includes(item)
        ? prev.filter((i) => i !== item)
        : [...prev, item]
      if (
        page === 0 &&
        !prev.includes(item) &&
        FIRST_PAGE.every((k) => next.includes(k))
      ) {
        clearTimeout(flipTimer.current)
        flipTimer.current = setTimeout(() => setPage(1), FLIP_DELAY_MS)
      }
      return next
    })
  }

  const abandon = () => {
    track('trading_gate_abandoned', { step: step ?? 'country' })
    settleTradingSetup(false)
  }

  const finish = () => {
    completeTradingSetup({
      ...(steps.includes('country') ? { country } : {}),
      acknowledged: steps.includes('terms'),
    })
    track('trading_gate_completed', { trigger })
    settleTradingSetup(true)
  }

  const next = () => {
    if (!step) return
    track('trading_gate_step_completed', { step })
    if (index < steps.length - 1) {
      setIndex(index + 1)
      return
    }
    finish()
  }

  if (!step) return null

  const canContinue =
    step === 'country'
      ? Boolean(country)
      : accepted.length === LEGAL_ACKNOWLEDGMENT_COUNT
  const isLast = index === steps.length - 1
  const showSuggested =
    step === 'country' && suggestion != null && country === suggestion.code

  return (
    <Dialog open onOpenChange={(open) => !open && abandon()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-[620px]">
        <DialogHeader className="gap-1.5">
          <p className="text-xs font-medium text-primary">
            {t('tradingGate.eyebrow')}
            {steps.length > 1 && (
              <span className="ml-2 font-normal text-muted-foreground">
                {t('tradingGate.step', {
                  current: index + 1,
                  total: steps.length,
                })}
              </span>
            )}
          </p>
          <DialogTitle className="text-lg">
            {step === 'country'
              ? t('onboarding.country.title')
              : t('onboarding.legal.title')}
          </DialogTitle>
          <DialogDescription>
            {step === 'country'
              ? t('onboarding.country.sub')
              : t('onboarding.legal.sub')}
          </DialogDescription>
          {index === 0 && (
            <p className="text-xs text-muted-foreground">
              {t('tradingGate.why')}
            </p>
          )}
        </DialogHeader>

        {step === 'country' ? (
          <div className="flex flex-col gap-2">
            <CountryPicker
              value={country}
              onSelect={setCountry}
              allowDecline={false}
            />
            {showSuggested && (
              <p className="text-center text-xs text-muted-foreground">
                {t('tradingGate.suggested')}
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <LegalCard
              cardRef={cardRef}
              items={items}
              accepted={accepted}
              page={page}
              onToggle={toggle}
              onFirstSet={() => setPage(0)}
            />
            <p className="text-center text-xs">
              <LegalLink doc="terms" />
            </p>
          </div>
        )}

        <DialogFooter>
          {index > 0 ? (
            <Button variant="outline" onClick={() => setIndex(index - 1)}>
              {t('onboarding.nav.back')}
            </Button>
          ) : (
            <Button variant="outline" onClick={abandon}>
              {t('tradingGate.notNow')}
            </Button>
          )}
          <Button disabled={!canContinue} onClick={next}>
            {step === 'terms' && isLast
              ? t('onboarding.nav.accept')
              : t('onboarding.nav.continue')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
