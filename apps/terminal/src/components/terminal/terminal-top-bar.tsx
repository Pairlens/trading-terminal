// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { MarketRef } from '@pairlens/shared/market-ref'
import { LayoutToolbar } from '@/components/layout/layout-toolbar'
import { PageHeader } from '@/components/page-header'
import { InstrumentControls } from '@/components/terminal/instrument-controls'
import { InstrumentTabs } from '@/components/terminal/instrument-tabs'
import { useUnclaimedDesk } from '@/lib/instrument-desk-context'

type TerminalTopBarProps = {
  /** The instrument's own identity: the open tab. */
  current: MarketRef
  /** Speculative pre-connect when a result is dwelled on in the search. */
  onPairHover?: (pair: string) => void
  workspacesOpen?: boolean
  onWorkspacesOpenChange?: (open: boolean) => void
  /** False on a page that has no board under it, so nothing to arrange. */
  board?: boolean
}

/**
 * What is open, and the board it is open on.
 *
 * The price, the venue, the account, the star and the alert bell live in the
 * chart's own header, beside the name they are about. On a board that has no
 * chart they come back here, because an order still goes to a venue from an
 * account whether or not anything is drawn.
 */
export function TerminalTopBar({
  current,
  onPairHover,
  workspacesOpen,
  onWorkspacesOpenChange,
  board = true,
}: TerminalTopBarProps) {
  const desk = useUnclaimedDesk()

  return (
    <PageHeader
      actions={
        board && (
          <LayoutToolbar
            open={workspacesOpen}
            onOpenChange={onWorkspacesOpenChange}
          />
        )
      }
    >
      <InstrumentTabs current={current} onPairHover={onPairHover} />
      {desk && <InstrumentControls desk={desk} />}
    </PageHeader>
  )
}
