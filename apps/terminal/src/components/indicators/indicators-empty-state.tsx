// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The script editor before the first script.
 *
 * Two shelves, because this one page writes both kinds: something to look at
 * on a chart, and something that can trade as a bot.
 */
import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { StarterEmptyState } from '../starter-empty-state'
import { AssistantAsk } from '../assistant/assistant-ask'
import { botTemplates, ensureBotTemplateScript } from '../bots/bot-templates'
import { ScriptPicture } from '../builders/script-picture'
import { SCRIPT_PICTURES } from '../builders/template-pictures'
import {
  applyIndicatorTemplate,
  indicatorTemplates,
} from './indicator-templates'
import type { StarterTemplate } from '../starter-empty-state'
import { toast } from '@/lib/messages'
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
  const [pendingId, setPendingId] = useState<string | null>(null)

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

  const pickIndicator = (id: string) => {
    const template = indicators.find((one) => one.id === id)
    if (template) applyIndicatorTemplate(template)
  }

  /**
   * A strategy is also registered, so the editor opens on one that can be
   * deployed right away. That starts Python, which is what the spinner is for.
   */
  const pickStrategy = (id: string) => {
    const template = strategies.find((one) => one.id === id)
    if (!template || pendingId) return
    setPendingId(id)
    ensureBotTemplateScript(template)
      .catch((err: unknown) => {
        toast.error(t('botsPage.templateFailed'), {
          description: err instanceof Error ? err.message : String(err),
        })
      })
      .finally(() => setPendingId(null))
  }

  return (
    <StarterEmptyState
      section="indicators"
      title={t('indicatorsPage.emptyTitle')}
      description={t('indicatorsPage.emptyDescription')}
      ask={<AssistantAsk surface="indicators" />}
      pendingId={pendingId}
      shelves={[
        {
          label: t('indicatorsPage.templatesIndicators'),
          cards: indicatorCards,
          onPick: pickIndicator,
        },
        {
          label: t('indicatorsPage.templatesStrategies'),
          cards: strategyCards,
          onPick: pickStrategy,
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
