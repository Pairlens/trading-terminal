// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The notifications page before the first alert.
 *
 * Ranked, not listed. The two alerts most people came for are the first shelf
 * and are one sentence long; what needs conditions, or an event with no
 * sentence for it, is a flow, one shelf down. Whoever only wants "tell me when
 * BTC hits 100k" never has to learn what a step is.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { StarterEmptyState } from '../starter-empty-state'
import { AssistantAsk } from '../assistant/assistant-ask'
import { ScriptPicture } from '../builders/script-picture'
import { StepKinds } from '../builders/step-kinds'
import { NewAlertDialog } from './new-alert-dialog'
import {
  NOTIFICATION_TEMPLATES,
  TEMPLATE_MARKET,
  TEMPLATE_PAIR,
  applyNotificationTemplate,
} from './notification-templates'
import type { SimpleAlertKind } from '@pairlens/notification-engine/simple-alerts'
import { useNotificationStore } from '@/stores/notification-store'

export function NotificationsEmptyState() {
  const { t } = useTranslation()
  const createRule = useNotificationStore((s) => s.createRule)
  const selectRule = useNotificationStore((s) => s.selectRule)
  const startEditing = useNotificationStore((s) => s.startEditing)
  const [alertKind, setAlertKind] = useState<SimpleAlertKind | null>(null)

  const alerts = (['price-level', 'percent-move'] as const).map((kind) => ({
    id: kind,
    title: t(`notifications.simple.card.${kind}.title`),
    description: t(`notifications.simple.card.${kind}.description`),
    chips: [],
    picture: (
      <ScriptPicture
        kind={kind === 'price-level' ? 'level' : 'move'}
        hue="var(--section-notifications)"
        width={660}
        height={92}
      />
    ),
  }))

  const flows = NOTIFICATION_TEMPLATES.map((template) => ({
    id: template.id,
    title: t(`notifications.templates.${template.id}.title`, {
      defaultValue: template.title,
    }),
    description: t(`notifications.templates.${template.id}.description`, {
      defaultValue: template.description,
    }),
    chips: [],
    picture: (
      <StepKinds
        scope="notifications"
        size="md"
        types={template.steps.map((step) => step.type)}
      />
    ),
  }))

  const pickFlow = (id: string) => {
    const template = NOTIFICATION_TEMPLATES.find((one) => one.id === id)
    if (template) applyNotificationTemplate(template)
  }

  const startBlank = () => {
    const id = createRule(t('notifications.builder.emptyState.untitledRule'))
    selectRule(id)
    startEditing(id)
  }

  return (
    <>
      <StarterEmptyState
        section="notifications"
        title={t('notifications.builder.emptyState.title')}
        description={t('notifications.builder.emptyState.description')}
        ask={<AssistantAsk surface="notifications" />}
        shelves={[
          {
            label: t('notifications.simple.shelfLabel'),
            cards: alerts,
            onPick: (id) => setAlertKind(id as SimpleAlertKind),
          },
          {
            label: t('notifications.simple.flowShelfLabel'),
            cards: flows,
            onPick: pickFlow,
          },
        ]}
        actions={[
          {
            label: t('notifications.builder.emptyState.startBlank'),
            onClick: startBlank,
          },
        ]}
        footnote={t('notifications.builder.emptyState.footnote', {
          pair: TEMPLATE_PAIR,
          market: TEMPLATE_MARKET.toUpperCase(),
        })}
      />
      <NewAlertDialog
        open={alertKind !== null}
        onOpenChange={(next) => !next && setAlertKind(null)}
        defaultKind={alertKind ?? 'price-level'}
        onCreated={(id) => {
          selectRule(id)
          startEditing(id)
        }}
      />
    </>
  )
}
