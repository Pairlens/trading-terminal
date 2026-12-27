// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The bots page before the first bot.
 *
 * A ready-made strategy opens the page that writes a bot with that strategy
 * already in the sentence, so what it would have done is on screen before
 * anything exists.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { StarterEmptyState } from '../starter-empty-state'
import { AssistantAsk } from '../assistant/assistant-ask'
import { ScriptPicture } from '../builders/script-picture'
import { SCRIPT_PICTURES } from '../builders/template-pictures'
import { useStrategyChoices } from './bot-strategies'
import { botTemplates } from './bot-templates'
import { CREATE_BLANK } from './bot-display'

export function BotsEmptyState({
  onCreate,
}: {
  /** Open the page that writes a bot, on a strategy or on none. */
  onCreate: (create: string) => void
}) {
  const { t } = useTranslation()
  const { mine, ready } = useStrategyChoices()

  const cards = useMemo(
    () =>
      botTemplates(t).map((template) => ({
        ...template,
        picture: (
          <ScriptPicture
            kind={SCRIPT_PICTURES[template.id]}
            hue="var(--section-bots)"
            className="aspect-[2.3] max-h-[34vh] min-h-[170px]"
          />
        ),
      })),
    [t],
  )

  const pick = (id: string) => {
    const title = cards.find((card) => card.id === id)?.title
    // Taken before, it is one of their own scripts and goes by that id.
    const choice = [...mine, ...ready].find((one) => one.name === title)
    onCreate(choice?.id ?? CREATE_BLANK)
  }

  return (
    <StarterEmptyState
      section="bots"
      title={t('botsPage.emptyHeadline')}
      description={t('botsPage.emptyDescription')}
      ask={<AssistantAsk surface="bots" />}
      shelves={[{ label: t('botsPage.groupTemplates'), cards, onPick: pick }]}
      actions={[
        { label: t('botsPage.newBot'), onClick: () => onCreate(CREATE_BLANK) },
      ]}
      // Where bots run has to be read once, before the first one exists.
      footnote={t('botsPage.localBody')}
    />
  )
}
