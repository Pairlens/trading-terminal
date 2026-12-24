// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect } from 'react'
import { Lock, ShieldCheck, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useIsMobile } from '@pairlens/ui'
import { Switch } from '@pairlens/ui/components/ui/switch'

import { RiskLimit } from './risk-limit'
import {
  Choice,
  Choices,
  Segments,
  SettingsBlock,
  SettingsButton,
  SettingsNote,
  SettingsPage,
  SettingsRow,
  SettingsRows,
  SettingsTitle,
  TWO_UP,
} from './settings-kit'
import type { ResetInterval } from '@/stores/risk-config-store'
import { OrderButton } from '@/components/terminal/order-button/order-button'
import { usePortfolioValue } from '@/hooks/use-portfolio-value'
import { useTradeConfirmMode } from '@/hooks/use-trade-confirm'
import { track } from '@/lib/analytics-events'
import { TRADE_CONFIRM_MODES, tradeHoldMs } from '@/lib/settings/trade-confirm'
import { CREDENTIAL_SCHEMAS } from '@/stores/credentials-store'
import { useRiskConfigStore } from '@/stores/risk-config-store'
import { useTradeConsentStore } from '@/stores/trade-consent-store'

const INTERVAL_MS: Record<ResetInterval, number> = {
  '4h': 4 * 60 * 60 * 1000,
  '12h': 12 * 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
}

const RESET_INTERVALS: ReadonlyArray<{
  value: ResetInterval
  labelKey: string
}> = [
  { value: '4h', labelKey: 'settings.risk.interval4h' },
  { value: '12h', labelKey: 'settings.risk.interval12h' },
  { value: 'daily', labelKey: 'settings.risk.intervalDaily' },
  { value: 'weekly', labelKey: 'settings.risk.intervalWeekly' },
]

function timeLeft(windowStart: number, interval: ResetInterval) {
  const total = INTERVAL_MS[interval] ?? INTERVAL_MS.daily
  const left = Math.max(0, total - (Date.now() - windowStart))
  const hours = Math.floor(left / 3_600_000)
  const minutes = Math.floor((left % 3_600_000) / 60_000)
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`
}

/** A percentage with no zeros nobody needs: 0.8, 22, 3.25. */
const short = (value: number) =>
  String(Number(value.toFixed(value < 10 ? 2 : 0)))

export function RiskSection() {
  const { t } = useTranslation()
  const store = useRiskConfigStore()

  useEffect(() => {
    store.checkWindowReset()
  }, []) // mount-only: window-reset check must not re-run on store updates

  const locked = store.ordersLocked || store.buyOrdersLocked

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('settings.risk.riskLimits')}
        description={t('settings.risk.riskLimitsDescription')}
      />

      {locked ? (
        <div
          role="status"
          className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-solid py-3.5 pr-3.5 pl-5 text-solid-foreground"
        >
          <Lock aria-hidden className="size-[22px] shrink-0" />
          <p className="min-w-48 flex-1 font-display text-lg leading-[1.15] font-semibold tracking-[-0.035em]">
            {store.ordersLocked
              ? t('settings.risk.lockBanner')
              : t('settings.risk.lockBannerBuys')}
          </p>
          <SettingsButton
            className="bg-solid-foreground text-solid hover:bg-solid-foreground/90"
            onClick={() => store.unlock()}
          >
            {t('settings.risk.unlockOrders')}
          </SettingsButton>
        </div>
      ) : null}

      <Limits />
      <OrderConfirmation />
      <AiTradePermissions />
      <ResetWindow />
    </SettingsPage>
  )
}

function Limits() {
  const { t } = useTranslation()
  const store = useRiskConfigStore()
  const { holdings, totalValue } = usePortfolioValue()

  // The biggest single holding, which is exactly what the limit caps.
  const biggest = holdings.reduce<(typeof holdings)[number] | null>(
    (best, h) => ((h.value ?? 0) > (best?.value ?? 0) ? h : best),
    null,
  )
  const exposure =
    totalValue > 0 && biggest?.value ? (biggest.value / totalValue) * 100 : 0
  const lost = Math.max(0, -store.dailyPnl)

  return (
    <div className="mt-4 *:first:border-t-0 *:first:pt-1">
      <RiskLimit
        title={t('settings.risk.lossTitle')}
        description={t('settings.risk.maxDailyLossDescription')}
        limit={store.maxDailyLoss}
        action={store.dailyLossAction}
        used={lost}
        usedText={
          lost > 0
            ? t('settings.risk.lostSoFar', { percent: short(lost) })
            : t('settings.risk.nothingLost')
        }
        usualEnd={10}
        step={0.5}
        startAt={3}
        percent
        onChange={({ limit, action }) =>
          store.updateConfig({
            ...(limit === undefined ? {} : { maxDailyLoss: limit }),
            ...(action === undefined ? {} : { dailyLossAction: action }),
          })
        }
      />
      <RiskLimit
        title={t('settings.risk.maxDailyTrades')}
        description={t('settings.risk.maxDailyTradesDescription')}
        limit={store.maxDailyTrades}
        action={store.dailyTradesAction}
        used={store.dailyTradeCount}
        usedText={t('settings.risk.placedSoFar', {
          trades: store.dailyTradeCount,
        })}
        usualEnd={30}
        step={1}
        startAt={10}
        onChange={({ limit, action }) =>
          store.updateConfig({
            ...(limit === undefined ? {} : { maxDailyTrades: limit }),
            ...(action === undefined ? {} : { dailyTradesAction: action }),
          })
        }
      />
      <RiskLimit
        title={t('settings.risk.sizeTitle')}
        description={t('settings.risk.maxPositionSizeDescription')}
        limit={store.maxPositionSize}
        action={store.positionSizeAction}
        used={exposure}
        usedText={
          biggest && exposure > 0
            ? t('settings.risk.biggestHolding', {
                percent: short(exposure),
                asset: biggest.currency,
              })
            : t('settings.risk.nothingHeld')
        }
        usualEnd={100}
        step={1}
        startAt={30}
        percent
        onChange={({ limit, action }) =>
          store.updateConfig({
            ...(limit === undefined ? {} : { maxPositionSize: limit }),
            ...(action === undefined ? {} : { positionSizeAction: action }),
          })
        }
      />
    </div>
  )
}

/**
 * The gesture that commits an order. Hold ships as the default because the
 * wait is the only thing standing between a mis-aimed cursor and a filled
 * order; this is where a trader who places size all day buys that time back.
 */
function OrderConfirmation() {
  const { t } = useTranslation()
  const [mode, setMode] = useTradeConfirmMode()
  const isMobile = useIsMobile()

  return (
    <SettingsBlock
      title={t('settings.risk.confirmGesture')}
      description={t('settings.risk.confirmGestureDescription')}
    >
      <Choices
        label={t('settings.risk.confirmGesture')}
        className={TWO_UP}
        value={mode}
        onChange={(next) => {
          setMode(next)
          track('risk_setting_changed', { setting: 'tradeConfirmMode' })
        }}
      >
        {TRADE_CONFIRM_MODES.map(({ value, labelKey, descKey }) => (
          <Choice
            key={value}
            value={value}
            title={t(labelKey)}
            description={t(descKey)}
          />
        ))}
      </Choices>
      <div className="mt-2.5 grid items-center gap-3.5 @[560px]/set:grid-cols-[minmax(0,1fr)_216px]">
        <SettingsNote icon={ShieldCheck} className="mt-0">
          {t('settings.risk.confirmGestureNote')}
        </SettingsNote>
        {/* The real button, wired to nothing. */}
        <OrderButton
          slide={isMobile}
          tone="paper"
          label={t('settings.risk.tryIt')}
          sentLabel={t('settings.risk.tryItDone')}
          holdMs={tradeHoldMs(false)}
          onConfirm={() => Promise.resolve(true)}
        />
      </div>
    </SettingsBlock>
  )
}

/**
 * The assistant's standing "don't ask again" grants, revocable here outside
 * the chat that created them.
 */
function AiTradePermissions() {
  const { t } = useTranslation()
  const paper = useTradeConsentStore((s) => s.paper)
  const liveMarkets = useTradeConsentStore((s) => s.liveMarkets)
  const setPaperAutoApprove = useTradeConsentStore((s) => s.setPaperAutoApprove)
  const setLiveAutoApprove = useTradeConsentStore((s) => s.setLiveAutoApprove)

  return (
    <SettingsBlock
      title={t('settings.risk.aiPermissions')}
      description={t('settings.risk.aiPermissionsDescription')}
    >
      <SettingsRows>
        <SettingsRow
          title={t('settings.risk.aiPaperAuto')}
          description={t('settings.risk.aiPaperAutoDescription')}
          labelFor="ai-paper-auto"
        >
          <Switch
            id="ai-paper-auto"
            checked={paper}
            onCheckedChange={setPaperAutoApprove}
          />
        </SettingsRow>
        <SettingsRow
          title={t('settings.risk.aiLiveAuto')}
          description={
            liveMarkets.length === 0
              ? t('settings.risk.aiLiveAutoEmpty')
              : t('settings.risk.aiLiveAutoDescription')
          }
          below={
            liveMarkets.length > 0 ? (
              <ul className="mt-2.5 flex flex-wrap gap-1.5">
                {liveMarkets.map((market) => (
                  <li key={market}>
                    <button
                      type="button"
                      aria-label={t('settings.risk.aiLiveAutoRevoke', {
                        market: CREDENTIAL_SCHEMAS[market]?.label ?? market,
                      })}
                      onClick={() => setLiveAutoApprove(market, false)}
                      className="flex h-9 cursor-pointer items-center gap-2 rounded-chip bg-card pr-2.5 pl-3 text-sm font-semibold transition-colors outline-hidden hover:bg-key focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {CREDENTIAL_SCHEMAS[market]?.label ?? market}
                      <X aria-hidden className="size-4 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null
          }
        />
      </SettingsRows>
    </SettingsBlock>
  )
}

function ResetWindow() {
  const { t, i18n } = useTranslation()
  const store = useRiskConfigStore()
  const pnl = store.dailyPnl

  return (
    <SettingsBlock
      title={t('settings.risk.resetWindow')}
      description={t('settings.risk.resetWindowDescription')}
    >
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-muted-foreground">
        <Segments
          label={t('settings.risk.resetWindow')}
          value={store.resetInterval}
          options={RESET_INTERVALS.map((o) => ({
            value: o.value,
            label: t(o.labelKey),
          }))}
          onChange={(resetInterval) => store.updateConfig({ resetInterval })}
        />
        <span>
          {t('settings.risk.timeRemaining', {
            time: timeLeft(store.windowStart, store.resetInterval),
          })}
        </span>
        <span className="ml-auto flex gap-x-5">
          <span>
            {t('settings.risk.dailyPnl')}{' '}
            <b
              className={
                pnl === 0
                  ? 'font-mono font-medium text-foreground'
                  : pnl > 0
                    ? 'font-mono font-medium text-up'
                    : 'font-mono font-medium text-down'
              }
            >
              {pnl > 0 ? '+' : ''}
              {pnl.toFixed(2)}%
            </b>
          </span>
          <span>
            {t('settings.risk.dailyTradeCount')}{' '}
            <b className="font-mono font-medium text-foreground">
              {store.dailyTradeCount}
              {store.maxDailyTrades > 0 ? ` / ${store.maxDailyTrades}` : ''}
            </b>
          </span>
        </span>
      </div>
      <p className="mt-2 text-[13px] text-muted-foreground">
        {t('settings.risk.windowStart')}:{' '}
        {new Date(store.windowStart).toLocaleString(i18n.language)}
      </p>
    </SettingsBlock>
  )
}
