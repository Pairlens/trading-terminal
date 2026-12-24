// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Fragment, useEffect, useState } from 'react'
import { Activity, TrendingUp } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'
import { cn } from '@pairlens/ui/lib/utils'
import type { SignalPayload, SignalScan } from '@pairlens/strategy-engine'
import { formatRelativeTime } from '@/lib/format-time'

type IntelligenceStripProps = {
  scan: SignalScan | null
}

const HISTORY_LIMIT = 5

const STRATEGY_KEYS: Record<SignalPayload['strategy'], string> = {
  breakout: 'intelligence.strategy.breakout',
  ema_pullback: 'intelligence.strategy.emaPullback',
  mean_reversion: 'intelligence.strategy.meanReversion',
}

/** Coarse re-render tick so relative ages don't go stale between bar closes. */
function useMinuteTick(enabled: boolean) {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const id = setInterval(() => setTick((t) => t + 1), 30_000)
    return () => clearInterval(id)
  }, [enabled])
}

/** Long or Short, in the shade that direction has everywhere else. */
function Direction({ signal }: { signal: SignalPayload }) {
  const { t } = useTranslation()
  const isLong = signal.direction === 'long'
  return (
    <b className={cn('font-medium', isLong ? 'text-up' : 'text-down')}>
      {isLong ? t('intelligence.long') : t('intelligence.short')}
    </b>
  )
}

/**
 * The chart's closing line: what kind of market this is, and the last thing the
 * strategies said about it.
 *
 * A sentence, not a row of badges. Nothing on it is a button, so nothing on it
 * should look like one.
 */
export function IntelligenceStrip({ scan }: IntelligenceStripProps) {
  const { t } = useTranslation()

  const latest = scan?.signals[0] ?? null
  useMinuteTick(latest !== null && !latest.active)

  const RegimeIcon = scan?.regime === 'trend' ? TrendingUp : Activity

  return (
    <div
      data-tip="signals"
      className="mt-2 flex h-[30px] shrink-0 items-center gap-2 overflow-hidden text-[13px] whitespace-nowrap text-muted-foreground"
    >
      <RegimeIcon className="size-4 shrink-0" />
      {!scan ? (
        <span>{t('intelligence.analyzing')}</span>
      ) : (
        <>
          {/* Regime — always known once enough candles are buffered */}
          {scan.regime !== null && (
            <span className="mr-3 shrink-0">
              {t('intelligence.regime')}{' '}
              <b className="font-medium text-foreground">
                {scan.regime === 'trend'
                  ? t('intelligence.trending')
                  : t('intelligence.choppy')}
              </b>
            </span>
          )}

          {!latest ? (
            <span className="truncate">
              {t('intelligence.noRecentSignals', { bars: scan.scannedBars })}
            </span>
          ) : (
            <Tooltip>
              <TooltipTrigger render={<span className="min-w-0 truncate" />}>
                <Trans
                  components={{
                    side: <Direction signal={latest.signal} />,
                  }}
                  i18nKey={
                    latest.active
                      ? 'intelligence.signalNow'
                      : 'intelligence.signalPast'
                  }
                  t={t}
                  values={{
                    ago: formatRelativeTime(latest.firstTs),
                    confidence: (latest.signal.confidence * 100).toFixed(0),
                    strategy: t(STRATEGY_KEYS[latest.signal.strategy]),
                  }}
                />
              </TooltipTrigger>
              <TooltipContent side="top" align="start" className="px-3 py-2.5">
                <p className="mb-1.5 text-xs text-muted-foreground">
                  {t('intelligence.recentSignals')}
                </p>
                <div className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-3 gap-y-1 text-[13px]">
                  {scan.signals.slice(0, HISTORY_LIMIT).map((s) => (
                    <Fragment key={`${s.signal.strategy}-${s.firstTs}`}>
                      <Direction signal={s.signal} />
                      <span>{t(STRATEGY_KEYS[s.signal.strategy])}</span>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {(s.signal.confidence * 100).toFixed(0)}%
                      </span>
                      <span className="text-right text-muted-foreground">
                        {s.active
                          ? t('intelligence.live')
                          : formatRelativeTime(s.firstTs)}
                      </span>
                    </Fragment>
                  ))}
                </div>
              </TooltipContent>
            </Tooltip>
          )}
        </>
      )}
    </div>
  )
}
