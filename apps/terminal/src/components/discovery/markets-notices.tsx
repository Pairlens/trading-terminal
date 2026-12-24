// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the Markets panel says for a kind of market it cannot list, and where
 * those markets are instead.
 */
import { useMemo, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from '@tanstack/react-router'
import { Flame, Gem, Layers, Vote } from 'lucide-react'

import { NFT_DISCOVERY_TEMPLATE_ID } from '@pairlens/plugins/pairlens-nfts/workspaces'
import { PREDICTION_DISCOVERY_TEMPLATE_ID } from '@pairlens/plugins/pairlens-predictions/workspaces'

import {
  NoticeTiles,
  PaneNotice,
  PaneNoticeButton,
} from '@/components/panes/pane-notice'
import { track } from '@/lib/analytics-events'
import { workspaceAnalyticsKind } from '@/lib/analytics-panels'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { useLayout } from '@/lib/layout/context'
import { useRoutePresets } from '@/lib/layout/use-route-presets'
import { useWorkspace } from '@/lib/layout/workspace-context'
import { workspaceTemplateRegistry } from '@/lib/workspace-store/workspace-template-registry'

/**
 * The way to a class's own board.
 *
 * Whether that board EXISTS is a question about the plugin registry, not about
 * this route's menu: the board is a discovery preset, so on a pair route or a
 * custom workspace it is filtered out of `useRoutePresets` and reading
 * availability from there told the user to install a plugin they already had.
 * So: apply in place when this workspace offers it, send them to Discovery
 * with the board when it exists elsewhere, and only offer the Plugin Store
 * when the family is genuinely gone.
 */
function useOpenBoard(
  templateId: string,
  section: 'prediction' | 'nft',
): { exists: boolean; open: () => void } {
  const navigate = useNavigate()
  const { dispatch } = useLayout()
  const workspace = useWorkspace()
  const presets = useRoutePresets(workspace)
  const preset = presets[templateId]

  // The registry, not the route menu, is what knows the board is installed.
  const registryVersion = useSyncExternalStore(
    workspaceTemplateRegistry.subscribe,
    workspaceTemplateRegistry.getSnapshot,
    workspaceTemplateRegistry.getSnapshot,
  )
  const registered = useMemo(() => {
    void registryVersion
    return workspaceTemplateRegistry
      .getTemplates()
      .some((tpl) => tpl.id === templateId)
  }, [registryVersion, templateId])

  return {
    exists: Boolean(preset) || registered,
    open: () => {
      if (preset) {
        track('preset_applied', {
          preset: templateId,
          workspace: workspaceAnalyticsKind(workspace.storageKey),
        })
        dispatch({
          type: 'APPLY_PRESET',
          layout: structuredClone(preset.layout),
        })
        return
      }
      if (registered) {
        // The board is its section's default, so send the user to the section
        // rather than stamping the board over this one.
        void navigate({ to: '/', search: { section } })
        return
      }
      void navigate({ to: '/plugins' })
    },
  }
}

/**
 * Prediction outcomes are never in the catalog: they are born and resolved
 * daily. Saying where they ARE beats an empty grid that reads as "no
 * prediction markets exist".
 */
export function PredictionsNotice() {
  const { t } = useTranslation()
  const board = useOpenBoard(PREDICTION_DISCOVERY_TEMPLATE_ID, 'prediction')
  return (
    <PaneNotice
      art={
        <NoticeTiles
          a={{ src: '/posters/polymarket-market-connector.png' }}
          b={{ icon: Vote, fill: assetClassVisual('prediction').fill }}
        />
      }
      body={t('markets.predictionsEmptyBody')}
      title={t('markets.predictionsEmptyTitle')}
    >
      <PaneNoticeButton onClick={board.open}>
        {board.exists
          ? t('markets.predictionsBrowse')
          : t('markets.predictionsInstall')}
      </PaneNoticeButton>
    </PaneNotice>
  )
}

/** A collection has a floor and traits, not a quote, and a board built on it. */
export function NftsNotice() {
  const { t } = useTranslation()
  const board = useOpenBoard(NFT_DISCOVERY_TEMPLATE_ID, 'nft')
  return (
    <PaneNotice
      art={
        <NoticeTiles
          a={{ src: '/posters/opensea-nft-connector.png' }}
          b={{ icon: Gem, fill: assetClassVisual('nft').fill }}
        />
      }
      body={t('markets.nftsEmptyBody')}
      title={t('markets.nftsEmptyTitle')}
    >
      <PaneNoticeButton onClick={board.open}>
        {board.exists ? t('markets.nftsBrowse') : t('markets.nftsInstall')}
      </PaneNoticeButton>
    </PaneNotice>
  )
}

/**
 * No contract is known yet: the listings snapshot never arrived (offline, or a
 * build with no server) and no futures venue has been reached. An empty grid
 * would read as "no perpetual markets exist".
 */
export function PerpsNotice() {
  const { t } = useTranslation()
  return (
    <PaneNotice
      art={
        <NoticeTiles
          a={{ src: '/posters/binance-market-connector.png' }}
          b={{ icon: Layers, fill: assetClassVisual('perp').fill }}
        />
      }
      body={t('markets.futuresEmptyBody')}
      title={t('markets.futuresEmptyTitle')}
    />
  )
}

/** The chains' listings did not come, or came back with nothing worth a row. */
export function OnchainNotice({
  failed,
  onRetry,
}: {
  failed: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  return (
    <PaneNotice
      art={
        <NoticeTiles
          a={{ src: '/chains/solana.png' }}
          b={{ icon: Flame, fill: assetClassVisual('dex').fill }}
        />
      }
      body={failed ? t('poolMap.unavailableBody') : t('poolMap.emptyBody')}
      title={failed ? t('poolMap.unavailableTitle') : t('poolMap.emptyTitle')}
    >
      <PaneNoticeButton onClick={onRetry}>
        {t('poolMap.retry')}
      </PaneNoticeButton>
    </PaneNotice>
  )
}
