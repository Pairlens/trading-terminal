// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The old chart route, kept as a one-way door to the new one.
 *
 * `/pair/BTC-USDT` named an instrument but not a tape, so it could not say
 * which venue's price it meant. It is now resolved once, here, and replaced
 * with the canonical `/{class}/{venue}/{id}`. Bookmarks, shared links, the
 * docs, and anything a user pasted into a note keep working, and they land on
 * an address that reproduces what the sender saw.
 *
 * `replace` rather than a push: the legacy URL should not sit in the back
 * stack waiting to redirect again on the way out.
 */
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'

import { marketRefToPath } from '@pairlens/shared/market-ref'

import type { LegacyAssetClassMap } from '@/lib/market-ref/legacy'
import { MessageAction, PageMessage } from '@/components/chrome/page-message'
import { BoardGhost } from '@/components/layout/board-ghost'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { pairWorkspaceFor } from '@/lib/layout/workspaces/pair-workspace'
import { useMarketData } from '@/lib/market-data-provider'
import { useMarketRefResolver } from '@/lib/market-ref/use-market-ref'
import { legacySymbolToInstrumentRef } from '@/lib/market-ref/legacy'

export const Route = createFileRoute('/_terminal/pair/$pair')({
  component: LegacyPairRedirect,
})

function LegacyPairRedirect() {
  const { t } = useTranslation()
  const { pair } = Route.useParams()
  const navigate = useNavigate()
  const { pluginsReady } = useMarketData()
  const resolve = useMarketRefResolver()
  // The same symbol → class side table every pair picker wrote. It is what
  // makes this redirect mostly lossless: a link the user themselves saved was
  // usually reached through a picker, so the class was recorded at the time.
  const [assetClassMap] = usePersistedState<LegacyAssetClassMap>(
    'pair-picker.assetClassMap',
    {},
  )

  const resolution = pluginsReady
    ? resolve(legacySymbolToInstrumentRef(pair, assetClassMap))
    : null

  useEffect(() => {
    if (!resolution?.ok) return
    void navigate({ to: marketRefToPath(resolution.ref), replace: true })
  }, [resolution, navigate])

  // Still booting, or genuinely nothing serves it. Both look the same for a
  // beat; only the second one persists.
  if (resolution && !resolution.ok) {
    return (
      <PageMessage
        title={t('routes.unresolvedPair.title')}
        body={t('routes.unresolvedPair.description', { pair })}
      >
        <MessageAction nativeButton={false} render={<Link to="/" />}>
          {t('routes.goHome')}
        </MessageAction>
      </PageMessage>
    )
  }

  return <BoardGhost workspace={pairWorkspaceFor('spot')} />
}
