// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ExternalLink, Info, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  INTELLIGENCE_PLANS,
  WEB_RESEARCH_CREDITS_PER_SEARCH,
} from '@pairlens/shared/billing-types'
import { Progress } from '@pairlens/ui/components/ui/progress'

import {
  SettingsBlock,
  SettingsButton,
  SettingsNote,
  SettingsPage,
  SettingsRow,
  SettingsRows,
  SettingsTitle,
} from './settings-kit'
import type { IntelligencePlanId } from '@pairlens/shared/billing-types'
import { CreditPackButtons } from '@/components/billing/intelligence-upsell'
import { LegalNotice } from '@/components/legal-links'
import {
  useBillingPortal,
  useBillingState,
  useIntelligenceCheckout,
} from '@/hooks/use-billing'
import { hostedAiEnabled } from '@/lib/hosted-ai'
import { toast } from '@/lib/messages'
import { useOptimisticSession } from '@/lib/session'

const PLAN_ORDER: Array<IntelligencePlanId> = ['pro', 'max']

const monthDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
  })

function Credits({ used, granted }: { used: number; granted: number }) {
  const { t } = useTranslation()
  return (
    <>
      <Progress value={Math.min(used, granted)} max={Math.max(granted, 1)} />
      <p className="mt-2 text-[13.5px] text-muted-foreground">
        {t('settings.billing.creditsUsed', {
          used: used.toLocaleString(),
          granted: granted.toLocaleString(),
        })}
      </p>
    </>
  )
}

/**
 * The hosted plan, in deployments that sell one: only reachable with
 * `VITE_PAIRLENS_HOSTED_AI` on. Connecting your own provider lives in the
 * assistant section in every build, so this page is the plan and nothing else.
 */
export function IntelligenceSection() {
  return hostedAiEnabled() ? <HostedPlan /> : null
}

function HostedPlan() {
  const { t } = useTranslation()
  const { session } = useOptimisticSession()
  const billing = useBillingState()
  const checkout = useIntelligenceCheckout()
  const portal = useBillingPortal()

  if (session && billing.isLoading) {
    return (
      <div className="flex h-32 items-center justify-center">
        <RefreshCw className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  const state = billing.data
  if (!session || !state || billing.isError || !state.billingEnabled) {
    return (
      <SettingsPage>
        <SettingsTitle
          title={t('settings.billing.title')}
          description={
            !session
              ? t('settings.billing.signInFirst')
              : !state || billing.isError
                ? t('settings.billing.loadError')
                : t('settings.billing.selfHosted')
          }
        />
      </SettingsPage>
    )
  }

  const plan = state.plan ? INTELLIGENCE_PLANS[state.plan] : null
  const periodEnd = state.periodEnd ? monthDay(state.periodEnd) : null
  const subscribe = (planId: IntelligencePlanId) => {
    checkout.mutate(planId, {
      onSuccess: () =>
        toast.info(t('settings.billing.checkoutOpened'), {
          description: t('settings.billing.checkoutOpenedDescription'),
        }),
      onError: () => toast.error(t('settings.billing.checkoutFailed')),
    })
  }

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('settings.billing.title')}
        description={t('settings.billing.description')}
      />
      <SettingsRows>
        <SettingsRow
          title={plan ? plan.label : t('settings.billing.freePlan')}
          description={
            !plan
              ? undefined
              : state.complimentary
                ? t('settings.billing.complimentary')
                : state.status === 'canceled' && periodEnd
                  ? t('settings.billing.endsOn', { date: periodEnd })
                  : t('settings.billing.active')
          }
        >
          {plan && !state.complimentary ? (
            <>
              <SettingsButton
                disabled={portal.isPending}
                onClick={() =>
                  portal.mutate(undefined, {
                    onError: () =>
                      toast.error(t('settings.billing.portalFailed')),
                  })
                }
              >
                {t('settings.billing.manage')}
                <ExternalLink className="size-3.5" />
              </SettingsButton>
              {state.plan === 'pro' ? (
                <SettingsButton
                  variant="default"
                  disabled={checkout.isPending}
                  onClick={() => subscribe('max')}
                >
                  {t('settings.billing.upgradeToMax')}
                </SettingsButton>
              ) : null}
            </>
          ) : null}
        </SettingsRow>
        {plan || state.complimentary
          ? null
          : PLAN_ORDER.map((planId) => {
              const offer = INTELLIGENCE_PLANS[planId]
              return (
                <SettingsRow
                  key={planId}
                  title={offer.label}
                  description={t('settings.billing.planCredits', {
                    credits: offer.monthlyCredits.toLocaleString(),
                  })}
                >
                  <SettingsButton
                    variant={planId === 'pro' ? 'default' : 'outline'}
                    disabled={checkout.isPending}
                    onClick={() => subscribe(planId)}
                  >
                    ${offer.priceUsdMonthly}
                    {t('settings.billing.perMonth')}
                  </SettingsButton>
                </SettingsRow>
              )
            })}
      </SettingsRows>
      {plan || state.complimentary ? null : (
        <>
          <SettingsNote icon={Info}>
            {t('settings.billing.taxNote')}
          </SettingsNote>
          <LegalNotice kind="checkout" className="mt-2 text-[13.5px]" />
        </>
      )}

      {/* Complimentary access isn't metered, so there is no meter to show. */}
      {plan && !state.complimentary ? (
        <SettingsBlock
          title={t('settings.billing.usageTitle')}
          description={t('settings.billing.usageDescription')}
        >
          <div className="mt-4">
            <Credits used={state.creditsUsed} granted={state.creditsGranted} />
          </div>
          <SettingsNote icon={Info}>
            {periodEnd
              ? `${t('settings.billing.resetsOn', { date: periodEnd })}. `
              : null}
            {t('settings.billing.webResearchNote', {
              credits: WEB_RESEARCH_CREDITS_PER_SEARCH,
            })}
          </SettingsNote>
        </SettingsBlock>
      ) : null}

      {/* Extra credits: one-time packs, on the Max plan only. */}
      {state.plan === 'max' && !state.complimentary ? (
        <SettingsBlock
          title={t('settings.billing.packsTitle')}
          description={t('settings.billing.packsDescription')}
        >
          <div className="mt-4 max-w-sm">
            <CreditPackButtons />
          </div>
          {state.packs?.map((pack) => (
            <div key={pack.purchasedAt} className="mt-4">
              <p className="mb-2 text-[15px] font-semibold">
                {t('settings.billing.packActive', {
                  credits: pack.credits.toLocaleString(),
                  date: monthDay(pack.expiresAt),
                })}
              </p>
              {pack.creditsUsed === undefined ? null : (
                <Credits used={pack.creditsUsed} granted={pack.credits} />
              )}
            </div>
          ))}
        </SettingsBlock>
      ) : null}

      <SettingsNote icon={Info} className="mt-6">
        {t('settings.billing.byokNote')}
      </SettingsNote>
    </SettingsPage>
  )
}
