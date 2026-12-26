// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useIsMobile } from '@pairlens/ui'
import { INTELLIGENCE_PLANS } from '@pairlens/shared/billing-types'

import {
  Choice,
  Choices,
  SettingsBlock,
  SettingsButton,
  SettingsPage,
  SettingsTitle,
  THREE_UP,
} from './settings-kit'
import { TraderNotesBlock } from './trader-notes-block'
import type { AssistantPlacement } from '@/lib/assistant-core/placement'
import type { Persona } from '@/components/copilot/persona-menu'
import { AiSettingsCard } from '@/components/ai/ai-settings-card'
import { MemorySettings } from '@/components/assistant-memory/memory-settings'
import { PERSONA_OPTIONS } from '@/components/copilot/persona-menu'
import { useBillingPortal, useBillingState } from '@/hooks/use-billing'
import { usePersistedState } from '@/hooks/use-persisted-state'
import {
  ASSISTANT_PLACEMENT_VALUES,
  useAssistantPlacement,
} from '@/lib/assistant-core/placement'
import { hostedAiEnabled } from '@/lib/hosted-ai'
import { toast } from '@/lib/messages'

/**
 * A Record keyed by the union, rendered in ASSISTANT_PLACEMENT_VALUES order: a
 * fourth placement is a type error here until it has copy, and then it appears
 * without anyone editing the page.
 */
const PLACEMENTS: Record<
  AssistantPlacement,
  { labelKey: string; descKey: string }
> = {
  sidebar: {
    labelKey: 'settings.ai.placementSidebar',
    descKey: 'settings.ai.placementSidebarDescription',
  },
  bottom: {
    labelKey: 'settings.ai.placementBottom',
    descKey: 'settings.ai.placementBottomDescription',
  },
  floating: {
    labelKey: 'settings.ai.placementFloating',
    descKey: 'settings.ai.placementFloatingDescription',
  },
}

/** The same market, said three ways. */
const PERSONA_SAMPLES: Record<Persona, string> = {
  mentor: 'settings.ai.sampleMentor',
  balanced: 'settings.ai.sampleBalanced',
  technical: 'settings.ai.sampleTechnical',
}

export function AiSection() {
  const { t } = useTranslation()
  const isMobile = useIsMobile()
  const [placement, setPlacement] = useAssistantPlacement()
  // The copilot's old key, deliberately: a persona a user already picked
  // carries over to the assistant instead of silently resetting.
  const [persona, setPersona] = usePersistedState<Persona>(
    'copilot.persona',
    'balanced',
  )

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('aiConnect.settings.title')}
        description={t('aiConnect.settings.description')}
      />
      <AiSettingsCard />

      {hostedAiEnabled() ? null : <LegacyPlanCard />}

      <TraderNotesBlock />
      <MemorySettings />

      <SettingsBlock
        title={t('settings.ai.persona')}
        description={t('settings.ai.personaDescription')}
      >
        <Choices
          label={t('settings.ai.persona')}
          className={THREE_UP}
          value={persona}
          onChange={setPersona}
        >
          {PERSONA_OPTIONS.map((option) => (
            <Choice
              key={option.value}
              value={option.value}
              title={t(option.labelKey)}
              description={t(option.descriptionKey)}
            >
              <span className="mt-3 rounded-[15px] rounded-bl-[4px] bg-key px-[13px] pt-2.5 pb-3 text-[13.5px] leading-[1.4] font-medium text-foreground transition-colors group-data-checked/choice:bg-ink group-data-checked/choice:text-cream">
                {t(PERSONA_SAMPLES[option.value])}
              </span>
            </Choice>
          ))}
        </Choices>
      </SettingsBlock>

      {/* Placement is a desktop question. The phone renders none of the three
          surfaces, so there this control would sit doing nothing. */}
      {isMobile ? null : (
        <SettingsBlock
          title={t('settings.ai.placement')}
          description={t('settings.ai.placementDescription')}
        >
          <Choices
            label={t('settings.ai.placement')}
            className={THREE_UP}
            value={placement}
            onChange={setPlacement}
          >
            {ASSISTANT_PLACEMENT_VALUES.map((value) => (
              <Choice
                key={value}
                value={value}
                before={<PlacementPicture where={value} />}
                title={t(PLACEMENTS[value].labelKey)}
                description={t(PLACEMENTS[value].descKey)}
              />
            ))}
          </Choices>
        </SettingsBlock>
      )}
    </SettingsPage>
  )
}

/** The assistant's bubble, `s` wide, with its corner at x, y. */
const bubble = (x: number, y: number, s: number) =>
  `M${x + s / 2} ${y}a${s / 2} ${s / 2} 0 0 1 0 ${s}H${x + s * 0.18}a${s * 0.18} ${s * 0.18} 0 0 1-${s * 0.18}-${s * 0.18}V${y + s / 2}a${s / 2} ${s / 2} 0 0 1 ${s / 2}-${s / 2}z`

/** A terminal in miniature, with the assistant where you would find it. */
function PlacementPicture({ where }: { where: AssistantPlacement }) {
  const floor = where === 'bottom' ? 110 : 126
  const box = (
    x: number,
    y: number,
    width: number,
    height: number,
    fill: string,
    rx = 5,
  ) => (
    <rect
      key={`${x} ${y}`}
      x={x}
      y={y}
      width={width}
      height={height}
      rx={rx}
      className={fill}
    />
  )
  return (
    <svg
      viewBox="0 0 240 132"
      aria-hidden
      className="mb-[13px] block w-full rounded-[9px]"
    >
      {box(0, 0, 240, 132, 'fill-(--background)', 0)}
      {Array.from({ length: 8 }, (_, i) =>
        where === 'sidebar' && i === 2
          ? null
          : box(6, 8 + i * 13, 7, 7, 'fill-(--raised)', 2),
      )}
      {box(20, 6, 148, floor - 40, 'fill-(--card)')}
      {box(20, floor - 28, 148, 28, 'fill-(--card)')}
      {box(173, 6, 61, floor - 6, 'fill-(--card)')}
      {[44, 30, 38, 24, 34, 41, 28].map((width, i) =>
        box(179, 14 + i * 8, width, 3, 'fill-(--raised)', 1.5),
      )}
      {box(179, floor - 20, 49, 13, 'fill-(--up)', 4)}
      <path
        d="M28 62l14-6 12 5 14-16 12 4 16-20 14 9 12-8 18 6"
        fill="none"
        strokeWidth={2.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        className="stroke-(--quiet)"
      />
      {where === 'floating' ? (
        <>
          {box(137, 100, 90, 22, 'fill-(--field-iris)', 11)}
          {box(149, 108, 52, 5, 'fill-(--ink)', 2.5)}
          {box(207, 108, 8, 5, 'fill-(--ink)', 2.5)}
        </>
      ) : (
        <path
          d={where === 'sidebar' ? bubble(4, 32, 12) : bubble(24, 115, 12)}
          className="fill-(--field-iris)"
        />
      )}
      {where === 'bottom' ? box(41, 118, 74, 6, 'fill-(--key)', 3) : null}
    </svg>
  )
}

/**
 * The way out for an account that still pays for the hosted plan.
 *
 * A build that sells no hosted AI has no billing page (see
 * `HOSTED_AI_ONLY_SECTIONS`), and without this card a subscriber from before
 * the change would have no route to the Stripe portal from inside the app.
 * Renders nothing for everyone else: signed out, free, or complimentary.
 */
function LegacyPlanCard() {
  const { t } = useTranslation()
  const billing = useBillingState()
  const portal = useBillingPortal()
  const state = billing.data

  if (!state?.billingEnabled || !state.plan || state.complimentary) return null

  return (
    <section
      className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl bg-card py-4 pr-4 pl-5"
      data-testid="legacy-plan-card"
    >
      <div className="min-w-56 flex-1">
        <h3 className="font-display text-lg leading-[1.1] font-semibold tracking-[-0.035em]">
          {t('aiConnect.legacyPlan.title', {
            plan: INTELLIGENCE_PLANS[state.plan].label,
          })}
        </h3>
        <p className="mt-1 text-[13.5px] leading-[1.4] text-muted-foreground">
          {t('aiConnect.legacyPlan.body')}
        </p>
      </div>
      <SettingsButton
        className="bg-key hover:bg-lip"
        disabled={portal.isPending}
        onClick={() =>
          portal.mutate(undefined, {
            onError: () => toast.error(t('settings.billing.portalFailed')),
          })
        }
      >
        {t('settings.billing.manage')}
        <ExternalLink className="size-3.5" />
      </SettingsButton>
    </section>
  )
}
