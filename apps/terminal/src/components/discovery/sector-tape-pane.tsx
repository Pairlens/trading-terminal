// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Rotation as rows: which sectors are bid, which are being sold, and how
 * one-sided each of those is.
 *
 * The aggregate percentage is capitalisation-weighted (see `sector-stats.ts`),
 * so a row says what holding the sector would have done rather than what the
 * average member did. Beside it, the breadth bar is what stops that number
 * from being read as agreement: "+4.2%" from twelve assets moving together and
 * "+4.2%" from one asset dragging eleven flat ones are different markets, and
 * the bar is the only place that difference shows.
 *
 * Clicking a row narrows the movers table and the markets scanner to that
 * sector rather than navigating: all three panes share one persisted category,
 * so the click lands on the board the user is already looking at. The default
 * spot board carries the tape and the movers table, which is the pair that
 * makes the click worth making; a scanner added later picks up the same
 * selection.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Boxes } from 'lucide-react'

import { cn } from '@pairlens/ui'

import type { InstrumentCategory } from '@pairlens/shared/instrument-types'
import type { SectorSummary, SectorWindow } from '@/lib/sector-stats'
import { summarizeSectors } from '@/lib/sector-stats'
import { useSectorMembership } from '@/hooks/use-sector-membership'
import {
  useTopCoinsSnapshot,
  useTopCoinsSnapshotState,
} from '@/hooks/use-top-coins-snapshot'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { MiniPriceChartView } from '@/components/discovery/mini-price-chart'
import { PaneHeaderSlot } from '@/components/layout/pane-header-slot'
import { SplitBar } from '@/components/panes/figures'
import { PaneEmpty, PaneFootnote } from '@/components/panes/pane-primitives'

const WINDOWS: ReadonlyArray<SectorWindow> = ['24h', '7d']

/** The scanner's own category key — writing it is what filters that pane. */
const SCANNER_CATEGORY_KEY = 'pair-picker.category'

export function SectorTapePane() {
  const { t } = useTranslation()
  const coins = useTopCoinsSnapshot()
  const state = useTopCoinsSnapshotState()
  const membership = useSectorMembership()
  const [window, setWindow] = usePersistedState<SectorWindow>(
    'sectorTape.window',
    '24h',
  )
  const [scannerCategory, setScannerCategory] = usePersistedState<string>(
    SCANNER_CATEGORY_KEY,
    'all',
  )

  const sectors = useMemo(
    () => summarizeSectors(membership.membersOf, coins, window),
    [membership.membersOf, coins, window],
  )

  if (state === 'unavailable' || (membership.ready && sectors.length === 0)) {
    return (
      <PaneEmpty
        icon={Boxes}
        title={t('sectorTape.emptyTitle')}
        body={t('sectorTape.emptyBody')}
      />
    )
  }

  const loading = state === 'loading' || !membership.ready

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PaneHeaderSlot>
        <div
          role="group"
          aria-label={t('sectorTape.window')}
          className="-mr-1 flex shrink-0"
        >
          {WINDOWS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={window === id}
              className={cn(
                'h-6 cursor-pointer rounded-pick px-1.5 text-[12.5px] text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
                window === id && 'font-semibold text-foreground',
              )}
              onClick={() => setWindow(id)}
            >
              {id}
            </button>
          ))}
        </div>
      </PaneHeaderSlot>

      {/* One sector a row in a column, two or three side by side where a board
          gives the panel the width of a page. */}
      <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
        <div className="grid gap-x-6 @min-[38rem]/pane:grid-cols-2 @min-[60rem]/pane:grid-cols-3">
          {loading
            ? Array.from({ length: 6 }, (_, i) => (
                <div
                  key={i}
                  className="my-1 h-8 animate-pulse rounded-chip bg-well"
                />
              ))
            : sectors.map((sector) => (
                <SectorRow
                  key={sector.category}
                  sector={sector}
                  selected={scannerCategory === sector.category}
                  onSelect={(category) =>
                    setScannerCategory(
                      scannerCategory === category ? 'all' : category,
                    )
                  }
                />
              ))}
        </div>
        {/* What the weighting is and what the split bar counts. */}
        <PaneFootnote>{t('sectorTape.subtitle')}</PaneFootnote>
      </div>
    </div>
  )
}

function SectorRow({
  sector,
  selected,
  onSelect,
}: {
  sector: SectorSummary
  selected: boolean
  onSelect: (category: InstrumentCategory) => void
}) {
  const { t } = useTranslation()
  const up = sector.changePct >= 0
  const moved = sector.advancing + sector.declining
  const mover = up ? sector.leader : sector.laggard

  return (
    <button
      type="button"
      onClick={() => onSelect(sector.category)}
      aria-pressed={selected}
      className={cn(
        '-mx-2 grid h-10 cursor-pointer grid-cols-[minmax(0,1fr)_58px] items-center gap-3.5 rounded-chip px-2 text-left outline-hidden transition-colors hover:bg-well focus-visible:ring-2 focus-visible:ring-ring @min-[16rem]/pane:grid-cols-[minmax(0,1fr)_72px_58px]',
        // Chosen: the movers and the scanner beside it show this sector only.
        selected && 'bg-raised hover:bg-raised',
      )}
    >
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[13.5px] font-semibold">
          {t(`markets.category.${sector.category}`)}
        </span>
        <span className="block truncate text-[11.5px] text-muted-foreground">
          {/* Three captions, because three things can be true. A sector with a
              side names the name carrying it; one whose members split down the
              middle says so, since picking a leader out of 6-up-5-down would be
              a coin flip dressed as a finding. */}
          {sector.split
            ? t('sectorTape.splitTape', { total: sector.members })
            : mover
              ? t(up ? 'sectorTape.leads' : 'sectorTape.drags', {
                  total: sector.members,
                  symbol: mover.symbol,
                })
              : t('sectorTape.assets', { total: sector.members })}
        </span>
      </span>

      <MiniPriceChartView
        values={sector.trajectory}
        state="ready"
        tone={up ? 'up' : 'down'}
        className="hidden h-[26px] w-full @min-[16rem]/pane:block"
      />

      <span className="text-right">
        <span
          className={cn(
            'block font-mono text-[12.5px] leading-none font-semibold tabular-nums',
            up ? 'text-up' : 'text-down',
          )}
        >
          {up ? '+' : ''}
          {sector.changePct.toFixed(1)}%
        </span>
        {/* How many went with the move, so a sector carried by one name reads
            differently from one moving together. */}
        {moved > 0 && (
          <SplitBar
            className="mt-1.5"
            upPercent={(sector.advancing / moved) * 100}
            label={t('sectorTape.split', {
              up: sector.advancing,
              total: sector.members,
            })}
          />
        )}
      </span>
    </button>
  )
}
