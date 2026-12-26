// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowRight, Check, ReceiptText } from 'lucide-react'

import {
  CREDIT_PACKS,
  CREDIT_PACK_EXPIRY_DAYS,
  INTELLIGENCE_PLANS,
  isCreditPackId,
} from '@pairlens/shared/billing-types'
import type {
  CreditPackId,
  IntelligencePlanId,
} from '@pairlens/shared/billing-types'

import { AssistantMark } from '@/components/assistant-dock/assistant-mark'
import {
  LandingButton,
  LandingPage,
  LandingText,
} from '@/components/chrome/landing-page'

// Post-checkout landing — where Stripe redirects after a successful payment.
//
// Standalone on purpose: checkout usually completes in the system browser
// (the desktop app opens Stripe externally), so this page may load in a
// browser with no Pairlens state at all. It must NOT sit inside the
// _terminal layout, whose first-run gate would bounce a fresh profile to
// /onboarding — turning the "you just paid" moment into a setup wizard.
//
// The page only celebrates and points back to the app; activation itself is
// pull-based (the terminal refetches billing state on window focus).

type CheckoutSuccessSearch = {
  plan?: IntelligencePlanId
  pack?: CreditPackId
}

export const Route = createFileRoute('/checkout/success')({
  validateSearch: (search): CheckoutSuccessSearch => {
    const plan = search['plan']
    if (plan === 'pro' || plan === 'max') return { plan }
    const pack = search['pack']
    if (isCreditPackId(pack)) return { pack }
    return {}
  },
  component: CheckoutSuccessPage,
})

function CheckoutSuccessPage() {
  const { t, i18n } = useTranslation()
  const { plan: planId, pack: packId } = Route.useSearch()
  const plan = planId ? INTELLIGENCE_PLANS[planId] : null
  const pack = packId ? CREDIT_PACKS[packId] : null

  const title = pack
    ? t('routes.checkoutSuccess.titlePack', {
        credits: pack.credits.toLocaleString(i18n.language),
      })
    : plan
      ? t('routes.checkoutSuccess.titlePlan', { label: plan.label })
      : t('routes.checkoutSuccess.titleDefault')

  return (
    <LandingPage
      ground="iris"
      picture={
        <span className="relative">
          <AssistantMark size={88} className="bg-ink" />
          <Check
            className="text-cream absolute inset-0 m-auto size-10"
            strokeWidth={3}
            aria-hidden
          />
        </span>
      }
      title={title}
    >
      <LandingText>
        {pack
          ? t('routes.checkoutSuccess.bodyPack', {
              days: CREDIT_PACK_EXPIRY_DAYS,
            })
          : plan
            ? t('routes.checkoutSuccess.bodyPlanWithCredits', {
                credits: plan.monthlyCredits.toLocaleString(i18n.language),
              })
            : t('routes.checkoutSuccess.bodyPlanNoCredits')}
      </LandingText>
      <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
        <LandingButton className="mt-0" render={<Link to="/" />}>
          {t('routes.checkoutSuccess.openTerminal')}
          <ArrowRight aria-hidden />
        </LandingButton>
        <p className="text-[14px] font-medium">
          {t('routes.checkoutSuccess.closeTabHint')}
        </p>
      </div>
      <p className="mt-7 flex items-start gap-2 text-[13px] leading-snug">
        <ReceiptText className="mt-px size-4 shrink-0" aria-hidden />
        {t('routes.checkoutSuccess.receiptHint')}
      </p>
    </LandingPage>
  )
}
