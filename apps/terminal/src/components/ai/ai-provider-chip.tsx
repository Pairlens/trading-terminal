// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Which AI is answering": the chip at the top of the assistant.
 *
 * Once the AI is the user's own, which one is on the other end is something
 * they are owed at a glance: it is their bill and their data policy. The chip
 * shows its logo, the model and how hard it thinks, and opens the switch where
 * all three are changed.
 *
 * With nothing connected it is the way in: the same dialog the connect card
 * opens, reachable before a question has been typed.
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown } from 'lucide-react'
import { AI_EFFORTS } from '@pairlens/shared/ai-models'
import { cn } from '@pairlens/ui'

import { AiLogo } from './ai-switch'
import { effortWord } from './effort-words'
import { Roll } from './switch-motion'
import { useAiChoice, useLearnModel } from './use-ai-choice'
import { useAiName } from './use-ai-name'
import type { AiSwitcher } from './use-ai-switcher'
import type { AiConnectSurface } from '@/lib/analytics-events'
import { track } from '@/lib/analytics-events'
import { useAiSetupStore } from '@/stores/ai-setup-store'
import { useAssistantConversationsStore } from '@/stores/assistant-conversations-store'

export function AiProviderChip({
  switcher,
  surface = 'header',
  className,
}: {
  switcher: AiSwitcher
  surface?: Extract<AiConnectSurface, 'header' | 'mobile'>
  className?: string
}) {
  const { t } = useTranslation()
  const aiName = useAiName()
  const openSetup = useAiSetupStore((state) => state.open)
  const conversation = useAssistantConversationsStore((state) => state.activeId)
  const choice = useAiChoice(conversation)
  useLearnModel(choice)

  const level = choice?.effort ? AI_EFFORTS.indexOf(choice.effort) : -1
  const before = useRef(level)
  const down = level < before.current
  useEffect(() => {
    before.current = level
  }, [level])

  if (!choice) {
    return (
      <button
        type="button"
        data-testid="ai-provider-chip"
        className={cn('assistant-chip', className)}
        onClick={() => {
          track('ai_connect_prompt_shown', { surface, trigger: 'manual' })
          openSetup({ target: 'home', surface })
        }}
      >
        <span className="truncate">{t('aiConnect.chip.none')}</span>
      </button>
    )
  }

  const { manifest } = choice.provider
  const provider = aiName(manifest)
  // Until it has listed its models there is only an id, which is no name.
  const model = choice.unlisted ? '' : choice.model.name
  const effort = choice.effort ? effortWord(choice.effort, t) : ''
  // On the phone the second line is always there, so it is never empty.
  const second = effort || (surface === 'mobile' && model ? provider : '')

  return (
    <button
      ref={switcher.chipRef}
      type="button"
      data-testid="ai-provider-chip"
      data-size={surface === 'mobile' ? 'md' : 'sm'}
      aria-haspopup="dialog"
      aria-expanded={switcher.phase === 'open'}
      aria-label={
        !model
          ? t('aiSwitch.chip.provider', { provider })
          : effort
            ? t('aiSwitch.chip.full', {
                provider,
                model,
                effort: effort.toLowerCase(),
              })
            : t('aiSwitch.chip.model', { provider, model })
      }
      title={model ? `${provider} · ${model}` : provider}
      className={cn('assistant-chip ai-chip', className)}
      onClick={switcher.toggle}
    >
      <AiLogo
        id={manifest.id}
        name={manifest.name}
        icon={manifest.icon}
        size={surface === 'mobile' ? 28 : 20}
      />
      <Roll
        className="ai-chip-model"
        text={(model && choice.model.shortName) || model || provider}
        down={down}
      />
      {second ? (
        <Roll className="ai-chip-effort" text={second} down={down} />
      ) : null}
      <ChevronDown
        className="ai-chip-arrow"
        size={surface === 'mobile' ? 16 : 13}
        strokeWidth={2.25}
      />
    </button>
  )
}
