// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { ArmLiveDialog } from './arm-live-dialog'
import { BotDetail } from './bot-detail'
import { BotList } from './bot-list'
import { BotsAssistantSurface } from './bots-assistant-surface'
import { BotsEmptyState } from './bots-empty-state'
import { CREATE_BLANK } from './bot-display'

import type { BotDefinition } from '@pairlens/bot-engine/types'
import { PAGE_GROUND } from '@/components/chrome/page-chrome'
import { useSearchSelection } from '@/hooks/use-search-selection'
import { useBotRunsStore } from '@/stores/bot-runs-store'
import { useBotsStore } from '@/stores/bots-store'
import { useIndicatorScriptsStore } from '@/stores/indicator-scripts-store'

/**
 * The bots surface, as master-detail: the deployments down the left, one bot's
 * whole life in the middle.
 *
 * Same shell as the indicator workbench, for the same reason — a bot's ledger,
 * event log and settings are dense enough that they need the room, and picking
 * a different bot should never cost more than a click.
 *
 * Which bot that is lives in the URL (`?bot=<id>`), so the address always names
 * the deployment on screen.
 */
export function BotsPage({
  botId = null,
}: {
  /** The bot the URL is naming, already validated by the route. */
  botId?: string | null
} = {}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const bots = useBotsStore((s) => s.bots)
  const loaded = useBotsStore((s) => s.loaded)
  const loadBots = useBotsStore((s) => s.load)
  const loadRuns = useBotRunsStore((s) => s.load)
  // Every bot names a script, and this page reports the ones whose script is
  // gone. Reading that off an unloaded store would call every bot orphaned.
  const loadScripts = useIndicatorScriptsStore((s) => s.load)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [armTarget, setArmTarget] = useState<BotDefinition | null>(null)
  // A bot armed a moment ago, whose tag the typed words have not reached yet.
  const [landingId, setLandingId] = useState<string | null>(null)
  const [said, setSaid] = useState('')

  useEffect(() => {
    loadBots()
    loadRuns()
    loadScripts()
  }, [loadBots, loadRuns, loadScripts])

  // Auto-select the first bot, and re-select after a delete: an empty main
  // area while bots exist reads as "nothing here" when there plainly is.
  useEffect(() => {
    if (!loaded) return
    if (selectedId && bots.some((bot) => bot.id === selectedId)) return
    setSelectedId(bots[0]?.id ?? null)
  }, [loaded, bots, selectedId])

  const select = useCallback((id: string) => {
    if (!useBotsStore.getState().bots.some((bot) => bot.id === id)) return false
    setSelectedId(id)
    return true
  }, [])

  const write = useCallback(
    (id: string | null, { replace }: { replace: boolean }) => {
      void navigate({
        to: '/bots',
        search: (prev) => ({ ...prev, bot: id ?? undefined }),
        replace,
      })
    },
    [navigate],
  )

  useSearchSelection({
    param: botId,
    selected: selectedId,
    select,
    write,
    ready: loaded,
  })

  // Writing a new bot is a page of its own, so leaving it is the Back button.
  const startNew = useCallback(
    (create: string = CREATE_BLANK) =>
      void navigate({
        to: '/bots',
        search: (prev) => ({ ...prev, create }),
      }),
    [navigate],
  )

  const selected = bots.find((bot) => bot.id === selectedId) ?? null

  // The arm dialog holds a snapshot; re-read it so a rename or a mode change
  // made elsewhere doesn't get confirmed against stale text.
  const armBot = armTarget
    ? (bots.find((bot) => bot.id === armTarget.id) ?? null)
    : null

  if (loaded && bots.length === 0) {
    return (
      <div className={PAGE_GROUND}>
        <BotsAssistantSurface bot={null} count={0} />
        <BotsEmptyState onCreate={startNew} />
      </div>
    )
  }

  return (
    <div className={PAGE_GROUND}>
      <BotsAssistantSurface bot={selected} count={bots.length} />
      <BotList
        selectedId={selectedId}
        onSelect={setSelectedId}
        onCreate={() => startNew()}
        landingId={landingId}
        onRequestArm={setArmTarget}
      />

      {selected ? (
        <BotDetail
          key={selected.id}
          bot={selected}
          onRequestArm={setArmTarget}
        />
      ) : (
        <div className="flex-1" />
      )}

      <p role="status" className="sr-only">
        {said}
      </p>
      <ArmLiveDialog
        bot={armBot}
        onOpenChange={(open) => !open && setArmTarget(null)}
        onArmed={(id, venue, landed) => {
          setSelectedId(id)
          if (armBot?.mode === 'paper') setLandingId(id)
          void landed.finally(() => setLandingId(null))
          // Said, not shown: a message would come up over "Stop all", at the
          // one moment somebody may want it most.
          setSaid(t('botsPage.page.isLive', { name: armBot?.name, venue }))
        }}
      />
    </div>
  )
}
