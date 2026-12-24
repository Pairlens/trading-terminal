// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { ArrowLeftRight, KeyRound, Plug, ShieldAlert } from 'lucide-react'

import { AlertDialogAction } from '@pairlens/ui/components/ui/alert-dialog'

import {
  PluginQuestion,
  QUESTION_ACTION,
  QuestionAside,
} from './plugin-question'
import { usePendingQuestion } from './use-pending-question'
import type { ReactNode } from 'react'
import type { PluginFace } from './plugin-question'

export type FullTrustTarget = PluginFace & { name: string; author?: string }

/**
 * Shared "grant full trust?" question. `requestFullTrust({ name })` resolves to
 * the user's decision; render `dialog` somewhere in the tree. Full trust means
 * the plugin runs in the main app realm with no sandbox, so what that opens up
 * takes as much room as the question.
 */
export function useFullTrustConsent(): {
  requestFullTrust: (target: FullTrustTarget) => Promise<boolean>
  dialog: ReactNode
} {
  const { t } = useTranslation()
  const { target, open, ask, settle } = usePendingQuestion<FullTrustTarget>()

  const dialog = (
    <PluginQuestion
      open={open}
      onRefuse={() => settle(false)}
      face={target ?? undefined}
      title={t('pluginStore.fullTrust.title', { name: target?.name ?? '' })}
      description={t('pluginStore.fullTrust.description')}
      refuse={t('common.cancel')}
      action={
        <AlertDialogAction
          variant="solid"
          className={QUESTION_ACTION}
          onClick={() => settle(true)}
        >
          {t('pluginStore.fullTrust.grant')}
        </AlertDialogAction>
      }
      aside={
        <QuestionAside
          className="bg-field-gold text-ink"
          icon={ShieldAlert}
          title={t('pluginStore.fullTrust.itCan')}
          items={[
            { icon: Plug, text: t('pluginStore.fullTrust.grantPlugins') },
            {
              icon: KeyRound,
              text: t('pluginStore.fullTrust.grantCredentials'),
            },
            {
              icon: ArrowLeftRight,
              text: t('pluginStore.fullTrust.grantTrading'),
            },
          ]}
        />
      }
    >
      {/* Two keys, not a concatenated tail: the author clause carries the
          sentence's subject in several languages, so it cannot be bolted on
          after a full stop. */}
      <p className="mt-3.5 text-[14.5px] leading-[1.45] font-medium text-pretty">
        {target?.author
          ? t('pluginStore.fullTrust.trustNoteAuthor', {
              author: target.author,
            })
          : t('pluginStore.fullTrust.trustNote')}
      </p>
    </PluginQuestion>
  )

  return { requestFullTrust: ask, dialog }
}
