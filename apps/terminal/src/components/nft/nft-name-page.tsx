// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A collection that was addressed by its OpenSea name instead of its contract.
 *
 * Search is how somebody gets here: OpenSea's search publishes a name per hit
 * and no contract, and a board cannot be drawn for a name. So this looks the
 * contract up and moves on to the board, and the ghost of that board is all
 * that is seen of it.
 *
 * It stays only when there is nowhere to move on to. Art Blocks and the shared
 * storefronts keep many collections in one contract, and opening that contract
 * would show, and trade, a different one.
 */
import { useEffect } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { isTokenAddress } from '@pairlens/shared/market-ref'
import type { NftChain } from '@pairlens/shared/nft-types'

import { MessageAction, PageMessage } from '@/components/chrome/page-message'
import { BoardGhost } from '@/components/layout/board-ghost'
import { nftChainLabelKey } from '@/components/nft/nft-pane-primitives'
import { useNftCollection } from '@/hooks/use-nft-market'
import { pairWorkspaceFor } from '@/lib/layout/workspaces/pair-workspace'
import { openSeaCollectionUrl } from '@/lib/nft/format'
import { useNftSelect } from '@/lib/nft/navigate'
import { openExternalUrl } from '@/lib/platform'

export function NftNamePage({
  chain,
  name,
}: {
  chain: NftChain
  name: string
}) {
  const { t } = useTranslation()
  const select = useNftSelect()
  const { collection, ...status } = useNftCollection(chain, name)

  const contract =
    collection && isTokenAddress(collection.contract)
      ? collection.contract
      : null
  useEffect(() => {
    if (!contract || !collection) return
    select({ chain, contract, summary: collection, replace: true })
  }, [chain, contract, collection, select])

  const toMarkets = (
    <Link to="/" search={{ section: 'nft' }}>
      {t('nft.browseMarkets')}
    </Link>
  )

  if (status.unsupported) {
    return (
      <PageMessage
        body={t('nft.noProviderBody')}
        title={t('nft.noProviderTitle')}
      >
        <MessageAction nativeButton={false} render={<Link to="/plugins" />}>
          {t('nft.browseProviders')}
        </MessageAction>
      </PageMessage>
    )
  }

  if (status.needsKey) {
    return (
      <PageMessage body={t('nft.needsKeyBody')} title={t('nft.needsKeyTitle')}>
        <MessageAction
          nativeButton={false}
          render={
            <Link search={{ manage: 'opensea-nft-connector' }} to="/plugins" />
          }
        >
          {t('nft.addKeyAction')}
        </MessageAction>
      </PageMessage>
    )
  }

  if (collection && !contract) {
    return (
      <PageMessage
        body={t('nft.sharedBody')}
        title={t('nft.sharedTitle', { name: collection.name || name })}
      >
        <MessageAction
          onClick={() =>
            void openExternalUrl(openSeaCollectionUrl(collection.slug ?? name))
          }
        >
          {t('nft.openOnOpenSea')}
          <ArrowUpRight />
        </MessageAction>
        <MessageAction nativeButton={false} quiet render={toMarkets} />
      </PageMessage>
    )
  }

  if (status.error && !collection) {
    return (
      <PageMessage
        body={
          status.throttled
            ? status.error
            : t('nft.unknownBody', { chain: t(nftChainLabelKey(chain)) })
        }
        title={
          status.throttled
            ? t('nft.throttledTitle')
            : t('nft.unknownTitle', { name })
        }
      >
        <MessageAction nativeButton={false} render={toMarkets} />
      </PageMessage>
    )
  }

  return <BoardGhost workspace={pairWorkspaceFor('nft')} />
}
