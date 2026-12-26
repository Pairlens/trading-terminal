// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The store's filters, as one sentence: "Show me desks for any trader who
 * trades anything on any screen, made by anyone." The field wears the colour
 * of the class you ask for.
 */
import { Trans, useTranslation } from 'react-i18next'

import type { AskOption } from '@/components/chrome/ask-word'
import type {
  AssetClass,
  ScreenSize,
  TraderType,
} from '@/lib/workspace-store/types'
import { AskField, AskWord } from '@/components/chrome/ask-word'
import { deskHue } from '@/lib/workspace-store/desk-hue'
import {
  ASSET_CLASSES,
  SCREEN_SIZES,
  TRADER_TYPES,
} from '@/lib/workspace-store/catalog'
import { traderTypeDescription } from '@/lib/workspace-store/template-labels'

export type DeskSource = 'pairlens' | 'community' | 'mine'

export type DeskAsk = {
  trader: TraderType | 'any'
  asset: AssetClass | 'any'
  screen: ScreenSize | 'any'
  source: DeskSource | 'any'
}

export const ASK_ANYTHING: DeskAsk = {
  trader: 'any',
  asset: 'any',
  screen: 'any',
  source: 'any',
}

const SOURCES: ReadonlyArray<DeskSource> = ['pairlens', 'community', 'mine']

export function AskDesks({
  ask,
  onChange,
}: {
  ask: DeskAsk
  onChange: (ask: DeskAsk) => void
}) {
  const { t } = useTranslation()

  const traders: Array<AskOption<DeskAsk['trader']>> = [
    { value: 'any', label: t('workspaceStore.ask.trader.any') },
    ...TRADER_TYPES.map((value) => ({
      value,
      label: t(`workspaceStore.ask.trader.${value}`),
      hint: traderTypeDescription(t, value),
    })),
  ]
  const assets: Array<AskOption<DeskAsk['asset']>> = [
    { value: 'any', label: t('workspaceStore.ask.asset.any') },
    ...ASSET_CLASSES.map((value) => ({
      value,
      label: t(`workspaceStore.ask.asset.${value}`),
    })),
  ]
  const screens: Array<AskOption<DeskAsk['screen']>> = [
    { value: 'any', label: t('workspaceStore.ask.screen.any') },
    ...SCREEN_SIZES.map((value) => ({
      value,
      label: t(`workspaceStore.ask.screen.${value}`),
      hint: t(`workspaceStore.ask.columns.${value}`),
    })),
  ]
  const sources: Array<AskOption<DeskAsk['source']>> = [
    { value: 'any', label: t('workspaceStore.ask.source.any') },
    ...SOURCES.map((value) => ({
      value,
      label: t(`workspaceStore.ask.source.${value}`),
      ...(value === 'community'
        ? { hint: t('workspaceStore.communitySub') }
        : value === 'mine'
          ? { hint: t('workspaceStore.mineSub') }
          : {}),
    })),
  ]

  const hue = ask.asset === 'any' ? null : deskHue([ask.asset])

  return (
    <AskField
      fill={hue?.fill ?? 'var(--section-workspace-store)'}
      ink={hue?.ink ?? 'var(--ink)'}
    >
      <Trans
        i18nKey="workspaceStore.ask.sentence"
        components={{
          br: <br />,
          trader: (
            <AskWord
              label={t('workspaceStore.facet.trader')}
              value={ask.trader}
              options={traders}
              onChange={(trader) => onChange({ ...ask, trader })}
            />
          ),
          asset: (
            <AskWord
              label={t('workspaceStore.facet.asset')}
              value={ask.asset}
              options={assets}
              onChange={(asset) => onChange({ ...ask, asset })}
            />
          ),
          screen: (
            <AskWord
              label={t('workspaceStore.facet.screen')}
              value={ask.screen}
              options={screens}
              onChange={(screen) => onChange({ ...ask, screen })}
            />
          ),
          source: (
            <AskWord
              label={t('workspaceStore.source.label')}
              value={ask.source}
              options={sources}
              onChange={(source) => onChange({ ...ask, source })}
            />
          ),
        }}
      />
    </AskField>
  )
}
