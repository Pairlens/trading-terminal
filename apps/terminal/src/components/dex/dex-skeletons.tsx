// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the on-chain Discovery panes draw while their provider is answering.
 *
 * The rule is the one `pane-skeletons` states and these follow literally: a
 * loading pane keeps its own shape. The map's placeholder is a treemap, big
 * tile and all, not a uniform grid of squares that reflows into a treemap the
 * moment data lands. The flow chart's is eighteen bars around a midline.
 *
 * The second thing they do is explain themselves, but only once the wait has
 * earned it. Everything behind these panes comes from ONE metered provider on
 * a paced queue, so a cold board is genuinely a few seconds of work rather
 * than a stall — and a reader who is not told that reloads, which throws the
 * paced queue away and starts it again from cold. `useSlowLoad` holds the line
 * back until the wait is long enough to be worth a sentence.
 */
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'

import { Shimmer, SkeletonStatus } from '@/components/panes/pane-skeletons'
import { useSlowLoad } from '@/hooks/use-slow-load'

/**
 * The line under a skeleton that says why it is still a skeleton.
 *
 * Reserved height, so the pane does not jump when it appears four seconds in.
 *
 * Exported because the chain rail needs the same sentence without the same
 * skeleton: its rows carry a name and an icon from the first frame, so it is
 * never a full placeholder, and only the numbers arrive on the paced queue.
 */
export function PacedNote({
  show,
  children,
}: {
  show: boolean
  children: string
}) {
  return (
    <p
      className={cn(
        'mt-1.5 text-center text-[11px] leading-relaxed text-muted-foreground transition-opacity duration-500',
        show ? 'opacity-100' : 'opacity-0',
      )}
    >
      {children}
    </p>
  )
}

/**
 * Seven tiles in a treemap's proportions: one dominant pool, a couple of real
 * ones, and a tail. It is the shape almost every chain actually has, so the
 * swap to real tiles moves very little.
 */
const MAP_TILES: ReadonlyArray<string> = [
  'col-span-3 row-span-3',
  'col-span-2 row-span-2',
  'col-span-1 row-span-2',
  'col-span-2 row-span-1',
  'col-span-1 row-span-1',
  'col-span-3 row-span-1',
  'col-span-2 row-span-1',
  'col-span-1 row-span-1',
]

export function PoolMapSkeleton({ chainName }: { chainName: string | null }) {
  const { t } = useTranslation()
  const slow = useSlowLoad(true)

  return (
    <div aria-busy="true" className="flex min-h-0 flex-1 flex-col">
      <SkeletonStatus label={t('poolMap.loadingLabel')} />
      <div className="grid min-h-0 flex-1 grid-cols-6 grid-rows-4 gap-1">
        {MAP_TILES.map((span, index) => (
          <Shimmer
            key={span + String(index)}
            delayIndex={index}
            className={cn('h-full w-full rounded-xl', span)}
          />
        ))}
      </div>
      <PacedNote show={slow}>
        {chainName
          ? t('poolMap.pacedNoteChain', { chain: chainName })
          : t('poolMap.pacedNote')}
      </PacedNote>
    </div>
  )
}

/** Deterministic bar heights: a plausible stretch of flow, not a flat row. */
const FLOW_BARS: ReadonlyArray<number> = [
  34, 58, 22, 71, 45, 30, 64, 18, 52, 40, 76, 28, 48, 20, 62, 36, 54, 26,
]
/** Which of them sit below the midline. Same shape every render. */
const FLOW_DOWN = new Set([2, 5, 7, 9, 13, 16])

export function LiquidityFlowSkeleton({ poolName }: { poolName?: string }) {
  const { t } = useTranslation()
  const slow = useSlowLoad(true)

  return (
    <div aria-busy="true" className="flex min-h-0 flex-1 flex-col">
      <SkeletonStatus label={t('liquidityFlow.loadingLabel')} />
      {/* The same midline the real chart grows from, so the bars do not jump
          across it when the tape lands. */}
      <div className="relative flex min-h-0 flex-1 items-stretch gap-[0.8%] before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-border">
        {FLOW_BARS.map((height, index) => (
          <div className="relative min-w-0 flex-1" key={index}>
            <span
              className={cn(
                'absolute inset-x-0',
                FLOW_DOWN.has(index) ? 'top-1/2' : 'bottom-1/2',
              )}
              style={{ height: `${height / 2}%` }}
            >
              <Shimmer
                className="h-full w-full rounded-[3px]"
                delayIndex={index}
              />
            </span>
          </div>
        ))}
      </div>
      <PacedNote show={slow}>
        {poolName
          ? t('liquidityFlow.pacedNotePool', { pool: poolName })
          : t('liquidityFlow.pacedNote')}
      </PacedNote>
    </div>
  )
}

/** The pool detail while the map beside it is still ranking: its name, its
 *  price, its line and its six figures, each at its own size. */
export function PoolDetailSkeleton() {
  const { t } = useTranslation()
  const slow = useSlowLoad(true)

  return (
    <div aria-busy="true" className="flex h-full flex-col overflow-hidden">
      <SkeletonStatus label={t('poolDetail.waitingTitle')} />
      <Shimmer className="h-6 w-2/5" delayIndex={0} />
      <Shimmer className="mt-2 h-3 w-1/4" delayIndex={0} />
      <Shimmer className="mt-4 h-12 w-3/5" delayIndex={1} />
      <Shimmer className="mt-4 h-[84px] w-full rounded-chip" delayIndex={2} />
      <div className="mt-5 grid grid-cols-2 gap-x-3.5 gap-y-4">
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <div key={index}>
            <Shimmer className="h-3 w-14" delayIndex={index} />
            <Shimmer className="mt-1.5 h-[18px] w-20" delayIndex={index} />
          </div>
        ))}
      </div>
      <PacedNote show={slow}>{t('poolDetail.waitingBody')}</PacedNote>
    </div>
  )
}
