// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The row under a page: the instruments it talks about, with their prices.
 * Pressing one puts it on the chart. It never trades and never fills a ticket:
 * these are a stranger's words.
 *
 * It holds its place between two pages. Each time it came or went the website
 * above it was given another size, and a website takes a moment to draw itself
 * again: it jumped by a row, twice for every pair on the chart.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Clock, PictureInPicture2 } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'

import { ROW_BUTTON } from './address-row'
import type { PageCoin } from './use-page-coins'
import type { Subject } from '@/lib/web-panel/subject'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { chartLinkProps } from '@/lib/market-ref/link'
import { formatMove, moveClass } from '@/lib/format-move'
import { track } from '@/lib/analytics-events'

const CHIP =
  'flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full pr-2.5 pl-1.5 text-[13px] font-semibold whitespace-nowrap transition-[transform,background-color] duration-100 outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0.5'

/** How long a page may have nothing to say before the row is given up. */
const GIVE_UP_MS = 5000

export function PageFoot({
  read,
  expected,
  coins,
  subject,
  mark,
  onMark,
  onCorner,
}: {
  /** The page is here and has been read. */
  read: boolean
  /** It was opened about what is on the chart, so it will name it. */
  expected: boolean
  coins: ReadonlyArray<PageCoin>
  subject: Subject | null
  /** Whether the mark on the chart is on. Null where a page has no dates. */
  mark: boolean | null
  onMark: () => void
  /** Null without a video. */
  onCorner: (() => void) | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const row = useRef<HTMLDivElement>(null)
  const shown = useFits(row, coins)

  const empty = coins.length === 0 && mark === null && !onCorner
  const [holds, setHolds] = useState(expected)
  if (!empty && !holds) setHolds(true)
  useEffect(() => {
    if (!empty || !read) return
    const timer = setTimeout(() => setHolds(false), GIVE_UP_MS)
    return () => clearTimeout(timer)
  }, [empty, read])

  if (empty && !holds) return null

  const press = (coin: PageCoin, chip: HTMLElement | null) => {
    if (coin.now) {
      // It is there already. A shake of the head says so.
      chip?.animate(
        [
          { transform: 'none' },
          { transform: 'translateX(-4px)' },
          { transform: 'translateX(4px)' },
          { transform: 'none' },
        ],
        220,
      )
      return
    }
    track('web_coin_opened', { asset_class: coin.assetClass })
    void navigate(chartLinkProps(coin.ref))
  }

  return (
    <div className="flex h-10 shrink-0 items-end gap-1">
      {coins.length > 0 && (
        <span className="hidden h-7 shrink-0 items-center pr-1 pl-0.5 text-[12.5px] whitespace-nowrap text-quiet @min-[400px]/pane:flex">
          {t('webPane.onThisPage')}
        </span>
      )}
      <div ref={row} className="flex min-w-0 flex-1 gap-1 overflow-hidden">
        {coins.map((coin, i) => (
          <button
            key={coin.key}
            type="button"
            data-coin=""
            tabIndex={i < shown ? 0 : -1}
            title={
              coin.now
                ? t('webPane.onTheChartNow')
                : t('webPane.putOnTheChart', { name: coin.name })
            }
            onClick={(event) => press(coin, event.currentTarget)}
            className={cn(
              CHIP,
              coin.now && subject
                ? assetClassVisual(subject.cls).fill
                : 'bg-well hover:bg-raised',
              i >= shown && 'invisible',
            )}
          >
            <PairAvatar
              base={coin.base}
              assetClass={coin.assetClass}
              market={coin.market}
              size="xs"
            />
            {coin.name}
            {coin.change24h !== null && (
              <span
                className={cn(
                  'font-mono text-xs font-normal tabular-nums',
                  !coin.now && moveClass(coin.change24h),
                )}
              >
                {formatMove(coin.change24h)}
              </span>
            )}
          </button>
        ))}
      </div>
      {shown < coins.length && (
        <DropdownMenu>
          <DropdownMenuTrigger
            className="h-7 shrink-0 cursor-pointer rounded-pick px-1.5 text-[12.5px] text-quiet outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={t('webPane.moreCoins', {
              count: coins.length - shown,
            })}
          >
            +{coins.length - shown}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {coins.slice(shown).map((coin) => (
              <DropdownMenuItem
                key={coin.key}
                onClick={() => press(coin, null)}
              >
                <PairAvatar
                  base={coin.base}
                  assetClass={coin.assetClass}
                  market={coin.market}
                  size="xs"
                />
                <span className="truncate">{coin.name}</span>
                {coin.change24h !== null && (
                  <span
                    className={cn(
                      'ml-auto font-mono text-xs tabular-nums',
                      moveClass(coin.change24h),
                    )}
                  >
                    {formatMove(coin.change24h)}
                  </span>
                )}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {mark !== null && (
        <button
          type="button"
          aria-pressed={mark}
          aria-label={t('webPane.mark')}
          title={t('webPane.mark')}
          onClick={onMark}
          className={cn(
            ROW_BUTTON,
            mark &&
              'bg-foreground text-background hover:bg-foreground hover:text-background',
          )}
        >
          <Clock className="size-[15px]" />
        </button>
      )}
      {onCorner && (
        <button
          type="button"
          aria-label={t('webPane.toCorner')}
          title={t('webPane.toCorner')}
          onClick={onCorner}
          className={ROW_BUTTON}
        >
          <PictureInPicture2 className="size-4" />
        </button>
      )}
    </div>
  )
}

/** How many of the chips fit in the row. Half a chip is no chip. */
function useFits(
  row: React.RefObject<HTMLDivElement | null>,
  coins: ReadonlyArray<PageCoin>,
): number {
  const [shown, setShown] = useState(coins.length)
  useLayoutEffect(() => {
    const element = row.current
    if (!element) return
    const count = () => {
      const chips = [...element.querySelectorAll<HTMLElement>('[data-coin]')]
      const room = element.clientWidth + 1
      const from = element.offsetLeft
      const past = chips.findIndex(
        (chip) => chip.offsetLeft - from + chip.offsetWidth > room,
      )
      setShown(past === -1 ? chips.length : Math.max(past, 0))
    }
    count()
    const watch = new ResizeObserver(count)
    watch.observe(element)
    return () => watch.disconnect()
  }, [row, coins])
  return shown
}
