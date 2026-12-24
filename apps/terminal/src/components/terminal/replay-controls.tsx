// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Pause, Play, SkipForward, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@pairlens/ui/components/ui/select'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'

const SPEED_ITEMS = [0.5, 1, 2, 5, 10].map((speed) => ({
  value: String(speed),
  label: `${speed}x`,
}))

const KEY =
  'grid size-9 cursor-pointer place-items-center rounded-[10px] outline-hidden transition-[background-color,transform] hover:bg-solid-foreground/10 focus-visible:ring-2 focus-visible:ring-solid-foreground active:scale-95 disabled:pointer-events-none disabled:opacity-40'

/**
 * TradingView-style bar replay controls — rendered as a floating bar over
 * the chart while replay mode is active.
 */
export function ReplayControls() {
  const { t } = useTranslation()
  const { replayActive, replayCursor, replayTotal } = useChartConfig()
  const { exitReplay, stepReplay, toggleReplayPlay, setReplaySpeed } =
    useChartActions()

  if (!replayActive) return null

  const done = replayCursor.position >= replayTotal
  const progress =
    replayTotal > 0
      ? Math.round((replayCursor.position / replayTotal) * 100)
      : 0

  const { playing, position, speed } = replayCursor
  // Cream, like everything else in the terminal that is not the live market:
  // the prices behind this bar already happened.
  return (
    <div className="absolute bottom-9 left-1/2 z-30 flex h-11 -translate-x-1/2 items-center gap-0.5 overflow-hidden rounded-[14px] bg-solid p-1 pl-3.5 text-solid-foreground">
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[3px] origin-left bg-solid-foreground/45 transition-transform duration-200 ease-out rtl:origin-right"
        style={{ transform: `scaleX(${progress / 100})` }}
      />
      <span className="mr-2 font-display text-[15px] font-semibold tracking-[-0.02em]">
        {t('chart.replay.title')}
      </span>

      <button
        type="button"
        className={KEY}
        disabled={done}
        onClick={toggleReplayPlay}
        aria-label={playing ? t('chart.replay.pause') : t('chart.replay.play')}
      >
        {playing ? (
          <Pause className="size-4" fill="currentColor" />
        ) : (
          <Play className="size-4" fill="currentColor" />
        )}
      </button>

      <button
        type="button"
        className={KEY}
        disabled={done}
        onClick={stepReplay}
        aria-label={t('chart.replay.step')}
      >
        <SkipForward className="size-4" />
      </button>

      <Select
        items={SPEED_ITEMS}
        value={String(speed)}
        onValueChange={(v) => setReplaySpeed(Number(v))}
      >
        <SelectTrigger className="h-9 gap-1 border-0 bg-transparent px-2.5 text-[13px] font-semibold text-solid-foreground tabular-nums shadow-none hover:bg-solid-foreground/10 dark:bg-transparent dark:hover:bg-solid-foreground/10 [&_svg]:text-solid-foreground">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SPEED_ITEMS.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <span className="min-w-16 px-2 text-right text-[13px] whitespace-nowrap tabular-nums">
        {position}/{replayTotal} ({progress}%)
      </span>

      <button
        type="button"
        className={KEY}
        onClick={exitReplay}
        aria-label={t('chart.replay.exit')}
      >
        <X className="size-4" />
      </button>
    </div>
  )
}
