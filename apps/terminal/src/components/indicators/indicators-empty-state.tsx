// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The script editor before the first script.
 *
 * Two shelves, because this one page writes both kinds: something to look at
 * on a chart, and something that can trade as a bot.
 */
import { useMemo } from 'react'
import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { StarterEmptyState } from '../starter-empty-state'
import { AssistantAsk } from '../assistant/assistant-ask'
import { botTemplates } from '../bots/bot-templates'
import { ScriptPicture } from '../builders/script-picture'
import { SCRIPT_PICTURES } from '../builders/template-pictures'
import { applyTemplate, indicatorTemplates } from './indicator-templates'
import type { BotTemplate } from '../bots/bot-templates'
import type { StarterTemplate } from '../starter-empty-state'
import type { IndicatorTemplate } from './indicator-templates'
import { BLANK_SCRIPT } from '@/lib/python/examples'
import { useIndicatorScriptsStore } from '@/stores/indicator-scripts-store'

const HUE = 'var(--section-indicators)'

/** Six in a row, and three. */
const INDICATOR = 'aspect-[2.1] max-h-[17vh] min-h-[104px]'
const STRATEGY = 'aspect-[3.6] max-h-[20vh] min-h-[124px]'

/** The words on a card are enough here; what the script imports is not. */
const card = (template: StarterTemplate, className: string) => ({
  ...template,
  chips: [],
  picture: (
    <ScriptPicture
      kind={SCRIPT_PICTURES[template.id]}
      hue={HUE}
      className={className}
    />
  ),
})

export function IndicatorsEmptyState({ onImport }: { onImport: () => void }) {
  const { t } = useTranslation()
  const createScript = useIndicatorScriptsStore((s) => s.createScript)

  const indicators = useMemo(() => indicatorTemplates(t), [t])
  const strategies = useMemo(() => botTemplates(t), [t])
  const indicatorCards = useMemo(
    () => indicators.map((template) => card(template, INDICATOR)),
    [indicators],
  )
  const strategyCards = useMemo(
    () => strategies.map((template) => card(template, STRATEGY)),
    [strategies],
  )

  // Either kind draws itself once it is open. A strategy can be deployed from
  // that moment on.
  const pick =
    (from: Array<IndicatorTemplate | BotTemplate>) => (id: string) => {
      const template = from.find((one) => one.id === id)
      if (template) applyTemplate(template)
    }

  return (
    <StarterEmptyState
      section="indicators"
      title={t('indicatorsPage.emptyTitle')}
      description={t('indicatorsPage.emptyDescription')}
      ask={<AssistantAsk surface="indicators" />}
      shelves={[
        {
          label: t('indicatorsPage.templatesIndicators'),
          cards: indicatorCards,
          onPick: pick(indicators),
        },
        {
          label: t('indicatorsPage.templatesStrategies'),
          cards: strategyCards,
          onPick: pick(strategies),
        },
      ]}
      actions={[
        {
          label: t('indicatorsPage.importTitle'),
          icon: Download,
          onClick: onImport,
        },
        {
          label: t('indicatorsPage.startFromScratch'),
          onClick: () =>
            createScript(t('indicatorsPage.blankName'), BLANK_SCRIPT),
        },
      ]}
      footnote={t('indicatorsPage.emptyFootnote')}
    />
  )
}
