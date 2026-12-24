// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Bot, X } from 'lucide-react'
import { Suspense } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { HEADER_CHIP } from '@/components/chrome/header-chrome'
import { PAGE_FRAME } from '@/components/chrome/page-chrome'
import { PageTab } from '@/components/chrome/page-tab'
import { DesktopSurfaceNudge } from '@/components/feedback/desktop-nudge'
import {
  MasterDetailSkeleton,
  PendingAfter,
} from '@/components/master-detail-skeleton'
import { PageHeader } from '@/components/page-header'
import { lazyPageChunk } from '@/lib/pending-pacing'
import { parseEntityId } from '@/lib/routing/pages'

// Lazy, and apart from each other: writing a bot replays strategies in Python,
// which nobody needs to look at the ones they have.
const BotsPage = lazyPageChunk(() =>
  import('@/components/bots/bots-page').then((m) => ({
    default: m.BotsPage,
  })),
)

const NewBot = lazyPageChunk(() =>
  import('@/components/bots/new-bot').then((m) => ({ default: m.NewBot })),
)

/**
 * `bot` is which deployment the page is showing, written on every selection
 * so the address names the bot the user is watching.
 *
 * `create` puts the page that writes a new one in its place: `new` starts
 * from nothing, a script's id from that strategy (the workbench's "Deploy as
 * bot"). Being in the address is what makes Back the way out of it.
 */
type BotsSearch = {
  bot?: string
  create?: string
}

export const Route = createFileRoute('/_terminal/bots')({
  component: BotsRoute,
  validateSearch: (search: Record<string, unknown>): BotsSearch => ({
    bot: parseEntityId(search.bot),
    create: typeof search.create === 'string' ? search.create : undefined,
  }),
})

function BotsRoute() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { bot, create } = Route.useSearch()
  return (
    <main className={PAGE_FRAME}>
      {/* Browser build only, once per device: a bot runs in this tab, and a
          browser throttles then suspends the tab you are not looking at. */}
      <DesktopSurfaceNudge surface="bots" />
      <PageHeader
        actions={
          create ? (
            <button
              type="button"
              className={HEADER_CHIP}
              onClick={() =>
                void navigate({
                  to: '/bots',
                  search: (prev) => ({ ...prev, create: undefined }),
                })
              }
            >
              <X className="size-4" strokeWidth={2.25} />
              {t('common.cancel')}
            </button>
          ) : null
        }
      >
        <PageTab section="bots" icon={Bot}>
          {t('nav.bots')}
        </PageTab>
      </PageHeader>

      <Suspense
        fallback={
          <PendingAfter>
            <MasterDetailSkeleton body="detail" label={t('botsPage.loading')} />
          </PendingAfter>
        }
      >
        {create ? (
          <NewBot key={create} create={create} />
        ) : (
          <BotsPage botId={bot ?? null} />
        )}
      </Suspense>
    </main>
  )
}
