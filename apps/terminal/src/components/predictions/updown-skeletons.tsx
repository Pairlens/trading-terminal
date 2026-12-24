// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What Crypto Up/Down draws while the venues are answering: its own two
 * layouts with the unknowns taken out, chosen by the toggle that chooses the
 * real ones.
 *
 * Everything already known stays real, and that is most of the effect: the
 * column headers, the clock's label, the two answers' arrows and tint. What is
 * withheld is every number, every venue name, and the fill of every bar. The
 * chart is the box alone. Which side of the line the price is on is the one
 * thing this pane exists to say, and a ghost would have to pick one.
 */
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp } from 'lucide-react'

import { cn } from '@pairlens/ui'

import { Shimmer } from '@/components/panes/pane-skeletons'
import { PANE_TABLE_BODY, Th } from '@/components/panes/pane-primitives'

/** Rows the board ghosts. Both venues together list a dozen-odd windows. */
const GHOST_ROWS = 8

/** Hidden first where the pane is narrow, together with their cells. */
const WIDE_ONLY = 'hidden @min-[560px]/pane:table-cell'
const MEDIUM_ONLY = 'hidden @min-[420px]/pane:table-cell'

export function UpDownFocusSkeleton() {
  const { t } = useTranslation()

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 @min-[620px]/pane:flex-row @min-[620px]/pane:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex shrink-0 items-end justify-between">
          <div className="space-y-2">
            <Shimmer className="h-2.5 w-16" />
            <Shimmer className="h-8 w-40" />
            <Shimmer className="h-2.5 w-28" />
          </div>
          <div className="flex flex-col items-end gap-2">
            <p className="text-[12.5px] leading-none text-muted-foreground">
              {t('cryptoUpDown.focus.closesIn')}
            </p>
            <Shimmer className="h-8 w-24" delayIndex={1} />
            <Shimmer className="h-2.5 w-20" delayIndex={1} />
          </div>
        </div>
        <div className="flex min-h-[132px] flex-1 flex-col">
          <div className="relative min-h-0 flex-1 rounded-xl bg-well">
            <span className="absolute inset-x-0 top-1/2 h-0.5 bg-raised" />
          </div>
          <div className="mt-1.5 flex justify-between">
            {[0, 1, 2, 3, 4].map((index) => (
              <Shimmer className="h-2.5 w-8" delayIndex={index} key={index} />
            ))}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-col gap-2.5 @min-[620px]/pane:w-[264px]">
        <div className="grid grid-cols-2 gap-2">
          <SideGhost side="up" />
          <SideGhost side="down" />
        </div>
        <Shimmer className="h-[29px] rounded-chip" />
        <Shimmer className="h-3 w-4/5" delayIndex={1} />
        <span className="block h-[5px] rounded-full bg-raised" />
      </div>
    </div>
  )
}

/** The board's header row, shared with the real table. */
export function UpDownBoardHead() {
  const { t } = useTranslation()
  return (
    <thead>
      <tr>
        <Th>{t('cryptoUpDown.colContract')}</Th>
        <Th align="right">{t('cryptoUpDown.colCloses')}</Th>
        <Th align="right" className={WIDE_ONLY}>
          {t('cryptoUpDown.colReference')}
        </Th>
        <Th align="right" className={WIDE_ONLY}>
          {t('cryptoUpDown.colSpot')}
        </Th>
        <Th align="right">{t('cryptoUpDown.colDistance')}</Th>
        <Th align="right">{t('cryptoUpDown.colMarket')}</Th>
        <Th align="right" className={MEDIUM_ONLY}>
          {t('cryptoUpDown.colModel')}
        </Th>
        <Th align="right">{t('cryptoUpDown.colEdge')}</Th>
      </tr>
    </thead>
  )
}

export function UpDownBoardSkeleton({ rows = GHOST_ROWS }: { rows?: number }) {
  return (
    <table className={cn('w-full', PANE_TABLE_BODY)}>
      <UpDownBoardHead />
      <tbody>
        {Array.from({ length: rows }, (_, index) => (
          <tr key={index}>
            <td className="pr-2 @min-[420px]/pane:pr-3">
              <Shimmer className="h-3 w-24" delayIndex={index} />
            </td>
            <NumberCell delayIndex={index} width="w-10" />
            <NumberCell className={WIDE_ONLY} delayIndex={index} width="w-16" />
            <NumberCell className={WIDE_ONLY} delayIndex={index} width="w-16" />
            <NumberCell delayIndex={index} width="w-11" />
            <NumberCell delayIndex={index} width="w-9" />
            <NumberCell
              className={MEDIUM_ONLY}
              delayIndex={index}
              width="w-9"
            />
            <NumberCell delayIndex={index} width="w-8" />
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function NumberCell({
  className,
  width,
  delayIndex,
}: {
  className?: string
  width: string
  delayIndex: number
}) {
  return (
    <td className={cn('pr-2 last:pr-0 @min-[420px]/pane:pr-3', className)}>
      {/* `ml-auto`, not a right-aligned inline block: the ghost is a block
          element, so the cell's own text alignment does not move it. */}
      <Shimmer className={cn('ml-auto h-3', width)} delayIndex={delayIndex} />
    </td>
  )
}

/** One answer: which way it points is the contract, what it costs is not. */
function SideGhost({ side }: { side: 'up' | 'down' }) {
  const up = side === 'up'
  const Icon = up ? ArrowUp : ArrowDown
  return (
    <div
      className={cn(
        'rounded-xl px-3.5 py-[11px]',
        up ? 'bg-up-wash text-up' : 'bg-down-wash text-down',
      )}
    >
      <Icon aria-hidden className="size-3.5 opacity-60" strokeWidth={2.75} />
      <Shimmer className="mt-2 h-7 w-16" />
      <Shimmer className="mt-2 h-3 w-12" />
    </div>
  )
}
