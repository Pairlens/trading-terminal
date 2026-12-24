// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The money moving the window, arriving one print at a time.
 *
 * The venues animate their own order flow, which looks alive and tells you
 * nothing: a fifteen-minute BTC contract is not settled by who bought the
 * contract, it is settled by the tape on the spot market. So this is that tape.
 *
 * What it shows is a side and an amount, and deliberately NOT a price. Every
 * print inside the last minute is within a few cents of the one before it, so a
 * price column here is five near-identical numbers dressed up as information —
 * the settlement price is already on the card, once, where it belongs. What
 * actually varies, and what actually bears on the contract, is which side is
 * pushing and how much money is behind it: a buy moves the tape toward Up
 * settling, a sell toward Down. The strip at the top is those two sides summed;
 * the rows are the individual pushes, each barred against the largest on screen
 * so relative size reads without being read.
 *
 * The animation is CSS on mount, keyed by trade id, so React animates exactly
 * the prints that are new and nothing re-enters when the list shifts down.
 * Nothing here is on a timer: `useTradesStream` already buffers arrivals and
 * flushes them on a 100ms frame, which is the throttle.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import type { Trade } from '@/hooks/use-trades-stream'
import { printBarFraction, tapeFlow } from '@/lib/predictions/updown-focus'
import { formatCompactUsd } from '@/lib/format-price'
import { SplitBar } from '@/components/panes/figures'

/**
 * Prints on screen.
 *
 * Short on purpose. This is a pulse, not a time-and-sales pane — the terminal
 * has one of those, and a column of forty rows in a card whose subject is a
 * countdown is forty rows nobody reads.
 */
export const TAPE_ROWS = 6

export function UpDownTape({
  prints,
  trades,
  venueLabel,
}: {
  /** Whether there is room for the single prints under the total. */
  prints: boolean
  trades: ReadonlyArray<Trade>
  /** Which venue's tape this is, since it may not be the settlement venue. */
  venueLabel: string
}) {
  const { t } = useTranslation()
  // Summed over everything the stream is holding, not just the visible rows: a
  // six-row window is a glance at the flow, not a measurement of it.
  const flow = useMemo(() => tapeFlow(trades), [trades])

  return (
    <div className="flex min-h-0 flex-col text-[12.5px] leading-none">
      <div className="flex shrink-0 justify-between gap-2 tabular-nums">
        <span className="min-w-0 truncate text-muted-foreground">
          {t('cryptoUpDown.focus.tapeLabel', { venue: venueLabel })}
        </span>
        {flow.buyShare === null ? (
          <span className="text-muted-foreground">
            {t('cryptoUpDown.focus.tapeWaiting')}
          </span>
        ) : (
          <span className="flex shrink-0 gap-2.5 font-medium">
            <span className="text-up">
              {t('cryptoUpDown.focus.flowBought', {
                value: formatCompactUsd(flow.buyUsd),
              })}
            </span>
            <span className="text-down">
              {t('cryptoUpDown.focus.flowSold', {
                value: formatCompactUsd(flow.sellUsd),
              })}
            </span>
          </span>
        )}
      </div>
      {/* Both sides of the recent tape as one bar: which answer the flow is
          currently paying for. */}
      {flow.buyShare === null ? (
        <span className="mt-2 block h-[5px] shrink-0 rounded-full bg-raised" />
      ) : (
        <SplitBar className="mt-2 shrink-0" upPercent={flow.buyShare * 100} />
      )}

      {prints && (
        <div className="mt-2 flex min-h-0 flex-col gap-0.5 overflow-hidden">
          {trades.slice(0, TAPE_ROWS).map((trade) => (
            <TapeRow key={trade.id} maxUsd={flow.maxUsd} trade={trade} />
          ))}
        </div>
      )}
    </div>
  )
}

function TapeRow({ trade, maxUsd }: { trade: Trade; maxUsd: number }) {
  const { t } = useTranslation()
  const buy = trade.side === 'buy'
  const usd = trade.price * trade.size

  return (
    <div
      className={cn(
        'relative flex h-[22px] shrink-0 items-center gap-1.5 overflow-hidden rounded-md px-2 text-xs tabular-nums',
        'animate-in fade-in slide-in-from-right-2 duration-300 motion-reduce:animate-none',
        buy ? 'text-up' : 'text-down',
      )}
    >
      {/* The size, as width, drawn from the side the money came from, which is
          what lets a burst of one-sided flow read as a shape. */}
      <span
        aria-hidden="true"
        className={cn(
          'absolute inset-y-0 rounded-md transition-[width] duration-300',
          buy ? 'left-0 bg-up-wash' : 'right-0 bg-down-wash',
        )}
        style={{ width: `${printBarFraction(usd, maxUsd) * 100}%` }}
      />
      <span className="relative shrink-0 font-medium">
        {buy
          ? t('cryptoUpDown.focus.printBuy')
          : t('cryptoUpDown.focus.printSell')}
      </span>
      <span className="relative flex-1 text-right font-mono">
        {formatCompactUsd(usd)}
      </span>
    </div>
  )
}
