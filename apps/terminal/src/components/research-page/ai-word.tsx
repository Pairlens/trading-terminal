// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "It takes Opus 5.6, medium effort about 4 minutes": which AI does it, said
 * before anything starts, as a word that opens the same switch as in the chat.
 */
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import type { AiSwitcher } from '@/components/ai/use-ai-switcher'
import type { AiChoice } from '@/lib/ai/ai-choice'
import { AiLogo, AiSwitch } from '@/components/ai/ai-switch'
import { useLearnModel } from '@/components/ai/use-ai-choice'
import { useAiName } from '@/components/ai/use-ai-name'
import { aiText } from '@/components/research-page/words'
import { RESEARCH_AI } from '@/lib/research/desk'

/** The name a sentence uses. A model that has not said its name is its maker. */
export function useAiWords(choice: AiChoice | null): string {
  const { t, i18n } = useTranslation()
  const aiName = useAiName()
  if (!choice) return ''
  const { provider, model, effort, unlisted } = choice
  return aiText(
    t,
    {
      modelName:
        unlisted || !model.name ? aiName(provider.manifest) : model.name,
      effort,
    },
    i18n.language,
  )
}

export function AiWord({
  choice,
  switcher,
}: {
  choice: AiChoice
  switcher: AiSwitcher
}) {
  const { t } = useTranslation()
  useLearnModel(choice)
  const words = useAiWords(choice)
  const { manifest } = choice.provider
  return (
    <button
      ref={switcher.chipRef}
      type="button"
      className="rs-word"
      aria-haspopup="dialog"
      aria-expanded={switcher.phase === 'open'}
      aria-label={`${t('researchPage.ask.aiLabel')}: ${words}`}
      onClick={switcher.toggle}
    >
      <AiLogo
        id={manifest.id}
        name={manifest.name}
        icon={manifest.icon}
        size={22}
      />
      <span>{words}</span>
    </button>
  )
}

/**
 * The panel, on the side of the word where there is room for it. A sheet over
 * all of it on a phone.
 */
export function AiPanel({
  choice,
  switcher,
  sheet,
  end = false,
}: {
  choice: AiChoice
  switcher: AiSwitcher
  /** The word is at the right edge, so the panel ends where it ends. */
  end?: boolean
  /** On a phone: what the sheet covers. */
  sheet?: HTMLElement | null
}) {
  if (switcher.phase === 'shut') return null
  const panel = (
    <AiSwitch
      switcher={switcher}
      conversationId={RESEARCH_AI}
      choice={choice}
      answeredBy={null}
      busy={false}
      size={sheet ? 'md' : 'sm'}
      surface={sheet ? 'mobile' : 'research'}
    />
  )
  if (sheet) return createPortal(panel, sheet)
  const chip = switcher.chipRef.current
  const height = Math.min(switcher.room ?? 420, 560)
  const box = chip?.getBoundingClientRect()
  const above =
    box !== undefined &&
    box.bottom + height + 18 > window.innerHeight &&
    box.top > window.innerHeight - box.bottom
  return (
    <div
      className={cn(
        'rs-hang rs-ai-room absolute! z-20',
        end ? 'right-0' : 'left-0',
      )}
      style={{
        top: !chip
          ? 0
          : above
            ? chip.offsetTop - height - 6
            : chip.offsetTop + chip.offsetHeight + 6,
        height,
      }}
    >
      {panel}
    </div>
  )
}
