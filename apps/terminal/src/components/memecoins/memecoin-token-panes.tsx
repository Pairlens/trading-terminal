// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The memecoin trade board's own three panes: what the token is, who is
 * trading it, and what the deployer can still do to it.
 *
 * These exist instead of the DEX pool panes because a memecoin desk and a pool
 * desk answer different questions. A pool is read in reserves, fee tier and
 * price impact; a memecoin is read in market cap against supply, holder count,
 * buys against sells, and whether the mint authority is still live. Pointing a
 * pool-stats pane at a bonding curve produces four correct numbers nobody
 * asked for.
 *
 * All three take a mint from the pane's active pair. The pair id on this class
 * is `address-QUOTE`, so the base leg IS the mint and nothing has to be
 * resolved by symbol.
 */
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Activity, Coins, ShieldAlert, ShieldCheck } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import type {
  LaunchpadFlowWindow,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'

import {
  PANE_TABLE_BODY,
  PaneEmpty,
  PaneErrorBanner,
  Th,
} from '@/components/panes/pane-primitives'
import { SplitBar, TrackBar } from '@/components/panes/figures'
import { SkeletonStatus } from '@/components/panes/pane-skeletons'
import { PanePairPicker } from '@/components/layout/pane-pair-picker'
import {
  ChangeCell,
  FlowRow,
  STATS_LEAD,
  StatLine,
  formatAge,
  formatCount,
  formatFlowCount,
  formatMcap,
} from '@/components/memecoins/memecoin-pane-primitives'
import { formatPrice } from '@/lib/format-price'
import {
  FlowTableSkeleton,
  StatLinesSkeleton,
  TokenStatsSkeleton,
} from '@/components/memecoins/memecoin-skeletons'
import { useLaunchpadToken } from '@/hooks/use-launchpad'
import { usePanePair } from '@/lib/layout/pane-context'
import { registerDisplayToken } from '@/stores/token-directory-store'

/**
 * The mint from a memecoin pair key.
 *
 * Splits on the LAST separator, the same rule `normalizeInstrumentId` uses:
 * the quote is always a plain ticker and the base is an address that may
 * itself contain nothing else worth splitting on.
 */
function mintOf(pairKey: string | undefined): string | null {
  if (!pairKey) return null
  const at = pairKey.lastIndexOf('-')
  const base = at === -1 ? pairKey : pairKey.slice(0, at)
  return base.length > 0 ? base : null
}

/** The gate every one of these panes opens with. */
function useToken(): {
  token: LaunchpadToken | null
  isLoading: boolean
  error: string | null
  throttled: boolean
  bound: boolean
} {
  const activePair = usePanePair()
  const mint = mintOf(activePair?.pairKey)
  // The venue IS the chain on this class, and it is what routes the read: a
  // Legendary row opens on Ethereum or Base as often as on Solana.
  const state = useLaunchpadToken(mint, activePair?.market)

  // A COLD link is the case this covers: someone pastes a memecoin URL and no
  // board row ever taught the directory this mint's ticker, so the header
  // shows 44 characters of base58. The lookup already knows the symbol; this
  // is what publishes it. Display only, never identity.
  const market = activePair?.market
  const symbol = state.token?.symbol
  const name = state.token?.name
  useEffect(() => {
    if (!market || !mint || !symbol) return
    registerDisplayToken({
      chain: market,
      address: mint,
      symbol,
      ...(name ? { name } : {}),
    })
  }, [market, mint, symbol, name])

  return { ...state, bound: !!mint }
}

function PaneFrame({
  title,
  state,
  skeleton,
  children,
}: {
  title: string
  state: ReturnType<typeof useToken>
  /**
   * This pane's own shape, with the figures taken out.
   *
   * Passed in rather than drawn here: a list of stats and a four-row table are
   * different shapes, and one generic placeholder standing in for both would
   * reflow whichever it guessed wrong. The frame owns WHEN a skeleton shows,
   * the pane owns what it looks like.
   */
  skeleton: React.ReactNode
  children: (token: LaunchpadToken) => React.ReactNode
}) {
  const { t } = useTranslation()
  if (!state.bound) return <PanePairPicker />
  if (state.isLoading) {
    // No paced note here, unlike the four board columns. All three panes read
    // ONE lookup, so the explanation would be printed three times in one
    // column for a single request. The columns each own their own read.
    return (
      <div aria-busy className="flex h-full flex-col">
        <SkeletonStatus label={t('memecoins.loading')} />
        {skeleton}
      </div>
    )
  }
  if (!state.token) {
    return (
      <div className="flex h-full flex-col">
        {state.error ? (
          <PaneErrorBanner
            venue={title}
            message={
              state.throttled ? state.error : t('memecoins.unavailableBody')
            }
          />
        ) : (
          <PaneEmpty
            icon={Coins}
            title={t('memecoins.token.emptyTitle')}
            body={t('memecoins.token.emptyBody')}
          />
        )}
      </div>
    )
  }
  return <div className="flex h-full flex-col">{children(state.token)}</div>
}

// ── Token Stats ──────────────────────────────────────────────────────

/** The four flow windows, shared by the dossier's move chips and the flow table. */
const WINDOWS: ReadonlyArray<{ id: LaunchpadFlowWindow; labelKey: string }> = [
  { id: 'm5', labelKey: 'memecoins.flow.m5' },
  { id: 'h1', labelKey: 'memecoins.flow.h1' },
  { id: 'h6', labelKey: 'memecoins.flow.h6' },
  { id: 'h24', labelKey: 'memecoins.flow.h24' },
]

/**
 * The lines Token Stats always carries.
 *
 * Launchpad and organic score are absent from the list on purpose: both are
 * conditional on the answer (an EVM token has neither), so ghosting them would
 * promise two rows that then vanish. The ones below are drawn unconditionally
 * by the real pane, so they are the honest shape to hold.
 */
const STATS_SKELETON_KEYS: ReadonlyArray<string> = [
  'memecoins.stats.price',
  'memecoins.stats.fdv',
  'memecoins.stats.liquidity',
  'memecoins.stats.volume24h',
  'memecoins.stats.holders',
  'memecoins.stats.age',
]

/** Prices are wide, holder counts are not. */
const STATS_VALUE_WIDTHS = ['w-16', 'w-14', 'w-12', 'w-12', 'w-8', 'w-8']

/**
 * The four moves, side by side under the number they move. Every trenches
 * terminal leads its token header with this row, and for a reason: the first
 * question about a memecoin is not what it is worth but which way it is
 * going, at the scale of the last five minutes and the last day at once.
 */
function MoveChips({ token }: { token: LaunchpadToken }) {
  const { t } = useTranslation()
  const windows = WINDOWS.filter((w) => token.flow[w.id])
  if (windows.length === 0) return null
  return (
    <div className="mt-3 flex gap-1.5">
      {windows.map((w) => (
        <div
          key={w.id}
          className="min-w-0 flex-1 rounded-chip bg-well px-1.5 py-[7px] text-center"
        >
          <div className="text-xs leading-none text-muted-foreground">
            {t(w.labelKey)}
          </div>
          <div className="mt-1.5 truncate font-mono text-[12.5px] leading-none font-medium tabular-nums">
            <ChangeCell percent={token.flow[w.id]!.priceChangePercent} />
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * How far along its curve the token is, as a bar the width of the pane.
 *
 * A percentage the terminal worked out from the market cap, rather than one
 * the venue published, wears a tilde: it is accurate to a fraction of a point
 * in the middle of the curve and can drift a couple of points near the top,
 * which is exactly where somebody decides whether to front-run a migration.
 */
function Curve({ token }: { token: LaunchpadToken }) {
  const { t } = useTranslation()
  if (token.graduatedAt || token.curveProgress === null) {
    return (
      <StatLine label={t('memecoins.stats.curve')}>
        {token.graduatedAt ? (
          t('memecoins.stats.graduated')
        ) : (
          <span
            className="text-muted-foreground"
            title={t('memecoins.curveUnknown')}
          >
            ·
          </span>
        )}
      </StatLine>
    )
  }
  const percent = Math.round(token.curveProgress * 100)
  return (
    <div className="mt-3 mb-1.5">
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="truncate text-muted-foreground">
          {t('memecoins.stats.curve')}
        </span>
        <span className="font-mono text-[12.5px] font-medium tabular-nums">
          {token.source === 'jupiter-gems' ? '' : '~'}
          {percent}%
        </span>
      </div>
      <TrackBar
        percent={percent}
        fill="bg-asset-memecoin"
        className="mt-1.5 bg-well"
      />
    </div>
  )
}

export function MemeTokenStatsPane() {
  const { t } = useTranslation()
  const state = useToken()
  return (
    <PaneFrame
      title={t('panes.memeTokenStats')}
      state={state}
      skeleton={
        <TokenStatsSkeleton
          labels={STATS_SKELETON_KEYS.map((key) => t(key))}
          valueWidths={STATS_VALUE_WIDTHS}
        />
      }
    >
      {(token) => (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {token.marketCapUsd ? (
            <>
              <p
                className={cn(
                  STATS_LEAD,
                  '-ml-[0.045em] truncate font-display leading-none font-semibold tracking-[-0.05em]',
                )}
              >
                {formatMcap(token.marketCapUsd)}
              </p>
              <p className="mt-1.5 text-[12.5px] text-muted-foreground">
                {t('memecoins.stats.marketCap')}
              </p>
            </>
          ) : (
            <StatLine label={t('memecoins.stats.marketCap')}>·</StatLine>
          )}
          <MoveChips token={token} />
          <Curve token={token} />
          <div className="mt-1.5">
            <StatLine label={t('memecoins.stats.price')}>
              {token.priceUsd !== null && token.priceUsd > 0
                ? formatPrice(token.priceUsd)
                : '·'}
            </StatLine>
            <StatLine label={t('memecoins.stats.fdv')}>
              {formatMcap(token.fdvUsd)}
            </StatLine>
            <StatLine label={t('memecoins.stats.liquidity')}>
              {formatMcap(token.liquidityUsd)}
            </StatLine>
            <StatLine label={t('memecoins.stats.volume24h')}>
              {formatMcap(token.flow.h24?.volumeUsd ?? null)}
            </StatLine>
            <StatLine label={t('memecoins.stats.holders')}>
              {formatCount(token.holders)}
            </StatLine>
            <StatLine label={t('memecoins.stats.age')}>
              {formatAge(token.createdAt, Date.now())}
            </StatLine>
            {token.launchpad ? (
              <StatLine label={t('memecoins.stats.launchpad')}>
                {token.launchpad}
              </StatLine>
            ) : null}
            {token.organicScore !== null ? (
              <StatLine label={t('memecoins.stats.organicScore')}>
                {Math.round(token.organicScore)}
              </StatLine>
            ) : null}
          </div>
        </div>
      )}
    </PaneFrame>
  )
}

// ── Buy / Sell Flow ──────────────────────────────────────────────────

export function MemeFlowPane() {
  const { t } = useTranslation()
  const state = useToken()
  return (
    <PaneFrame
      title={t('panes.memeFlow')}
      state={state}
      // The real table, headers and window labels included. Both are the
      // pane's own structure rather than anything the feed decides.
      skeleton={
        <div className="min-h-0 flex-1">
          <table className={cn('w-full', PANE_TABLE_BODY)}>
            <thead>
              <tr>
                <Th>{t('memecoins.flow.window')}</Th>
                <Th align="right">{t('memecoins.columns.change')}</Th>
                <Th align="right">{t('memecoins.flow.volume')}</Th>
                <Th className="text-center">{t('memecoins.columns.flow')}</Th>
              </tr>
            </thead>
            <tbody>
              <FlowTableSkeleton
                windowLabels={WINDOWS.map((w) => t(w.labelKey))}
              />
            </tbody>
          </table>
        </div>
      }
    >
      {(token) => {
        const populated = WINDOWS.filter((w) => token.flow[w.id])
        if (populated.length === 0) {
          return (
            <PaneEmpty
              icon={Activity}
              title={t('memecoins.flow.emptyTitle')}
              body={t('memecoins.flow.emptyBody')}
            />
          )
        }
        return (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <table className={cn('w-full', PANE_TABLE_BODY)}>
                <thead>
                  <tr>
                    <Th>{t('memecoins.flow.window')}</Th>
                    <Th align="right">{t('memecoins.columns.change')}</Th>
                    <Th align="right">{t('memecoins.flow.volume')}</Th>
                    <Th className="text-center">
                      {t('memecoins.columns.flow')}
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {populated.map((w) => {
                    const flow = token.flow[w.id]!
                    return (
                      <FlowRow
                        key={w.id}
                        label={t(w.labelKey)}
                        change={
                          <ChangeCell percent={flow.priceChangePercent} />
                        }
                        volume={formatMcap(flow.volumeUsd)}
                        buys={formatFlowCount(flow.buys)}
                        sells={formatFlowCount(flow.sells)}
                        bar={
                          flow.buys + flow.sells > 0 ? (
                            <SplitBar
                              upPercent={
                                (flow.buys / (flow.buys + flow.sells)) * 100
                              }
                            />
                          ) : (
                            <span className="block h-[5px] rounded-full bg-well" />
                          )
                        }
                      />
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )
      }}
    </PaneFrame>
  )
}

// ── Token Safety ─────────────────────────────────────────────────────

/**
 * One audit line, in three states rather than two.
 *
 * `null` is UNKNOWN and it renders as unknown. That distinction is the whole
 * point of the pane: a source that published no audit must never show a
 * check, because a check here is read as permission to size up. Neither state is
 * green or red: those two mean money made and lost.
 */
function SafetyLine({
  label,
  safe,
  safeText,
  unsafeText,
}: {
  label: string
  safe: boolean | null
  safeText: string
  unsafeText: string
}) {
  const { t } = useTranslation()
  return (
    <StatLine label={label}>
      {safe === null ? (
        <span className="text-muted-foreground">{t('memecoins.unknown')}</span>
      ) : safe ? (
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="size-3.5 text-muted-foreground" />
          {safeText}
        </span>
      ) : (
        <span className="flex items-center gap-1.5 text-caution">
          <ShieldAlert className="size-3.5" />
          {unsafeText}
        </span>
      )}
    </StatLine>
  )
}

/**
 * The three audit lines every source is asked for. Deployer mints is left out
 * for the same reason the launchpad line is: it only exists when the source
 * published one.
 */
const SAFETY_SKELETON_KEYS: ReadonlyArray<string> = [
  'memecoins.safety.mintAuthority',
  'memecoins.safety.freezeAuthority',
  'memecoins.safety.topHolders',
]

const SAFETY_VALUE_WIDTHS = ['w-12', 'w-12', 'w-8']

export function MemeSafetyPane() {
  const { t } = useTranslation()
  const state = useToken()
  return (
    <PaneFrame
      title={t('panes.memeSafety')}
      state={state}
      skeleton={
        <StatLinesSkeleton
          labels={SAFETY_SKELETON_KEYS.map((key) => t(key))}
          valueWidths={SAFETY_VALUE_WIDTHS}
        />
      }
    >
      {(token) => {
        const audit = token.audit
        if (!audit) {
          return (
            <PaneEmpty
              icon={ShieldAlert}
              title={t('memecoins.safety.emptyTitle')}
              body={t('memecoins.safety.emptyBody')}
            />
          )
        }
        const concentrated =
          audit.topHoldersPercent !== null && audit.topHoldersPercent > 0.3
        return (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <SafetyLine
                label={t('memecoins.safety.mintAuthority')}
                safe={audit.mintAuthorityDisabled}
                safeText={t('memecoins.safety.revoked')}
                unsafeText={t('memecoins.safety.live')}
              />
              <SafetyLine
                label={t('memecoins.safety.freezeAuthority')}
                safe={audit.freezeAuthorityDisabled}
                safeText={t('memecoins.safety.revoked')}
                unsafeText={t('memecoins.safety.live')}
              />
              <StatLine label={t('memecoins.safety.topHolders')}>
                {audit.topHoldersPercent === null ? (
                  <span className="text-muted-foreground">
                    {t('memecoins.unknown')}
                  </span>
                ) : (
                  <span className={cn(concentrated && 'text-caution')}>
                    {(audit.topHoldersPercent * 100).toFixed(1)}%
                  </span>
                )}
              </StatLine>
              {audit.devMints !== null ? (
                <StatLine label={t('memecoins.safety.devMints')}>
                  {formatCount(audit.devMints)}
                  {audit.devMigrations !== null ? (
                    <span className="text-muted-foreground">
                      {' '}
                      /{' '}
                      {t('memecoins.safety.devMigrations', {
                        count: audit.devMigrations,
                      })}
                    </span>
                  ) : null}
                </StatLine>
              ) : null}
            </div>
          </>
        )
      }}
    </PaneFrame>
  )
}
