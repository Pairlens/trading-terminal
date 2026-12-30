// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { AlertTriangle, MapPin, Settings2, X } from 'lucide-react'
import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { Input } from '@pairlens/ui/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@pairlens/ui/components/ui/select'
import { Switch } from '@pairlens/ui/components/ui/switch'
import { executeWorkflow } from '@pairlens/workflow-engine/executor'
import { checkWorkflowMarketCompat } from '@pairlens/workflow-engine/market-compat'
import { findExitsWithoutEntry } from '@pairlens/workflow-engine/validator'
import { isTokenAddress } from '@pairlens/shared/market-ref'
import { OrderButton } from './order-button/order-button'
import { OrderReceipt } from './ticket/order-receipt'
import {
  AmountWell,
  PriceWell,
  QuickPick,
  QuickRow,
  SideKeys,
  Slip,
  SlipButton,
  StoppedSlip,
  TicketRow,
  UseBar,
} from './ticket/ticket-parts'
import { SwapExecutionControls } from './swap-execution-controls'
import { TradeConnectGate } from './trade-connect-gate'
import { FundingEntryRow } from './funding-entry-row'
import { PredictionOrderSummary } from './prediction-payout-card'
import { CHAIN_NAME, WalletSelector } from './wallet-selector'
import type { ReactNode, Ref, RefObject } from 'react'
import type { OrderButtonHandle } from './order-button/order-button'
import type { OrderReceiptData } from './ticket/order-receipt'

import type {
  WorkflowDSL,
  WorkflowExecutionResult,
} from '@pairlens/workflow-engine/types'
import type { BalanceRecord } from '@/stores/balances-store'
import type { TicketExits } from '@/lib/orders/ticket-exits'
import { toast } from '@/lib/messages'
import { clearOrderTrouble, orderTrouble } from '@/lib/messages/order-messages'
import { OutcomeSwitch } from '@/components/predictions/outcome-switch'
import { track } from '@/lib/analytics-events'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import { sendPrices } from '@/lib/motion/send-prices'
import {
  ticketFields,
  ticketKey,
  useTicketDraftStore,
} from '@/stores/ticket-draft-store'
import { useSwapPresets } from '@/hooks/use-swap-presets'
import { swapExecutionOf } from '@/lib/trading/swap-presets'
import {
  createTicketExecutor,
  limitsStopLoss,
} from '@/lib/workflows/ticket-executor'
import { coinsHeld, tokensHeld } from '@/lib/workflows/held-coins'

import { splitPairAssets } from '@/lib/pairs'
import { tokenTicker } from '@/lib/dex/token-label'
import { useDisplayTokenByAddress } from '@/stores/token-directory-store'
import { formatPredictionPrice, formatPrice } from '@/lib/format-price'
import { useContractSize } from '@/lib/futures/contract-size'
import {
  balanceScopeFor,
  credentialsForMarket,
} from '@/lib/venues/credential-alias'
import { leverageLabel } from '@/lib/futures/leverage-label'
import {
  clampLeverage,
  contractsToBase,
  estimateLiquidationPrice,
  leveragePresets,
  perpNotional,
} from '@/lib/futures/ticket-math'
import {
  centsToPrice,
  clampPriceCents,
  contractsForAmount,
  normalizeContracts,
  predictionFillPrice,
  predictionSibling,
  priceToCents,
} from '@/lib/predictions/ticket-math'
import { formatResolutionDate } from '@/lib/format-time'
import { predictionCollateral } from '@/lib/predictions/collateral'
import { predictionQuestionOf } from '@/components/pair-picker/pair-picker-data'
import {
  registerPredictionOutcome,
  usePredictionDirectoryStore,
  usePredictionOutcome,
} from '@/stores/prediction-directory-store'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { ShortcutHint } from '@/components/shortcut-hints'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'

import { useMarketData } from '@/lib/market-data-provider'
import {
  exchangeOrder,
  outcomeOrder,
  perpOrder,
  swapOrder,
} from '@/lib/orders/terminal-order'
import {
  NO_EXITS,
  exitsPlan,
  exitsWay,
  hasExits,
  orderExits,
  resultAt,
  sentOrder,
  wrongExits,
} from '@/lib/orders/ticket-exits'
import { usePairlens } from '@/lib/pairlens-provider'
import {
  useOptionalCandleData,
  useOptionalTickerData,
} from '@/lib/chart-terminal-context'
import { liveQuotePrice } from '@/lib/live-price'
import { useRiskConfigStore } from '@/stores/risk-config-store'
import { usePortfolioValue } from '@/hooks/use-portfolio-value'
import {
  contractDecimals,
  evaluatePositionSize,
  lowerToLimit,
  orderNotionalUsd,
} from '@/lib/risk/position-size'
import { marginMoney } from '@/lib/futures/margin-money'
import { useInPicture } from '@/lib/layout/board-picture'
import { useComeForward, usePaneWallet } from '@/lib/layout/pane-context'
import { isRegionExplicitlySet } from '@/lib/region-settings'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { useEquitySessionPhase } from '@/hooks/use-equity-session'
import { useTradeConfirmMode } from '@/hooks/use-trade-confirm'
import { useCancelWaiting } from '@/hooks/use-cancel-waiting'
import { useKeybindingLabels } from '@/hooks/use-keybindings'
import { useClosedToOrder } from '@/hooks/use-closed-here'
import { useOrderTicket } from '@/hooks/use-order-keys'
import {
  AMOUNT_COMMANDS,
  nothingSent,
  orderKeys,
} from '@/lib/orders/order-keys'
import { followSent } from '@/lib/orders/waiting-orders'
import { tradeHoldMs } from '@/lib/settings/trade-confirm'
import { sayClosed } from '@/lib/venues/closed-here'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'
import {
  CREDENTIAL_SCHEMAS,
  useCredentialsStore,
} from '@/stores/credentials-store'
import { useWalletsStore } from '@/stores/wallets-store'
import {
  dexBalanceCredentialKey,
  getBalances,
  subscribeBalances,
} from '@/stores/balances-store'
import { upsertOrderEvent } from '@/stores/order-events-store'
import { useWorkflowStore } from '@/stores/workflow-store'
import { useWorkflowRunStore } from '@/stores/workflow-run-store'
import { sayWorkflowRun } from '@/components/workflows/workflow-run-message'
import { requireUnlockForTrade } from '@/lib/security/lock-store'
import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'
import i18n from '@/lib/i18n'
import { stepCompatReason, stepTypeLabelById } from '@/lib/registry-labels'
import { chartLinkProps } from '@/lib/market-ref/link'

const SELL_SHARES = [25, 50, 75, 100] as const

// ── Helpers ───────────────────────────────────────────────────────────

function useBalanceMap(credentialId?: string): Map<string, BalanceRecord> {
  const balances = useSyncExternalStore(
    subscribeBalances,
    getBalances,
    getBalances,
  )
  const map = new Map<string, BalanceRecord>()
  for (const b of balances) {
    if (credentialId && b.credentialId !== credentialId) continue
    map.set(b.currency, b)
  }
  return map
}

/** The account choice, standing in the ticket as a field of it. */
const ACCOUNT_ROW = 'w-full bg-well [&>svg:last-child]:ml-auto'

function computeSellSize(available: string, pct: number): string {
  const n = parseFloat(available) * (pct / 100)
  if (!Number.isFinite(n) || n <= 0) return ''
  return n.toFixed(8).replace(/\.?0+$/, '')
}

/** An amount as a ticket says it: grouped, and never rounded into a lie. */
function formatTicketAmount(value: number, decimals = 8): string {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals === 2 ? 2 : 0,
    maximumFractionDigits: decimals,
  })
}

/** Without the 1e-7 that a number field would show. */
const plainPrice = (price: number | null): string => {
  const written = String(price ?? '')
  return written.includes('e')
    ? Number(written)
        .toFixed(14)
        .replace(/\.?0+$/, '')
    : written
}

/** What a trade wins or loses: the sign is the news. */
const signedAmount = (value: number): string =>
  `${value < 0 ? '-' : '+'}${formatTicketAmount(Math.abs(value), 2)}`

function formatAvailable(v: string): string {
  const n = Number(v)
  if (!Number.isFinite(n)) return '0'
  if (n >= 1_000)
    return n.toLocaleString(undefined, { maximumFractionDigits: 2 })
  if (n >= 1) return n.toFixed(4)
  if (n > 0) return n.toPrecision(4)
  return '0'
}

// ── Preset Config Dialog ──────────────────────────────────────────────

function PresetsConfigDialog({
  presets,
  onChange,
  open,
  onOpenChange,
  quoteAsset,
}: {
  presets: Array<number>
  onChange: (presets: Array<number>) => void
  open: boolean
  onOpenChange: (open: boolean) => void
  quoteAsset: string
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<Array<string>>([])

  useEffect(() => {
    if (open) setDraft(presets.map(String))
  }, [open, presets])

  const updateSlot = (i: number, v: string) => {
    setDraft((prev) => prev.map((s, j) => (j === i ? v : s)))
  }

  const addSlot = () => setDraft((prev) => [...prev, ''])
  const removeSlot = (i: number) =>
    setDraft((prev) => prev.filter((_, j) => j !== i))

  const handleSave = () => {
    const parsed = draft.map(Number).filter((n) => Number.isFinite(n) && n > 0)
    if (parsed.length === 0) return
    onChange(parsed)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xs">
        <DialogHeader>
          <DialogTitle>
            {t('terminal.trade.presetsTitle', { quote: quoteAsset })}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          {draft.map((v, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                type="number"
                className="h-7 flex-1 font-mono text-xs"
                value={v}
                onChange={(e) => updateSlot(i, e.target.value)}
                placeholder="0"
              />
              {draft.length > 1 && (
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-destructive"
                  onClick={() => removeSlot(i)}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
          {draft.length < 6 && (
            <button
              type="button"
              className="text-xs text-muted-foreground hover:text-foreground"
              onClick={addSlot}
            >
              + {t('terminal.trade.addPreset')}
            </button>
          )}
        </div>
        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" onClick={handleSave}>
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Trade Entry Panel ─────────────────────────────────────────────────

export type LivePrices = {
  latestPrice: number | undefined
  bestBid: number | null
  bestAsk: number | null
}

type TradeEntryPanelProps = {
  market: string
  pairKey: string
  /**
   * Latest prices via a stable ref instead of props — ticker/candle data
   * updates several times per second, and passing it as props would
   * re-render this whole form on every tick. Submit handlers read fresh
   * values from the ref at call time.
   */
  pricesRef: RefObject<LivePrices>
}

export const TradeEntryPanel = memo(function TradeEntryPanel({
  market,
  pairKey,
  pricesRef,
}: TradeEntryPanelProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [orderType, setOrderType] = useState<'market' | 'limit' | 'workflow'>(
    'market',
  )
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(
    null,
  )
  const [sizeCcy, setSizeCcy] = usePersistedState<'base' | 'quote'>(
    'trade:sizeCcy',
    'quote',
  )
  const [size, setSize] = useState('')
  const [limitPrice, setLimitPrice] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [presetsConfigOpen, setPresetsConfigOpen] = useState(false)
  const [regionHintDismissed, setRegionHintDismissed] = useState(false)
  const [unlockOpen, setUnlockOpen] = useState(false)
  const [receipt, setReceipt] = useState<OrderReceiptData | null>(null)
  const amountRef = useRef<HTMLInputElement>(null)
  const entryRef = useRef<HTMLLabelElement>(null)
  const targetRef = useRef<HTMLLabelElement>(null)
  const stopRef = useRef<HTMLLabelElement>(null)
  // The take profit and the stop loss of a trade that was drawn, and what the
  // drawing said. A field that still says the same wears an outline.
  const [exits, setExits] = useState<TicketExits>(NO_EXITS)
  const [drawn, setDrawn] = useState<(TicketExits & { price: string }) | null>(
    null,
  )
  const withoutExits = useCallback(() => {
    setExits(NO_EXITS)
    setDrawn(null)
  }, [])
  useEffect(withoutExits, [market, pairKey, withoutExits])

  const [, setAssetClassMap] = usePersistedState<Record<string, string>>(
    'pair-picker.assetClassMap',
    {},
  )

  const {
    placeOrder,
    placeUnattendedOrder,
    status: mdStatus,
    availableMarkets,
    refreshWalletBalances,
  } = useMarketData()
  const { pluginManager } = usePairlens()
  const wallet = usePaneWallet()
  const credentials = useCredentialsStore((s) => s.credentials)
  const loaded = useCredentialsStore((s) => s.loaded)
  // A sealed vault empties the store because it could not read, not because
  // there is nothing there — so "Connect account" would send a user who
  // already has keys off to enter them a second time.
  const credentialsSealed = useCredentialsStore((s) => s.sealed)
  const load = useCredentialsStore((s) => s.load)
  const cryptoWallets = useWalletsStore((s) => s.wallets)
  const walletsLoaded = useWalletsStore((s) => s.loaded)
  const walletsSealed = useWalletsStore((s) => s.sealed)
  const loadWallets = useWalletsStore((s) => s.load)
  const wfWorkflows = useWorkflowStore((s) => s.workflows)
  const wfLoad = useWorkflowStore((s) => s.load)

  // DEX markets trade from a crypto wallet (on-chain swaps); CEX markets
  // trade from exchange API credentials.
  const marketInfo = availableMarkets.find((m) => m.marketId === market)
  // Polymarket is BOTH: it signs with an EVM key AND it is an event exchange.
  // Only the first half is a DEX question, so the two are separate flags —
  // `usesWallet` gates which credential store this ticket reads, `isDex` gates
  // the swap paths (slippage, input-leg sizing, on-chain journaling). Reading
  // one for the other is what would have sent a contract order down a swap.
  const isPrediction = marketInfo?.assetClasses.includes('prediction') ?? false
  const usesWallet = marketInfo?.walletChain != null
  const isDex = usesWallet && !isPrediction
  // Resting limit orders (Jupiter Trigger / KyberSwap LO) where supported
  const dexSupportsLimit = isDex && marketInfo?.dexLimitOrders === true
  // Equities trade on a session clock, which crypto does not. Read off the
  // connector's declared asset classes rather than a venue allowlist, so a
  // second stock broker inherits the session controls for free.
  const isEquities = marketInfo?.assetClasses?.includes('stocks') === true
  // Perpetual futures. Independent of every flag above: a perp venue is a CEX
  // that takes API keys (so `usesWallet` stays false and the credential path
  // is unchanged), it is not a swap, not an event contract and not an equity.
  // What it adds is leverage, a reduce-only intent, and a size denominated in
  // contracts rather than in the base asset.
  const isPerp = marketInfo?.assetClasses.includes('crypto-perp') ?? false
  const maxLeverage = marketInfo?.maxLeverage ?? 1

  // Derived here rather than beside the other pair state above, because a
  // stock's key is the bare ticker and its quote can only come from the venue.
  const { base: baseAsset, quote: quoteAsset } = splitPairAssets(pairKey, {
    equity: isEquities,
  })

  // What the ticket CALLS the base asset, which on a DEX pair is not what it
  // is keyed by: the leg is a contract address, and `Sell 0xdac17f958d2ee52…`
  // above a size field is a ticket nobody can read. Display only — the balance
  // lookups below and everything in `OrderParams` keep the raw leg, because
  // the address is the identity and a ticker is hundreds of tokens.
  const basePin = useDisplayTokenByAddress(
    isTokenAddress(baseAsset) ? baseAsset : undefined,
    market,
  )
  const baseLabel = tokenTicker(baseAsset, basePin).label

  // Base units per contract, for the base-equivalent hint and the risk guard.
  // `known` is what decides whether the hint renders at all: on a venue whose
  // contract IS one unit of the base, restating the count would be noise.
  const { contractSize, known: contractSizeKnown } = useContractSize(
    market,
    pairKey,
  )
  const showBaseEquivalent = isPerp && contractSizeKnown && contractSize !== 1

  const [presets, setPresets] = usePersistedState<Array<number>>(
    `trade:presets:${quoteAsset}`,
    [10, 25, 50, 100],
  )
  // A separate slot rather than a swapped key: `usePersistedState` binds its
  // key at mount, and a prediction pair's "quote" is a date fragment
  // (`KXBTCD-26AUG15-T53`) that would name a nonsense preset bucket. Three
  // slots, not four: the fourth chip in the row is Max, which is a balance and
  // not a preset.
  const [predictionPresets, setPredictionPresets] = usePersistedState<
    Array<number>
  >('trade:presets:predictionUsd', [25, 50, 100])

  // ── Prediction identity ──
  // The pair key is a venue ticker; what it MEANS was pinned by the row that
  // opened it. Splitting it on '-' (which the spot path above does) would read
  // `KXBTCD-26AUG15-T53` as the pair KXBTCD/26AUG15.
  const pinnedOutcome = usePredictionOutcome(pairKey)
  const directoryEntries = usePredictionDirectoryStore((s) => s.outcomes)
  const outcomeLabel = pinnedOutcome?.outcome ?? ''
  const question = pinnedOutcome ? predictionQuestionOf(pinnedOutcome) : pairKey
  const resolvesAt = pinnedOutcome?.endMs
  const sibling = useMemo(
    () =>
      isPrediction
        ? predictionSibling(pairKey, market, directoryEntries)
        : null,
    [isPrediction, pairKey, market, directoryEntries],
  )
  // Kalshi takes no market order at all — every order carries a price. The
  // toggle is hidden rather than disabled: an order type this venue never
  // accepts is not a choice the user declined, it is one that does not exist.
  const limitOnly = isPrediction && marketInfo?.limitOnly === true

  // Steps in the selected workflow this venue cannot execute (e.g. a
  // stop-loss on an exchange without native trigger orders). Blocks
  // submission — running would place some orders and then fail mid-flow.
  const workflowCompatIssues = useMemo(() => {
    if (orderType !== 'workflow' || !selectedWorkflowId || !marketInfo)
      return []
    const workflow = wfWorkflows.find((w) => w.id === selectedWorkflowId)
    if (!workflow) return []
    return checkWorkflowMarketCompat(workflow, marketInfo)
  }, [orderType, selectedWorkflowId, wfWorkflows, marketInfo])

  // A plan saved with exits and no order before them would sell what the user
  // already holds, or open a position the other way.
  const workflowOpensNothing = useMemo(() => {
    const workflow = wfWorkflows.find((w) => w.id === selectedWorkflowId)
    return workflow !== undefined && findExitsWithoutEntry(workflow).length > 0
  }, [selectedWorkflowId, wfWorkflows])

  // This venue has no stop at market, so the one in the plan goes out with a
  // limit price. In a crash that is the difference between out and not out.
  const workflowLimitsStop = useMemo(() => {
    const workflow = wfWorkflows.find((w) => w.id === selectedWorkflowId)
    return (
      workflow !== undefined &&
      marketInfo !== undefined &&
      limitsStopLoss(workflow, marketInfo)
    )
  }, [selectedWorkflowId, wfWorkflows, marketInfo])

  useEffect(() => {
    load()
    loadWallets()
    wfLoad()
  }, [load, loadWallets, wfLoad])

  // Alias-resolved: a futures venue signs with its spot sibling's key, so a
  // raw `c.market === market` filter finds nothing for `binance-futures` no
  // matter how many Binance keys are stored, and the connect gate below then
  // blurs a ticket for an account that is already connected.
  const marketCreds = credentialsForMarket(credentials, market)
  const selectedCred =
    wallet && !usesWallet
      ? marketCreds.find((c) => c.id === wallet.walletId)
      : undefined
  const selectedWallet =
    wallet && usesWallet
      ? cryptoWallets.find((w) => w.id === wallet.walletId)
      : undefined

  // Wallets that can sign for this venue. One EVM key covers every EVM chain,
  // so the match is on the chain, not the market.
  const chainWallets = usesWallet
    ? cryptoWallets.filter((w) => w.chain === marketInfo?.walletChain)
    : []

  // Nothing on this ticket can reach an order book: no API keys for the
  // exchange, no wallet for the chain, or a connector that only streams prices.
  // Blur it behind the connect gate rather than leaving a form that looks
  // perfectly live right up to the rejection.
  //
  // A sealed vault is excluded on purpose — the store is empty because it could
  // not be read, not because there is nothing in it, and "connect an account"
  // would send a user who already has keys off to enter them a second time.
  // In a picture of a board there is no account to connect and nothing to press,
  // so the form is shown as it is once there is one.
  const inPicture = useInPicture()
  const needsConnect =
    !inPicture &&
    marketInfo != null &&
    !(usesWallet ? walletsSealed : credentialsSealed) &&
    (usesWallet ? walletsLoaded : loaded) &&
    (!marketInfo.capabilities.includes('trade') ||
      (usesWallet ? chainWallets.length === 0 : marketCreds.length === 0))

  // Every wallet venue's balances are recorded under the namespaced key, not
  // the bare wallet id — the same wallet holds independent balances per venue.
  // An aliased venue is the same shape: one exchange key holds a spot balance
  // and a futures margin balance, and they are not the same number.
  const balanceMap = useBalanceMap(
    usesWallet
      ? wallet
        ? dexBalanceCredentialKey(wallet.walletId, market)
        : undefined
      : wallet
        ? balanceScopeFor(wallet.walletId, market)
        : undefined,
  )

  // Slippage, priority fee, tip and lane come from the execution preset in
  // force, three profiles shared with the launchpad quick buy and the phone.
  // The class only picks the STARTING slot: a memecoin ticket opens on Fast.
  const routeParams = useParams({ strict: false })
  const instrumentClass =
    routeParams.cls === 'memecoin' ? ('memecoin' as const) : undefined
  const swapPresets = useSwapPresets(instrumentClass)
  const slippageBps = swapPresets.active.slippageBps
  // The fee and lane fields are Solana's. An EVM swap carries slippage alone,
  // so nothing else rides on the order there and the analytics never claim a
  // lane the connector did not use.
  const isSolanaSwap = isDex && marketInfo?.walletChain === 'solana'
  const swapExecution = isSolanaSwap
    ? swapExecutionOf(swapPresets.active)
    : undefined

  // Pre-market / after-hours routing for equities. Deliberately NOT persisted:
  // those sessions are thin, and a toggle left on from last night would send
  // tomorrow's order somewhere the trader stopped thinking about.
  const [extendedHours, setExtendedHours] = useState(false)
  // Only plain limit orders are eligible at the venue, so the flag cannot
  // survive a switch to Market or Workflow.
  const extendedHoursEligible = isEquities && orderType === 'limit'
  useEffect(() => {
    if (!extendedHoursEligible && extendedHours) setExtendedHours(false)
  }, [extendedHoursEligible, extendedHours])

  // Where the trading day is, from the broker's own calendar. Null on a crypto
  // venue, and null until the first read lands — neither of which may be read
  // as "the market is open".
  const sessionPhase = useEquitySessionPhase(isEquities)
  /**
   * Outside regular hours the venue accepts nothing but a limit order: those
   * sessions have no continuous auction to fill a market order against. The
   * ticket coerces the type and says why, rather than letting the trader
   * compose an order the venue will reject after they press Buy.
   */
  const outsideRegularHours =
    isEquities && sessionPhase !== null && sessionPhase !== 'rth'
  useEffect(() => {
    if (outsideRegularHours && orderType !== 'limit') setOrderType('limit')
  }, [outsideRegularHours, orderType])

  // Pre-market and after-hours default the routing ON: an order entered at
  // 07:40 is meant for the session the trader is looking at, and the previous
  // default queued it silently for the next open. Still one tap to clear, and
  // still never persisted — once the user has an opinion on this ticket, it is
  // theirs until the pair changes.
  const [extendedHoursTouched, setExtendedHoursTouched] = useState(false)
  useEffect(() => {
    setExtendedHoursTouched(false)
  }, [market, pairKey])
  useEffect(() => {
    if (extendedHoursTouched || !extendedHoursEligible) return
    if (sessionPhase === 'pre' || sessionPhase === 'post') {
      setExtendedHours(true)
    }
  }, [extendedHoursTouched, extendedHoursEligible, sessionPhase])

  // Leverage and reduce-only. Deliberately NOT persisted, for the reason
  // `extendedHours` is not: 25x left over from last night is a decision the
  // trader stopped thinking about, and a reduce-only flag carried onto a
  // market where nothing is open turns the next order into a rejection.
  //
  // Null until the user picks one on this market and pair, and the ticket says
  // so. Leverage is account state at the venue: sending a default 1x would
  // quietly rewrite a 20x symbol the trader set up elsewhere, and SHOWING one
  // would promise a margin the order does not have. So it rides only on a
  // deliberate choice, and never on a reduce-only order.
  const [leverage, setLeverage] = useState<number | null>(null)
  const [reduceOnly, setReduceOnly] = useState(false)
  useEffect(() => {
    // Both reset on every venue or contract change. The clamp is separate
    // from the reset because a venue switch can also LOWER the ceiling, and
    // 100x silently surviving onto a 20x venue is a rejection at submit.
    setLeverage((current) =>
      current === null ? null : clampLeverage(current, maxLeverage),
    )
  }, [maxLeverage])
  useEffect(() => {
    setLeverage(null)
    setReduceOnly(false)
  }, [market, pairKey])

  // A price belongs to the instrument that was on screen when it was typed, and
  // so does an amount of its coins or contracts. Neither may wait in the ticket
  // for the next pair: 60000 left over from BTC buys ETH at whatever it costs,
  // and a key sends that before anybody has read it. Money stays money, so 100
  // USDT is still there on the next pair that is paid in USDT.
  //
  // On a prediction the empty field is also what lets the price field re-seed
  // itself from this venue's own book.
  const countedIn = isPrediction
    ? 'stake'
    : isPerp
      ? `contracts ${market} ${pairKey}`
      : sizeCcy === 'base'
        ? `coins ${baseAsset}`
        : `money ${quoteAsset}`
  const typedFor = useRef({ pairKey, countedIn })
  useEffect(() => {
    const before = typedFor.current
    typedFor.current = { pairKey, countedIn }
    if (before.pairKey === pairKey) return
    setLimitPrice('')
    if (before.countedIn !== countedIn) setSize('')
  }, [pairKey, countedIn])

  // Prediction venues never run workflows (the step catalogue is spot-shaped),
  // and a limit-only venue is coerced the same way the DEX branch below does.
  useEffect(() => {
    if (!isPrediction) return
    if (limitOnly && orderType !== 'limit') setOrderType('limit')
    else if (orderType === 'workflow') setOrderType('market')
  }, [isPrediction, limitOnly, orderType])

  // DEX venues support market swaps and, where the venue offers resting
  // orders, limit orders and workflows: a take-profit leg IS a resting order,
  // so a venue that can rest one can run the exit plan. A swap-only venue
  // gets neither, and the type falls back to the swap.
  useEffect(() => {
    if (!isDex) return
    if (
      (orderType === 'workflow' || orderType === 'limit') &&
      !dexSupportsLimit
    ) {
      setOrderType('market')
    }
  }, [isDex, dexSupportsLimit, orderType])

  // Keep on-chain balances fresh for the pair on screen (covers the sell
  // side's Avail display for tokens outside the default scan set)
  const selectedWalletId = selectedWallet?.id
  useEffect(() => {
    if (!isDex || !selectedWalletId) return
    refreshWalletBalances(market, selectedWalletId, pairKey)
  }, [isDex, selectedWalletId, market, pairKey, refreshWalletBalances])

  // Portfolio value + per-asset USD prices, for the maxPositionSize guard.
  // Venue-scoped: a futures connector records its margin balances under its own
  // namespace, so the bare credential id measures a futures order against a
  // portfolio of zero — and a zero denominator turns the cap off entirely.
  const { totalValueUsd, priceUsd } = usePortfolioValue(
    selectedCred ? balanceScopeFor(selectedCred.id, market) : undefined,
  )

  // The connector's display name as the middle rung, matching the phone
  // ticket. `CREDENTIAL_SCHEMAS` is keyed on the CREDENTIAL market, so a venue
  // that borrows another's key has no entry of its own and the label fell
  // straight through to the shouted market id, 'BINANCE-FUTURES'.
  const exchangeLabel =
    CREDENTIAL_SCHEMAS[market]?.label ??
    marketInfo?.displayName ??
    market.toUpperCase()
  const showRegionHint =
    !regionHintDismissed && marketCreds.length > 0 && !isRegionExplicitlySet()

  const sizeAsset = sizeCcy === 'base' ? baseLabel : quoteAsset
  const availableBase = balanceMap.get(baseAsset)?.total ?? '0'
  const availableQuote = balanceMap.get(quoteAsset)?.total ?? '0'
  // One shared rule with the phone's ticket — see `predictionCollateral`.
  const collateral = predictionCollateral((c) => balanceMap.get(c)?.total)
  // What the Max chip stakes. Floored to cents rather than rounded: a chip
  // that asks for a hundredth of a cent more than the account holds is a
  // rejection the user cannot see the cause of.
  const maxCollateral = (() => {
    const total = Number(collateral.total)
    if (!Number.isFinite(total) || total <= 0) return ''
    return String(Math.floor(total * 100) / 100)
  })()
  // A short is paid for with money too, there are no coins to sell.
  const margin = marginMoney(quoteAsset, balanceMap.values())
  const availableDisplay = isPrediction
    ? `${formatAvailable(collateral.total)} ${collateral.currency}`
    : isPerp
      ? `${formatAvailable(margin.total)} ${margin.currency}`
      : side === 'sell'
        ? `${formatAvailable(availableBase)} ${baseLabel}`
        : `${formatAvailable(availableQuote)} ${quoteAsset}`

  // ── Live price sample ──
  // The ref above is written by the stream without waking this component, and
  // on a desk whose holdings are all stablecoins nothing else re-renders the
  // form — the notional, the liquidation estimate and the prediction payout
  // sat frozen at whatever the price was when the ticket last happened to
  // repaint. `TicketPriceSampler` is the bounded fix: it subscribes to the
  // per-tick contexts itself and wakes this form at most once a second.
  //
  // Mounted only where a figure actually moves on its own, which is any order
  // that takes the market's price. A limit ticket prices off the field the
  // user typed.
  const [priceSample, setPriceSample] = useState<TicketPriceSample | null>(null)
  // Beside a drawing's entry too, which the price may reach before the press.
  const samplingPrice = orderType !== 'limit' || drawn !== null
  // Identity-stable when nothing moved, so a quiet book does not re-render the
  // fields being typed into once a second.
  const handlePriceSample = useCallback((sample: TicketPriceSample) => {
    setPriceSample((prev) =>
      prev &&
      prev.last === sample.last &&
      prev.bid === sample.bid &&
      prev.ask === sample.ask
        ? prev
        : sample,
    )
  }, [])

  // ── Prediction order figures ──
  // Cents in the field, dollars on the wire. The conversion happens here and
  // in `handleSubmit`, nowhere else.
  //
  // `predictionLimitPrice` is null for anything outside (0, 100) cents, and
  // every consumer below refuses on null rather than substituting a bound: a
  // price left over from another instrument is not a price, and clamping it
  // silently bought contracts at the venue's worst offer.
  const predictionLimitPrice = isPrediction ? centsToPrice(limitPrice) : null
  const predictionPriceInvalid =
    isPrediction &&
    orderType === 'limit' &&
    limitPrice !== '' &&
    predictionLimitPrice === null
  // The price the order is SIZED against, which is the far touch on a market
  // order — a 61/68 book is a 10% difference in how many contracts $100 buys.
  const predictionPrice = isPrediction
    ? predictionFillPrice({
        limitPrice: orderType === 'limit' ? predictionLimitPrice : null,
        bid: priceSample?.bid ?? pricesRef.current.bestBid,
        ask: priceSample?.ask ?? pricesRef.current.bestAsk,
        last: priceSample?.last ?? pricesRef.current.latestPrice ?? null,
        side,
      })
    : null
  // Dollars in the field, contracts on the wire. The field holds what the user
  // typed; this is the only thing that reaches `placeOrder`, and the summary
  // and the submit gate both read it so the three can never disagree.
  const contracts = isPrediction
    ? Number(
        contractsForAmount({
          amountUsd: Number(size),
          price: predictionPrice,
          side,
        }),
      )
    : 0

  // ── Perp order figures ──
  // The reference price is the limit price when there is one and the live last
  // price otherwise, exactly as the risk guard picks it — so the notional this
  // ticket shows is the notional the guard will measure. On a market order it
  // comes from the sampler above rather than the ref, for the reason stated
  // there.
  const perpReferencePrice = !isPerp
    ? null
    : orderType === 'limit'
      ? Number(limitPrice) || null
      : (priceSample?.last ?? pricesRef.current.latestPrice ?? null)
  const perpContracts = isPerp ? Number(size) : 0
  const perpBaseEquivalent =
    showBaseEquivalent && perpContracts > 0
      ? contractsToBase(perpContracts, contractSize)
      : null
  const perpNotionalValue = isPerp
    ? perpNotional({
        contracts: perpContracts,
        contractSize,
        price: perpReferencePrice,
      })
    : null
  const perpLiquidation = isPerp
    ? estimateLiquidationPrice({
        entryPrice: perpReferencePrice,
        leverage,
        side,
      })
    : null

  // ── The exits that go with it ──
  const lastPrice = priceSample?.last ?? pricesRef.current.latestPrice ?? null
  const referencePrice =
    orderType === 'limit' && !isPrediction
      ? Number(limitPrice) || null
      : lastPrice
  // A plan has exits of its own, and an order that closes has nothing to lose.
  const exitsGo =
    marketInfo && hasExits(exits) && orderType !== 'workflow' && !reduceOnly
      ? exitsWay(marketInfo, orderType, sizeCcy)
      : null
  const wrong = exitsGo ? wrongExits(exits, side, referencePrice) : null
  const exitsWait = exitsGo === 'market-only' || exitsGo === 'never'

  // Whether something that can sign is picked. Without it the ticket has no
  // mode to wear, and cream would read as "this is paper" about an order
  // nobody can place.
  const hasAccount = Boolean(usesWallet ? selectedWallet : selectedCred)

  // Live funds (DEX swaps are always on-chain; CEX honors the credential mode)
  // get a longer hold + an explicit "funds commit" note.
  const accountMode = usesWallet ? 'live' : (selectedCred?.mode ?? 'paper')
  const isLiveOrder = accountMode === 'live'

  const closed = useClosedToOrder(
    hasAccount
      ? {
          market,
          pair: pairKey,
          side,
          mode: accountMode,
          reduceOnly: isPerp && reduceOnly,
        }
      : null,
  )

  const canSubmit =
    (usesWallet ? selectedWallet : selectedCred) &&
    mdStatus === 'connected' &&
    !submitting &&
    Number(size) > 0 &&
    !closed &&
    !exitsWait &&
    !wrong?.target &&
    !wrong?.stop &&
    // A prediction amount that buys less than one whole contract is not an
    // order the venue can take, however valid the dollar figure looks.
    (!isPrediction || contracts >= 1) &&
    (orderType === 'market' ||
      (orderType === 'limit' &&
        (isPrediction
          ? predictionLimitPrice !== null
          : Number(limitPrice) > 0)) ||
      (orderType === 'workflow' &&
        selectedWorkflowId !== null &&
        !workflowOpensNothing &&
        workflowCompatIssues.length === 0))

  // Press & hold by default, single click if the user asked for one. The
  // button applies the gesture; the note under it has to say which one is on,
  // or a click-mode user is told to hold a button that fires on release.
  const [confirmMode] = useTradeConfirmMode()
  const submitHint = useMemo(() => {
    const hold = confirmMode === 'hold'
    const gesture =
      orderType === 'workflow'
        ? t(hold ? 'terminal.trade.holdToRun' : 'terminal.trade.clickToRun')
        : t(hold ? 'terminal.trade.holdToPlace' : 'terminal.trade.clickToPlace')
    // Whose money it is depends on the account, so say nothing before one is
    // picked: "no real money" under a live balance would be a wrong promise.
    if (!hasAccount) return gesture
    return t('terminal.trade.gestureAndMoney', {
      gesture,
      money: isLiveOrder
        ? t('terminal.trade.realMoneyOn', { venue: exchangeLabel })
        : t('terminal.trade.noRealMoney'),
    })
  }, [confirmMode, orderType, hasAccount, isLiveOrder, exchangeLabel, t])

  // ── What the amount means ──
  const typedAmount = Number(size)
  const hasAmount = Number.isFinite(typedAmount) && typedAmount > 0
  /** The same amount said in the other leg, under the one being typed. */
  const otherLeg = (() => {
    if (!hasAmount) return null
    if (isPrediction) {
      return contracts >= 1
        ? t('terminal.trade.contractCount', {
            count: contracts,
            formatted: contracts.toLocaleString(),
          })
        : null
    }
    if (isPerp) {
      return perpBaseEquivalent !== null
        ? `${formatTicketAmount(perpBaseEquivalent)} ${baseLabel}`
        : perpNotionalValue !== null
          ? `${formatTicketAmount(perpNotionalValue, 2)} ${quoteAsset}`
          : null
    }
    if (referencePrice === null) return null
    return sizeCcy === 'quote'
      ? `${formatTicketAmount(typedAmount / referencePrice)} ${baseLabel}`
      : `${formatTicketAmount(typedAmount * referencePrice, 2)} ${quoteAsset}`
  })()

  // ── The user's own limit, read before the order is ──
  //
  // The guard on the order path is the one that counts. This is the same sum
  // done live, so the ticket can show how much of the limit an order takes and
  // stop asking for a press it already knows will be refused.
  const maxPositionSize = useRiskConfigStore((s) => s.maxPositionSize)
  const positionSizeAction = useRiskConfigStore((s) => s.positionSizeAction)
  const limitApplies =
    !usesWallet &&
    selectedCred !== undefined &&
    maxPositionSize > 0 &&
    positionSizeAction !== 'off' &&
    totalValueUsd > 0
  const notionalUsd =
    limitApplies && hasAmount
      ? orderNotionalUsd(
          {
            pair: pairKey,
            size: isPrediction ? contracts : typedAmount,
            quoteDenominated: !isPrediction && !isPerp && sizeCcy === 'quote',
            price: isPrediction ? predictionPrice : referencePrice,
            ...(isPerp && contractSizeKnown ? { contractSize } : {}),
          },
          priceUsd,
        )
      : null
  const verdict = evaluatePositionSize(
    notionalUsd,
    totalValueUsd,
    maxPositionSize,
  )
  const stoppedByLimit =
    limitApplies &&
    orderType !== 'workflow' &&
    verdict.exceeds &&
    (positionSizeAction === 'block_all' ||
      (positionSizeAction === 'block_buys' && side === 'buy'))
  // The most the limit allows, in whatever the amount field is counting. An
  // order's worth scales with its size, so it is the same share of both.
  const mostWithin = (ratioPct: number, limitPct: number) =>
    lowerToLimit({
      amount: typedAmount,
      ratioPct,
      limitPct,
      decimals: isPerp
        ? contractDecimals(contractSizeKnown ? contractSize : null)
        : isPrediction || sizeCcy === 'quote'
          ? 2
          : 6,
    })
  const mostAllowed = stoppedByLimit
    ? mostWithin(verdict.ratioPct, maxPositionSize)
    : null
  const lowerLabel = (amount: number) =>
    t('terminal.trade.lowerTo', {
      amount: `${amount.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${isPerp ? t('terminal.trade.contracts').toLowerCase() : isPrediction ? collateral.currency : sizeAsset}`,
    })

  // Selling a balance uses up the balance, not the limit.
  const heldBase = Number(availableBase)
  const sellingBalance =
    side === 'sell' && !isPrediction && !isPerp && heldBase > 0
  const sellingBase = !hasAmount
    ? 0
    : sizeCcy === 'base'
      ? typedAmount
      : referencePrice
        ? typedAmount / referencePrice
        : 0

  // What the trade comes to at each end, before fees.
  const coins = !hasAmount
    ? 0
    : isPerp
      ? contractSizeKnown
        ? contractsToBase(typedAmount, contractSize)
        : 0
      : sizeCcy === 'base'
        ? typedAmount
        : referencePrice
          ? typedAmount / referencePrice
          : 0
  const results = exitsGo
    ? {
        target: wrong?.target
          ? null
          : resultAt(exits.target, side, referencePrice, coins),
        stop: wrong?.stop
          ? null
          : resultAt(exits.stop, side, referencePrice, coins),
      }
    : null
  // A limit order past the price does not wait for it.
  const fillsAtOnce =
    orderType === 'limit' &&
    drawn !== null &&
    limitPrice !== '' &&
    limitPrice === drawn.price &&
    lastPrice !== null &&
    (side === 'buy'
      ? Number(limitPrice) > lastPrice * 1.001
      : Number(limitPrice) < lastPrice * 0.999)

  const handleSideChange = (newSide: 'buy' | 'sell') => {
    // The other way round they are on the wrong side of the price.
    if (newSide !== side) withoutExits()
    setSide(newSide)
  }

  // ── An order worked out in another panel, or drawn ──
  // It fills the fields and stops there. The press, the account and every
  // check are still this ticket's.
  const comeForward = useComeForward()
  const draft = useTicketDraftStore((s) => s.draft)
  const draftKey = ticketKey(market, pairKey)
  useEffect(() => {
    // A draft is for a ticket that can be used.
    if (inPicture) return
    return useTicketDraftStore.getState().arrive(draftKey)
  }, [draftKey, inPicture])
  useEffect(() => {
    if (inPicture) return
    if (!draft || isPrediction) return
    // Contracts can only be counted once their size is known.
    if (draft.size && isPerp && !contractSizeKnown) return
    const taken = useTicketDraftStore.getState().take(draftKey)
    if (!taken) return
    setReceipt(null)
    setSide(taken.side)
    const resting = taken.price !== null && (!isDex || dexSupportsLimit)
    setOrderType(resting ? 'limit' : 'market')
    const price = resting ? plainPrice(taken.price) : ''
    if (resting) setLimitPrice(price)
    setExits(taken.exits ?? NO_EXITS)
    setDrawn(taken.exits ? { ...taken.exits, price } : null)
    if (taken.exits) setReduceOnly(false)
    comeForward()
    if (!taken.size) {
      const { from } = taken
      requestAnimationFrame(() => {
        // The one thing a drawing does not say.
        if (amountRef.current?.value === '') {
          amountRef.current.focus({ preventScroll: true })
        }
        if (!from) return
        void sendPrices([
          { from: from.price, to: entryRef.current },
          { from: from.target, to: targetRef.current },
          { from: from.stop, to: stopRef.current },
        ])
      })
      return
    }
    const fields = ticketFields(
      { side: taken.side, ...taken.size },
      isPerp ? contractSize : null,
    )
    if (fields.unit) setSizeCcy(fields.unit)
    setSize(fields.size)
    if (prefersReducedMotion()) return
    amountRef.current?.closest('label')?.animate(
      [
        {
          background: 'var(--solid)',
          color: 'var(--solid-foreground)',
        },
        {},
      ],
      { duration: 900, easing: 'ease-out' },
    )
  }, [
    comeForward,
    contractSize,
    contractSizeKnown,
    dexSupportsLimit,
    draft,
    draftKey,
    isDex,
    isPerp,
    isPrediction,
    setSizeCcy,
  ])

  const handleSellShare = (percent: number) => {
    setSize(computeSellSize(availableBase, percent))
    setSizeCcy('base')
  }

  // Taking the other side of the same question is a pair switch, not a form
  // toggle: the two outcomes are two instruments with two books. Pin first, so
  // the destination knows what it is before the route resolves it.
  const handleSwitchOutcome = () => {
    if (!sibling) return
    if (!directoryEntries[sibling.pairKey] && pinnedOutcome) {
      registerPredictionOutcome(sibling.pairKey, {
        ...pinnedOutcome,
        outcome: sibling.label,
        name: `${question} - ${sibling.label}`,
      })
    }
    setAssetClassMap((prev) => ({ ...prev, [sibling.pairKey]: 'prediction' }))
    // The venue rides in the address, so the sibling opens on the SAME venue
    // this outcome came from. Both outcomes of one market are two books on
    // one venue; resolving by class could land the other one elsewhere.
    const venue = pinnedOutcome?.market ?? market
    void navigate(
      chartLinkProps({ cls: 'prediction', market: venue, id: sibling.pairKey }),
    )
  }

  /**
   * What a placed order leaves behind. The receipt waits in a ref until the
   * button has finished saying so, because clearing the amount under a button
   * that is still playing its finish would blank the thing being confirmed.
   */
  const receiptRef = useRef<OrderReceiptData | null>(null)
  const pairOnScreen = `${market}:${pairKey}`
  const pairRef = useRef<string | null>(pairOnScreen)
  pairRef.current = pairOnScreen
  useEffect(() => {
    pairRef.current = pairOnScreen
    return () => {
      pairRef.current = null
    }
  }, [pairOnScreen])
  useEffect(() => setReceipt(null), [pairOnScreen])

  const placed = (data: OrderReceiptData, byKey: boolean): true => {
    receiptRef.current = data
    // A receipt takes the button's place, which is where the next key would
    // land, so an order sent by key says so in a message. So does one whose
    // reader moved on while the venue was answering: there is no ticket left to
    // print on, and an order nobody confirms reads as lost.
    if (byKey || pairRef.current !== pairOnScreen) {
      toast.success(sentLabel, {
        description: [
          data.side === 'buy'
            ? t('terminal.trade.buy')
            : t('terminal.trade.sell'),
          data.amount !== null ? formatTicketAmount(data.amount) : '',
          data.unit,
        ]
          .filter(Boolean)
          .join(' '),
      })
    }
    return true
  }

  const handleDone = (byKey: boolean) => {
    // The ticket stays as it is: the next press sends the same again.
    if (byKey) return
    setReceipt(receiptRef.current)
    receiptRef.current = null
    setSize('')
    withoutExits()
  }

  const handleNewOrder = (from: 'pointer' | 'keyboard') => {
    setReceipt(null)
    // Tearing the receipt off from the keyboard lands in the amount, which is
    // where the next order starts.
    if (from === 'keyboard') {
      requestAnimationFrame(() =>
        amountRef.current?.focus({ preventScroll: true }),
      )
    }
  }

  /** Runs a plan with the ticket's side and amount. Null when it never began. */
  const runPlan = async (
    plan: WorkflowDSL,
    account: { id: string },
    source: 'workflow' | 'trade_panel' | 'order_key',
  ): Promise<WorkflowExecutionResult | null> => {
    // One identity check for the whole run, here, while the user is still
    // in front of the screen. The steps below deliberately do NOT go
    // through the gated `placeOrder`: a workflow can hold a `wait` of up
    // to 24 hours before it places the stop-loss it owes, by which time
    // the idle trigger has locked the terminal and the gate would cancel
    // that order outright — leaving a live position unprotected.
    const allowed = await requireUnlockForTrade()
    if (!allowed) {
      toast.error(i18n.t('security.lock.orderCancelled'))
      return null
    }

    const orderExecutor = createTicketExecutor({
      placeOrder: placeUnattendedOrder,
      latestPrice: () => pricesRef.current.latestPrice,
      triggerOrders: marketInfo?.triggerOrders === true,
      needsLimit: marketInfo?.triggerNeedsLimitPrice,
      brackets: marketInfo?.brackets,
      source,
      account: usesWallet
        ? {
            walletId: account.id,
            slippageBps,
            ...(swapExecution ? { swap: swapExecution } : {}),
          }
        : { id: account.id, mode: accountMode },
      ...(isPerp
        ? {
            perp: {
              reduceOnly,
              ...(leverage !== null ? { leverage } : {}),
            },
          }
        : {
            heldCoins: async () => {
              if (!usesWallet) {
                return coinsHeld(
                  await pluginManager.execute(
                    'trading:balances',
                    { action: 'fetch', credentialId: account.id },
                    { market },
                  ),
                  baseAsset,
                )
              }
              return tokensHeld(
                await pluginManager.execute(
                  'trading:balances',
                  { walletId: account.id, pair: pairKey },
                  { market },
                ),
                baseAsset,
                baseLabel,
              )
            },
          }),
    })

    // Show live toast immediately, feed it progress as steps execute
    const { onStepComplete, onComplete } = sayWorkflowRun(plan.name)

    const result = await executeWorkflow(
      plan,
      {
        workflowId: plan.id,
        market,
        pair: pairKey,
        side,
        amount: size,
        // A perp is sized in contracts whichever currency spot was left on.
        tgtCcy: isPerp || sizeCcy === 'base' ? 'base_ccy' : 'quote_ccy',
        mode: accountMode,
      },
      orderExecutor,
      { onStepComplete },
    )

    onComplete(result)
    if (source === 'workflow') {
      track('workflow_run_completed', {
        status: result.status,
        step_count: result.results.length,
      })
    }
    useWorkflowRunStore.getState().record({
      timestamp: Date.now(),
      pair: pairKey,
      market,
      mode: accountMode,
      result,
    })
    if (usesWallet) refreshWalletBalances(market, account.id, pairKey)
    // The run has its own message with every step in it, so the ticket
    // prints no receipt: it just goes back to being a ticket.
    return result
  }

  /** Sends the order. Resolves true only when the venue took it. */
  const handleSubmit = async (byKey: boolean): Promise<boolean> => {
    const source = byKey ? ('order_key' as const) : ('trade_panel' as const)
    clearOrderTrouble()
    if (!canSubmit) return false
    // One that waits at a price can be cancelled with a key right away.
    const send = (id: string, order: Parameters<typeof placeOrder>[0]) => {
      const result = placeOrder(order)
      return orderType === 'limit'
        ? followSent({ market, pair: pairKey, accountId: id }, result)
        : result
    }

    // ── Prediction path: contracts at a probability price ──
    //
    // Ordered before the wallet branch on purpose: Polymarket satisfies both
    // tests and its orders are contracts, not swaps.
    if (isPrediction) {
      const account = usesWallet ? selectedWallet : selectedCred
      if (!account) return false
      const priceDollars = predictionLimitPrice
      // Belt and braces behind the disabled button: an out-of-range field
      // must never reach the venue as a clamped worst-case price.
      if (orderType === 'limit' && priceDollars === null) return false
      setSubmitting(true)
      try {
        const result = await send(
          account.id,
          outcomeOrder({
            market,
            pair: pairKey,
            side,
            // Contracts, whole. The venue counts them, and the field's dollars
            // were converted once, above, where the summary read the same
            // figure.
            contracts: normalizeContracts(contracts),
            type: orderType === 'limit' ? 'limit' : 'market',
            price: priceDollars,
            account: { id: account.id, mode: accountMode },
            source,
          }),
        )
        if (result.success) {
          return placed(
            {
              orderId: result.orderId,
              side,
              kind: orderType === 'limit' ? 'limit' : 'market',
              // What was sent, not what was typed.
              amount: contracts,
              unit: outcomeLabel || t('terminal.trade.contracts').toLowerCase(),
              price: predictionPrice,
              quote: collateral.currency,
              venue: exchangeLabel,
              formatPrice: formatPredictionPrice,
            },
            byKey,
          )
        } else {
          orderTrouble(
            t('terminal.trade.orderRejected'),
            result.error ?? t('common.unknownError'),
          )
        }
      } catch (err) {
        orderTrouble(t('terminal.trade.orderFailed'), String(err))
      } finally {
        setSubmitting(false)
      }
      return false
    }

    // ── Workflow path: an entry ladder or an exit plan, on an exchange
    // account or a wallet. Ordered before the swap branch on purpose: a wallet
    // ticket only reaches this order type on a venue that rests orders (the
    // tab is gated on `dexSupportsLimit`), and the executor below carries the
    // wallet where the exchange executor carries the credential. ──
    if (orderType === 'workflow') {
      const account = usesWallet ? selectedWallet : selectedCred
      if (!account) return false
      const workflow = wfWorkflows.find((w) => w.id === selectedWorkflowId)
      if (!workflow) return false
      setSubmitting(true)
      try {
        // Safety net behind the disabled submit button: never start a run
        // whose steps this venue cannot execute, or that only closes.
        if (findExitsWithoutEntry(workflow).length > 0) {
          toast.error(t('terminal.trade.workflowNoEntry'))
          return false
        }
        if (marketInfo) {
          const compatIssues = checkWorkflowMarketCompat(workflow, marketInfo)
          if (compatIssues.length > 0) {
            orderTrouble(
              t('terminal.trade.workflowUnsupported'),
              compatIssues
                .map(
                  (i) =>
                    `${stepTypeLabelById(t, 'workflows', i.stepType, i.stepLabel)}: ${stepCompatReason(t, 'workflows', i.stepType, i.reason)}`,
                )
                .join(' · '),
            )
            return false
          }
        }

        const run = await runPlan(workflow, account, 'workflow')
        return run?.status === 'completed'
      } catch (err) {
        orderTrouble(t('terminal.trade.orderFailed'), String(err))
      } finally {
        setSubmitting(false)
      }
      return false
    }

    // ── DEX path: on-chain swap / resting limit order from a wallet ──
    if (isDex) {
      if (!selectedWallet) return false
      setSubmitting(true)
      try {
        if (orderType === 'limit') {
          const order = swapOrder({
            market,
            pair: pairKey,
            side,
            type: 'limit',
            amount: size,
            amountIn: sizeCcy,
            limitPrice,
            walletId: selectedWallet.id,
            slippageBps,
            source,
          })
          const result = await placeOrder(order)

          if (result.success) {
            upsertOrderEvent({
              orderId: result.orderId ?? crypto.randomUUID(),
              market,
              pair: pairKey,
              side,
              type: 'limit',
              size: order.size,
              price: String(limitPrice),
              fillSize: '0',
              avgPrice: '0',
              mode: 'live',
              status: 'live',
              fee: '0',
              feeCcy: '',
              ts: Date.now(),
              account: { walletId: selectedWallet.id },
            })
            refreshWalletBalances(market, selectedWallet.id, pairKey)
            return placed(
              {
                orderId: result.orderId,
                side,
                kind: 'limit',
                amount: Number(order.size),
                unit: baseLabel,
                price: Number(limitPrice),
                quote: quoteAsset,
                venue: exchangeLabel,
              },
              byKey,
            )
          } else {
            orderTrouble(
              t('terminal.trade.limitOrderFailed'),
              result.error ?? 'Unknown error',
            )
          }
          return false
        }

        const price = pricesRef.current.latestPrice
        const order = swapOrder({
          market,
          pair: pairKey,
          side,
          type: 'market',
          amount: size,
          amountIn: sizeCcy,
          lastPrice: price,
          walletId: selectedWallet.id,
          slippageBps,
          source,
          ...(swapExecution ? { swap: swapExecution } : {}),
        })
        const result = await placeOrder(order)

        if (result.success) {
          // Swaps fill atomically — journal the trade locally (there is no
          // exchange order stream to echo it back).
          const fillPrice = price ?? 0
          const baseFill =
            side === 'buy'
              ? fillPrice > 0
                ? Number(order.size) / fillPrice
                : 0
              : Number(order.size)
          upsertOrderEvent({
            orderId: result.orderId ?? crypto.randomUUID(),
            market,
            pair: pairKey,
            side,
            type: 'market',
            size: baseFill.toFixed(8),
            price: String(fillPrice),
            fillSize: baseFill.toFixed(8),
            avgPrice: String(fillPrice),
            mode: 'live',
            status: 'filled',
            fee: '0',
            feeCcy: '',
            ts: Date.now(),
          })
          refreshWalletBalances(market, selectedWallet.id, pairKey)
          return placed(
            {
              orderId: result.orderId,
              side,
              kind: 'market',
              amount: baseFill > 0 ? baseFill : null,
              unit: baseLabel,
              price: fillPrice > 0 ? fillPrice : null,
              quote: quoteAsset,
              venue: exchangeLabel,
            },
            byKey,
          )
        } else {
          orderTrouble(
            t('terminal.trade.swapFailed'),
            result.error ?? t('common.unknownError'),
          )
        }
      } catch (err) {
        orderTrouble(t('terminal.trade.swapFailed'), String(err))
      } finally {
        setSubmitting(false)
      }
      return false
    }

    if (!selectedCred) return false
    setSubmitting(true)
    try {
      // ── maxPositionSize guard (single order as a % of portfolio) ──
      const risk = useRiskConfigStore.getState()
      if (risk.maxPositionSize > 0 && risk.positionSizeAction !== 'off') {
        const refPrice =
          orderType === 'limit'
            ? Number(limitPrice)
            : (pricesRef.current.latestPrice ?? null)
        const notionalUsd = orderNotionalUsd(
          {
            pair: pairKey,
            size: Number(size),
            // A perp is sized in contracts, whatever the unit toggle was left on.
            quoteDenominated: !isPerp && sizeCcy === 'quote',
            price: refPrice,
            // Only when the venue actually told us. An unknown contract size
            // passed as 1 is a claim, and on a 0.001 BTC contract it is a
            // thousandfold overstatement — the guard resolves it itself.
            ...(isPerp && contractSizeKnown ? { contractSize } : {}),
          },
          priceUsd,
        )
        const { exceeds, ratioPct } = evaluatePositionSize(
          notionalUsd,
          totalValueUsd,
          risk.maxPositionSize,
        )
        if (exceeds) {
          const blocks =
            risk.positionSizeAction === 'block_all' ||
            (risk.positionSizeAction === 'block_buys' && side === 'buy')
          if (blocks) {
            // It fills in the amount and stops there. Placing the order stays
            // the button's job.
            const most = mostWithin(ratioPct, risk.maxPositionSize)
            orderTrouble(
              t('terminal.trade.orderBlocked'),
              t('common.positionSizeExceeded', {
                ratioPct: ratioPct.toFixed(1),
                maxPositionSize: risk.maxPositionSize,
              }),
              [
                ...(most !== null
                  ? [
                      {
                        label: lowerLabel(most),
                        onPress: () => setSize(String(most)),
                        below: true,
                      },
                    ]
                  : []),
                {
                  label: t('terminal.trade.riskSettings'),
                  onPress: () => useSettingsDialogStore.getState().open('risk'),
                  below: true,
                  quiet: true,
                },
              ],
            )
            return false
          }
          toast.warning(
            t('terminal.trade.largePosition', {
              ratioPct: ratioPct.toFixed(1),
              maxPositionSize: risk.maxPositionSize,
            }),
          )
        }
      }

      if (exitsGo === 'after') {
        const run = await runPlan(
          exitsPlan(
            exits,
            t(
              side === 'buy'
                ? 'terminal.trade.buyAsset'
                : 'terminal.trade.sellAsset',
              { asset: buttonAsset },
            ),
          ),
          selectedCred,
          source,
        )
        // The order went, even where an exit did not: the message says so and
        // stays. A ticket still filled in would ask to buy a second time.
        return run !== null && sentOrder(run)
      }

      // Standard Market/Limit order
      const typed = {
        market,
        pair: pairKey,
        side,
        type: orderType,
        limitPrice,
        account: selectedCred,
        source,
        ...(exitsGo === 'together' ? { exits: orderExits(exits) } : {}),
      }
      const result = await send(
        selectedCred.id,
        isPerp
          ? perpOrder({
              ...typed,
              contracts: size,
              reduceOnly,
              // Leverage is applied per order (the connector sets it on the
              // symbol first, idempotently), which is why it rides ONLY when
              // the user moved the selector: it is account state at the venue.
              ...(leverage !== null ? { leverage } : {}),
              ...(contractSizeKnown ? { contractSize } : {}),
            })
          : exchangeOrder({
              ...typed,
              amount: size,
              amountIn: sizeCcy,
              extendedHours: extendedHours && extendedHoursEligible,
            }),
      )

      if (result.success) {
        const price =
          orderType === 'limit'
            ? Number(limitPrice)
            : (pricesRef.current.latestPrice ?? null)
        const typed = Number(size)
        return placed(
          {
            orderId: result.orderId,
            side,
            kind: orderType === 'limit' ? 'limit' : 'market',
            amount:
              isPerp || sizeCcy === 'base'
                ? typed
                : price !== null && price > 0
                  ? typed / price
                  : null,
            unit: isPerp
              ? t('terminal.trade.contracts').toLowerCase()
              : baseLabel,
            ...(isPerp ? { contractSize } : {}),
            ...(exitsGo === 'together' ? { exits } : {}),
            price,
            quote: quoteAsset,
            venue: exchangeLabel,
          },
          byKey,
        )
      } else {
        orderTrouble(
          t('terminal.trade.orderRejected'),
          result.error ?? 'Unknown error',
        )
      }
    } catch (err) {
      orderTrouble(t('terminal.trade.orderFailed'), String(err))
    } finally {
      setSubmitting(false)
    }
    return false
  }

  // What the order does, on the button. Leverage rides along because it is the
  // difference between losing the margin and losing a tenth of it, and only
  // where the order carries it.
  const buttonAsset = isPrediction
    ? outcomeLabel || t('terminal.trade.contracts')
    : isPerp && leverage !== null && leverage > 1 && !reduceOnly
      ? `${baseLabel} ${leverage}x`
      : baseLabel
  const buttonLabel =
    orderType === 'workflow'
      ? t('terminal.trade.runWorkflow')
      : isLiveOrder || !hasAccount
        ? t(
            side === 'buy'
              ? 'terminal.trade.buyAsset'
              : 'terminal.trade.sellAsset',
            { asset: buttonAsset },
          )
        : t(
            side === 'buy'
              ? 'terminal.trade.buyOnPaper'
              : 'terminal.trade.sellOnPaper',
            { asset: buttonAsset },
          )

  const sentLabel =
    orderType === 'workflow'
      ? t('common.done')
      : isLiveOrder
        ? t('terminal.trade.sentTo', { venue: exchangeLabel })
        : t('terminal.trade.placedOnPaper')

  const pickPreset = (amount: number) => {
    // The presets are amounts of money, whichever leg is showing.
    if (!isPrediction) setSizeCcy('quote')
    setSize(String(amount))
  }

  // ── The keys ──
  //
  // They press this ticket's button and nothing else, so what a key sends has
  // passed every check a hand has to pass (`lib/orders/order-keys.ts`).
  const rootRef = useRef<HTMLDivElement>(null)
  const orderButtonRef = useRef<OrderButtonHandle>(null)
  const cancelWaiting = useCancelWaiting()
  const accountId = usesWallet ? selectedWallet?.id : selectedCred?.id

  /** What an account has to be there for. Null when one is. */
  const noAccount = (): string | null =>
    needsConnect
      ? t('orderKeys.connectFirst', { venue: exchangeLabel })
      : hasAccount
        ? null
        : t('orderKeys.pickAccount')

  const whyNot = (): string | null => {
    const account = noAccount()
    if (account) return account
    if (mdStatus !== 'connected') return t('orderKeys.offline')
    if (!hasAmount) {
      amountRef.current?.focus({ preventScroll: true })
      return t('orderKeys.noAmount')
    }
    if (
      orderType === 'limit' &&
      (isPrediction ? predictionLimitPrice === null : !(Number(limitPrice) > 0))
    ) {
      return t('orderKeys.noPrice')
    }
    if (stoppedByLimit) {
      return t('common.positionSizeExceeded', {
        ratioPct: verdict.ratioPct.toFixed(1),
        maxPositionSize,
      })
    }
    return canSubmit ? null : t('orderKeys.notReady')
  }

  // The side first, the press after the render that has it: every check above
  // reads the side on screen.
  const [keyed, setKeyed] = useState<{ side: 'buy' | 'sell' } | null>(null)
  useEffect(() => {
    if (!keyed) return
    setKeyed(null)
    const reason = whyNot()
    if (reason) nothingSent(reason)
    else if (orderKeys.get()) orderButtonRef.current?.press()
  }, [keyed])

  const keysReachIt = useOrderTicket(
    {
      root: () => rootRef.current,
      ready: () => hasAccount,
      send: (wanted) => {
        // One at a time: a press while an order is on its way is dropped.
        if (submitting || orderButtonRef.current?.free() === false) return
        handleSideChange(wanted)
        setReceipt(null)
        setKeyed({ side: wanted })
      },
      cancelWaiting: () => {
        const reason = noAccount()
        if (reason) nothingSent(reason)
        else if (accountId) {
          void cancelWaiting({ market, pair: pairKey, accountId })
        }
      },
      pickAmount: (place) => {
        setReceipt(null)
        if (isPrediction) {
          if (place < predictionPresets.length) {
            pickPreset(predictionPresets[place])
          } else if (place === predictionPresets.length && maxCollateral) {
            setSize(maxCollateral)
          }
        } else if (isPerp) {
          // Contracts have no quick amounts.
        } else if (side === 'sell') {
          if (place < SELL_SHARES.length) handleSellShare(SELL_SHARES[place])
        } else if (place < presets.length) pickPreset(presets[place])
      },
    },
    { off: inPicture },
  )
  const keysOf = useKeybindingLabels()
  const amountKeys = AMOUNT_COMMANDS.map(keysOf)

  const orderTypes = [
    { value: 'market' as const, label: t('terminal.trade.orderTypeMarket') },
    { value: 'limit' as const, label: t('terminal.trade.orderTypeLimit') },
    ...(isPrediction
      ? []
      : [{ value: 'workflow' as const, label: t('terminal.trade.workflow') }]),
  ]

  const editPresets = (
    <button
      type="button"
      aria-label={t('terminal.trade.presetsTitle', {
        quote: isPrediction ? collateral.currency : quoteAsset,
      })}
      title={t('terminal.trade.presetsTitle', {
        quote: isPrediction ? collateral.currency : quoteAsset,
      })}
      className="flex h-7 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
      onClick={() => setPresetsConfigOpen(true)}
    >
      <Settings2 className="size-3.5" />
    </button>
  )

  const body = (
    <div ref={rootRef} className="flex shrink-0 flex-col">
      {hasAccount && (
        <PaneHeaderMetric>
          {isLiveOrder ? t('accounts.live') : t('accounts.paper')}
        </PaneHeaderMetric>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 pt-2 pb-1">
        {/* Wallet status. The "nothing connected here" case belongs to the
            connect gate below — what's left is a vault that can't be read, and
            an account that exists but hasn't been picked for this pane. */}
        {(usesWallet ? walletsSealed : credentialsSealed) ? (
          <TicketNote tone="caution">
            <button
              type="button"
              className="cursor-pointer text-left underline-offset-2 hover:underline"
              onClick={() => setUnlockOpen(true)}
            >
              {i18n.t('security.vault.sealed')}{' '}
              <span className="font-semibold">
                {i18n.t('security.vault.sealedBannerAction')}
              </span>
            </button>
          </TicketNote>
        ) : usesWallet ? (
          walletsLoaded &&
          !selectedWallet &&
          chainWallets.length > 0 && (
            <WalletSelector
              className={ACCOUNT_ROW}
              leads={false}
              market={market}
            />
          )
        ) : (
          loaded &&
          !selectedCred &&
          marketCreds.length > 0 && (
            <WalletSelector
              className={ACCOUNT_ROW}
              leads={false}
              market={market}
            />
          )
        )}

        <VaultUnlockDialog open={unlockOpen} onOpenChange={setUnlockOpen} />

        {showRegionHint && (
          <TicketNote
            tone="caution"
            icon={<MapPin className="size-3.5" />}
            onDismiss={() => setRegionHintDismissed(true)}
          >
            {t('terminal.trade.regionDefaulting')}{' '}
            <button
              type="button"
              className="cursor-pointer font-semibold underline underline-offset-2"
              onClick={() => useSettingsDialogStore.getState().open('region')}
            >
              {t('terminal.trade.setRegion')}
            </button>
          </TicketNote>
        )}

        {/* What this ticket is actually betting on. The pair key says
            KXBTCD-26AUG15-T53; the question is the only readable identity. */}
        {isPrediction && (
          <div className="pb-0.5">
            <p className="font-display text-[17px] leading-[1.12] font-semibold tracking-[-0.03em] text-balance">
              {question}
            </p>
            {/* When the collateral comes back. A 68¢ price a month out and
                the same price an hour out are different bets, and the pair
                key carries neither date. */}
            {resolvesAt !== undefined && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                {t('terminal.trade.resolvesOn', {
                  date: formatResolutionDate(resolvesAt),
                })}
              </p>
            )}
          </div>
        )}
        {isPrediction && (outcomeLabel || sibling) && (
          <div className="grid gap-1.5">
            <span className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
              <span className="shrink-0">
                {t('terminal.trade.thisOutcome')}
              </span>
              {!sibling && (
                <span className="truncate font-medium text-foreground">
                  {outcomeLabel}
                </span>
              )}
            </span>
            {sibling && (
              <div className="grid grid-cols-2 gap-1.5">
                <span className="flex h-9 min-w-0 items-center justify-between gap-2 rounded-chip bg-raised px-3 text-sm font-semibold">
                  <span className="truncate">
                    {outcomeLabel || t('terminal.trade.thisOutcome')}
                  </span>
                  {predictionPrice !== null && (
                    <span className="font-mono text-[13px] font-medium tabular-nums">
                      {formatPredictionPrice(predictionPrice)}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleSwitchOutcome}
                  className="flex h-9 min-w-0 cursor-pointer items-center justify-between gap-2 rounded-chip bg-well px-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
                >
                  <span className="truncate">{sibling.label}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Every other answer to the same question, one click each. The
            Yes/No toggle above is the fallback for a venue the browser cannot
            reach, where there is no field to list. */}
        {isPrediction && <OutcomeSwitch market={market} pairKey={pairKey} />}

        <SideKeys
          side={side}
          onChange={handleSideChange}
          buyLabel={t('terminal.trade.buy')}
          sellLabel={t('terminal.trade.sell')}
          paper={hasAccount && !isLiveOrder}
          orderKeys={{
            buy: keysOf('trade.buy'),
            sell: keysOf('trade.sell'),
            on: keysReachIt && hasAccount,
          }}
        />

        {/* Order type. A DEX venue gets the row only when it rests orders,
            which is also what a workflow's take-profit leg needs; a prediction
            venue gets no workflow at all. */}
        {(!isDex || dexSupportsLimit) && !limitOnly && (
          <div className="flex gap-0.5" role="group">
            {orderTypes.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={orderType === value}
                // Disabled rather than hidden outside regular hours: the
                // choice exists, the session is what removed it, and a control
                // that vanishes teaches nobody that.
                disabled={outsideRegularHours && value !== 'limit'}
                className={cn(PICK, orderType === value && PICK_ON)}
                onClick={() => setOrderType(value)}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Why the choice is gone. One line, under the control it explains. */}
        {outsideRegularHours && sessionPhase !== null && (
          <p className="text-xs leading-snug text-caution">
            {t(
              sessionPhase === 'closed'
                ? 'session.ticketClosedNote'
                : 'session.ticketExtendedNote',
            )}
          </p>
        )}

        {/* Which plan the ticket runs. */}
        {orderType === 'workflow' &&
          (wfWorkflows.length === 0 ? (
            <Link
              to="/workflows"
              className="flex h-11 items-center justify-center rounded-[12px] bg-well px-3 text-[13px] font-semibold hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
            >
              {t('terminal.trade.createFirstWorkflow')}
            </Link>
          ) : (
            <div className="grid gap-1.5">
              <Select
                value={selectedWorkflowId}
                onValueChange={(value) => setSelectedWorkflowId(value)}
                items={wfWorkflows.map((wf) => ({
                  value: wf.id,
                  label: wf.name,
                }))}
              >
                <SelectTrigger
                  className="h-11 w-full rounded-[12px]"
                  aria-label={t('terminal.trade.selectWorkflow')}
                >
                  <SelectValue
                    placeholder={t('terminal.trade.selectWorkflow')}
                  />
                </SelectTrigger>
                <SelectContent>
                  {wfWorkflows.map((wf) => (
                    <SelectItem key={wf.id} value={wf.id}>
                      {wf.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {workflowOpensNothing && (
                <TicketNote
                  tone="caution"
                  icon={<AlertTriangle className="size-3.5" />}
                >
                  {t('terminal.trade.workflowNoEntry')}
                </TicketNote>
              )}
              {workflowLimitsStop && workflowCompatIssues.length === 0 && (
                <TicketNote>
                  {t('terminal.trade.workflowStopRoom', {
                    venue: marketInfo?.displayName ?? market,
                  })}
                </TicketNote>
              )}
              {workflowCompatIssues.length > 0 && (
                <TicketNote
                  tone="caution"
                  icon={<AlertTriangle className="size-3.5" />}
                >
                  <span className="font-semibold">
                    {t('terminal.trade.notSupportedOn', {
                      venue: marketInfo?.displayName ?? market,
                    })}
                  </span>
                  <ul className="mt-1 grid gap-1">
                    {workflowCompatIssues.map((issue) => (
                      <li key={issue.stepId}>
                        {stepTypeLabelById(
                          t,
                          'workflows',
                          issue.stepType,
                          issue.stepLabel,
                        )}
                        {': '}
                        {stepCompatReason(
                          t,
                          'workflows',
                          issue.stepType,
                          issue.reason,
                        )}
                      </li>
                    ))}
                  </ul>
                </TicketNote>
              )}
              <Link
                to="/workflows"
                className="justify-self-start text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                {t('terminal.trade.editWorkflows')}
              </Link>
            </div>
          ))}

        {orderType === 'limit' && (
          <LimitPriceField
            cents={isPrediction}
            invalid={predictionPriceInvalid}
            onChange={setLimitPrice}
            pairKey={pairKey}
            pricesRef={pricesRef}
            side={side}
            unit={isPrediction ? '¢' : quoteAsset}
            value={limitPrice}
            drawn={drawn !== null && limitPrice === drawn.price}
            wellRef={entryRef}
          />
        )}
        {fillsAtOnce && (
          <p className="px-0.5 text-xs leading-snug text-muted-foreground">
            {t(
              side === 'buy'
                ? 'marketRead.positionSize.buysAtOnce'
                : 'marketRead.positionSize.sellsAtOnce',
            )}
          </p>
        )}
        {exitsGo !== null &&
          (['target', 'stop'] as const).map(
            (exit) =>
              exits[exit] !== '' && (
                <PriceWell
                  key={exit}
                  drawn={exits[exit] === drawn?.[exit]}
                  drop={{
                    label: t('terminal.trade.leaveOut'),
                    onPress: () => setExits((was) => ({ ...was, [exit]: '' })),
                  }}
                  invalid={wrong?.[exit]}
                  label={t(
                    exit === 'target'
                      ? 'terminal.trade.takeProfit'
                      : 'terminal.trade.stopLoss',
                  )}
                  onChange={(price) =>
                    setExits((was) => ({ ...was, [exit]: price }))
                  }
                  placeholder=""
                  tone={exit === 'target' ? 'up' : 'down'}
                  value={exits[exit]}
                  wellRef={exit === 'target' ? targetRef : stopRef}
                />
              ),
          )}

        {(['target', 'stop'] as const).map(
          (exit) =>
            wrong?.[exit] &&
            Number(exits[exit]) > 0 && (
              <p
                className="px-0.5 text-xs leading-snug text-muted-foreground"
                key={exit}
                role="alert"
              >
                {t(
                  (exit === 'target') === (side === 'buy')
                    ? 'terminal.trade.exitAbove'
                    : 'terminal.trade.exitBelow',
                  {
                    exit: t(
                      exit === 'target'
                        ? 'terminal.trade.takeProfit'
                        : 'terminal.trade.stopLoss',
                    ),
                  },
                )}
              </p>
            ),
        )}

        {/* The amount. A prediction ticket takes DOLLARS and says underneath
            what they buy: traders decide in money, both venues settle in
            contracts, and the count is the conversion stated rather than left
            to be done in the head. No base/quote switch on a contract ticket:
            there is no second leg to denominate in. */}
        <AmountWell
          inputRef={amountRef}
          label={
            isPerp ? t('terminal.trade.contracts') : t('terminal.trade.amount')
          }
          // With no account picked the map holds whichever one answered last,
          // and that number belongs to nobody in particular.
          available={
            hasAccount
              ? t('terminal.trade.available', { amount: availableDisplay })
              : undefined
          }
          value={size}
          onChange={setSize}
          unit={
            isPerp
              ? t('terminal.trade.contracts')
              : isPrediction
                ? collateral.currency
                : sizeAsset
          }
          onToggleUnit={
            isPrediction || isPerp
              ? undefined
              : () => setSizeCcy((c) => (c === 'base' ? 'quote' : 'base'))
          }
          toggleLabel={t('terminal.trade.switchUnit')}
          below={otherLeg}
        />

        {/* Stake presets, in collateral. Max is the whole balance, floored to
            cents so it can never ask for more than the account holds. */}
        {isPrediction ? (
          <QuickRow
            label={t('terminal.trade.presetsTitle', {
              quote: collateral.currency,
            })}
            values={predictionPresets}
            active={(p) => size === String(p)}
            onPick={pickPreset}
            render={(p) => p.toLocaleString()}
            keys={amountKeys}
            trailing={
              <>
                <QuickPick
                  on={maxCollateral !== '' && size === maxCollateral}
                  disabled={maxCollateral === ''}
                  onClick={() => setSize(maxCollateral)}
                  className="font-sans"
                >
                  {t('terminal.trade.maxAmount')}
                  <ShortcutHint
                    keys={amountKeys[predictionPresets.length] ?? ''}
                  />
                </QuickPick>
                {editPresets}
              </>
            }
          />
        ) : isPerp ? null : side === 'sell' ? (
          // Shares of what you hold. Not for predictions or perps: on both, a
          // sell opens the opposite exposure rather than letting go of a
          // balance, so there is nothing to take a share of.
          <QuickRow
            label={t('terminal.trade.sell')}
            values={SELL_SHARES}
            active={(percent) =>
              size !== '' &&
              sizeCcy === 'base' &&
              size === computeSellSize(availableBase, percent)
            }
            onPick={handleSellShare}
            render={(percent) => `${percent}%`}
            keys={amountKeys}
          />
        ) : (
          <QuickRow
            label={t('terminal.trade.presetsTitle', { quote: quoteAsset })}
            values={presets}
            active={(p) => sizeCcy === 'quote' && size === String(p)}
            onPick={pickPreset}
            render={(p) => p.toLocaleString()}
            keys={amountKeys}
            trailing={editPresets}
          />
        )}

        {/* Leverage. Presets rather than a free field: the venue accepts
            integers within its own ceiling, and the row always ends at that
            ceiling so the top of the range is visible rather than implied.
            Never persisted — see the state declaration. */}
        {isPerp && maxLeverage > 1 && (
          <div className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
              <span>{t('terminal.trade.leverage')}</span>
              {leverage === null && (
                <span className="text-right">
                  {leverageLabel(
                    t,
                    leverage,
                    exchangeLabel,
                    marketInfo?.leverageOnOrder,
                  )}
                </span>
              )}
            </div>
            <QuickRow
              label={t('terminal.trade.leverage')}
              values={leveragePresets(maxLeverage)}
              active={(lev) => leverage === lev}
              onPick={setLeverage}
              render={(lev) => `${lev}x`}
            />
          </div>
        )}

        {/* Execution (DEX market swaps only): preset slot, slippage, and on
            Solana the priority fee, tip and MEV lane the slot pays. A resting
            limit order fills at its own price and carries none of this. */}
        {isDex && orderType === 'market' && (
          <SwapExecutionControls
            cls={instrumentClass}
            solana={marketInfo?.walletChain === 'solana'}
          />
        )}

        {/* Pre-market / after-hours routing (equities limit orders only —
            the venue accepts nothing else in those sessions). Defaulted ON
            only while one of those sessions is actually running, and never
            remembered: the thin book is the whole point of making this a
            deliberate choice each time. */}
        {extendedHoursEligible && (
          <TicketSwitch
            id="trade-extended-hours"
            label={t('terminal.trade.extendedHours')}
            hint={t('terminal.trade.extendedHoursHint')}
            checked={extendedHours}
            onChange={(checked) => {
              // The user now owns this switch for as long as the ticket stays
              // on this pair, so the session default stops applying.
              setExtendedHoursTouched(true)
              setExtendedHours(checked)
            }}
          />
        )}

        {samplingPrice && <TicketPriceSampler onSample={handlePriceSample} />}

        {/* What this order commits and where it would die. The liquidation
            level is explicitly an estimate: the real one depends on the whole
            margin balance, the venue's maintenance tier and funding paid since
            entry, none of which exist before the position does. */}
        {isPerp && (
          <>
            {/* These rows stand from the moment somebody has chosen what they
                are about, with or without a price. The first price used to
                bring them, and it pushed the button out from under a finger
                on its way down. */}
            {leverage !== null && leverage > 1 && (
              <LiquidationBar
                label={t('terminal.trade.estLiquidation')}
                value={
                  perpLiquidation === null || perpReferencePrice === null
                    ? '--'
                    : t('terminal.trade.liquidationAway', {
                        price: formatPrice(perpLiquidation),
                        percent: liquidationDistance(
                          perpReferencePrice,
                          perpLiquidation,
                        ),
                      })
                }
                price={perpReferencePrice}
                liquidation={perpLiquidation}
              />
            )}
            <dl className="grid gap-1.5 py-0.5">
              {perpContracts > 0 && (
                <>
                  <TicketRow label={t('terminal.trade.notional')}>
                    {perpNotionalValue === null
                      ? '--'
                      : `${formatTicketAmount(perpNotionalValue, 2)} ${quoteAsset}`}
                  </TicketRow>
                  <TicketRow label={t('terminal.trade.margin')}>
                    {/* The account's own leverage is not the ticket's to
                        guess, and neither is the margin it leaves. */}
                    {leverage === null || perpNotionalValue === null
                      ? '--'
                      : `${formatTicketAmount(perpNotionalValue / leverage, 2)} ${quoteAsset}`}
                  </TicketRow>
                </>
              )}
              {/* What holding it costs. Renders nothing where the venue
                  publishes no rate for this contract. */}
              <FundingEntryRow market={market} pairKey={pairKey} />
            </dl>
            {/* Reduce-only. The intent flag that makes a closing order safe:
                the venue shrinks the position and refuses to flip it, so a
                size larger than what is open cannot open the opposite side by
                accident. */}
            <TicketSwitch
              id="trade-reduce-only"
              label={t('terminal.trade.reduceOnly')}
              hint={t('terminal.trade.reduceOnlyHint')}
              checked={reduceOnly}
              onChange={setReduceOnly}
            />
          </>
        )}

        {exitsGo === 'after' &&
          exits.stop !== '' &&
          marketInfo?.triggerNeedsLimitPrice === true && (
            <TicketNote>
              {t('terminal.trade.stopRoom', { venue: exchangeLabel })}
            </TicketNote>
          )}
        {results && (results.target !== null || results.stop !== null) && (
          <dl className="grid gap-1.5 py-0.5">
            {results.target !== null && (
              <TicketRow label={t('terminal.trade.atTarget')} tone="up">
                {signedAmount(results.target)} {quoteAsset}
              </TicketRow>
            )}
            {results.stop !== null && (
              <TicketRow label={t('terminal.trade.atStop')} tone="down">
                {signedAmount(results.stop)} {quoteAsset}
              </TicketRow>
            )}
          </dl>
        )}

        {/* What this order returns and what it can lose. A bought contract
            risks the premium; a sold one risks the rest of the dollar it may
            have to pay out. Both return the whole dollar when they are right. */}
        {isPrediction && (
          <PredictionOrderSummary
            collateral={collateral.currency}
            contracts={contracts}
            outcomeLabel={outcomeLabel}
            price={predictionPrice}
            side={side}
          />
        )}

        {receipt ? (
          <OrderReceipt receipt={receipt} onNew={handleNewOrder} />
        ) : closed && !submitting ? (
          <Slip
            title={t('venueClosed.title', { venue: closed.venue })}
            body={`${sayClosed(t, closed)} ${t('venueClosed.stays')}`}
          >
            <SlipButton
              onClick={() => useSettingsDialogStore.getState().open('region')}
            >
              {t('geoRestriction.changeRegion')}
            </SlipButton>
          </Slip>
        ) : stoppedByLimit && !submitting ? (
          <StoppedSlip
            title={t('terminal.trade.stoppedTitle')}
            body={t('common.positionSizeExceeded', {
              ratioPct: verdict.ratioPct.toFixed(1),
              maxPositionSize,
            })}
            lowerLabel={
              mostAllowed !== null ? lowerLabel(mostAllowed) : undefined
            }
            onLower={
              mostAllowed !== null
                ? () => setSize(String(mostAllowed))
                : undefined
            }
            settingsLabel={t('terminal.trade.riskSettings')}
            onSettings={() => useSettingsDialogStore.getState().open('risk')}
          />
        ) : exitsWait ? (
          <Slip
            title={t('terminal.trade.exitsNotHereTitle')}
            body={t('terminal.trade.exitsNotHere', { venue: exchangeLabel })}
          >
            {exitsGo === 'market-only' && !outsideRegularHours && (
              <SlipButton onClick={() => setOrderType('market')}>
                {t(
                  side === 'buy'
                    ? 'terminal.trade.buyAtMarket'
                    : 'terminal.trade.sellAtMarket',
                )}
              </SlipButton>
            )}
            <SlipButton quiet onClick={withoutExits}>
              {t('terminal.trade.leaveExitsOut')}
            </SlipButton>
          </Slip>
        ) : (
          <>
            {sellingBalance ? (
              <UseBar
                label={t('terminal.trade.leftAfter')}
                value={`${formatTicketAmount(Math.max(0, heldBase - sellingBase))} ${baseLabel}`}
                share={1 - sellingBase / heldBase}
              />
            ) : (
              limitApplies && (
                <UseBar
                  label={t('terminal.trade.riskUsed')}
                  value={t('terminal.trade.riskOfCap', {
                    used: verdict.ratioPct.toFixed(1),
                    cap: maxPositionSize,
                  })}
                  share={verdict.ratioPct / maxPositionSize}
                />
              )
            )}
            {/* Press & hold to commit (single click if the user set that in
                settings). A fuller hold for live funds. */}
            <OrderButton
              key={pairOnScreen}
              ref={orderButtonRef}
              label={buttonLabel}
              tone={hasAccount && !isLiveOrder ? 'paper' : side}
              disabled={!canSubmit}
              holdMs={tradeHoldMs(isLiveOrder)}
              hint={submitHint}
              sentLabel={sentLabel}
              onConfirm={handleSubmit}
              onDone={handleDone}
            />
          </>
        )}
      </div>

      {/* Presets config dialog */}
      <PresetsConfigDialog
        presets={isPrediction ? predictionPresets : presets}
        onChange={isPrediction ? setPredictionPresets : setPresets}
        open={presetsConfigOpen}
        onOpenChange={setPresetsConfigOpen}
        quoteAsset={isPrediction ? collateral.currency : quoteAsset}
      />
    </div>
  )

  // `needsConnect` already implies a resolved marketInfo — the second half of
  // the guard is what tells the type checker so.
  if (!needsConnect || !marketInfo) return body

  const gateChain = marketInfo.walletChain

  return (
    // The trade panel is as tall as its content, and the notice measures the
    // panel, so somebody has to name a height. The outer one is what it asks
    // for, the inner one what a low column gave it: the button stays in sight.
    <div ref={rootRef} className="h-[340px]">
      <div className="sticky top-0 h-[min(100%,var(--pane-room,100%))]">
        <TradeConnectGate
          market={market}
          pairKey={pairKey}
          venueLabel={
            !gateChain
              ? exchangeLabel
              : isPrediction
                ? ''
                : CHAIN_NAME[gateChain]
          }
          chain={gateChain}
          readOnly={!marketInfo.capabilities.includes('trade')}
        />
      </div>
    </div>
  )
})

// ── Ticket price sampler ──────────────────────────────────────────────
//
// Renders null, subscribes to the two per-tick contexts, and wakes its parent
// at most once a second. Same shape as the phone ticket's `LivePriceProbe`
// (which cannot be imported: `src/mobile/` is a one-way dependency), and same
// reason for existing — the tick reaches this function, not the 900-line form
// whose fields the user is typing into.
//
// Mounted only while a market order is on screen for a venue whose figures
// move on their own: a perp's notional and liquidation estimate, a prediction
// ticket's contract count and payout. A limit ticket prices off its own typed
// field, and a spot ticket has no derived figure at all.
//
// Both touches ride along with the last price because a probability ticket
// sizes against the far touch — the spread on a 61/68 book is 10% of the
// position, which is not a rounding difference.
const PRICE_SAMPLE_MS = 1000

type TicketPriceSample = {
  last: number | null
  bid: number | null
  ask: number | null
}

const TicketPriceSampler = memo(function TicketPriceSampler({
  onSample,
}: {
  onSample: (sample: TicketPriceSample) => void
}) {
  const ticker = useOptionalTickerData()
  const candleData = useOptionalCandleData()
  const latest: TicketPriceSample = {
    last:
      // The one that matters most: a price read off half a book would prefill
      // an order ticket. Null falls through to the last close.
      liveQuotePrice(ticker) ?? candleData?.latestCandle?.close ?? null,
    bid: ticker?.bestBid ?? null,
    ask: ticker?.bestAsk ?? null,
  }

  const latestRef = useRef(latest)
  latestRef.current = latest
  const lastEmit = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const now = Date.now()
    const due = lastEmit.current + PRICE_SAMPLE_MS
    if (now >= due) {
      lastEmit.current = now
      onSample(latestRef.current)
      return
    }
    if (timer.current) return
    timer.current = setTimeout(() => {
      timer.current = null
      lastEmit.current = Date.now()
      onSample(latestRef.current)
    }, due - now)
  })

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  return null
})

// ── Limit price field ─────────────────────────────────────────────────
//
// Subscribes to the per-tick stream contexts itself so the live placeholder
// (best ask/bid) stays fresh without re-rendering the whole panel. Only
// mounted while the limit order type is selected.
function LimitPriceField({
  side,
  value,
  onChange,
  pricesRef,
  pairKey,
  unit,
  cents = false,
  invalid = false,
  drawn = false,
  wellRef,
}: {
  side: 'buy' | 'sell'
  value: string
  onChange: (value: string) => void
  pricesRef: RefObject<LivePrices>
  pairKey: string
  unit: string
  /** Probability venue: the field reads and writes CENTS, not dollars. */
  cents?: boolean
  /** The typed value is not a price this venue can take. */
  invalid?: boolean
  /** The entry of a trade that was drawn on the chart. */
  drawn?: boolean
  wellRef?: Ref<HTMLLabelElement>
}) {
  const { t } = useTranslation()
  const tickerData = useOptionalTickerData()
  const candleData = useOptionalCandleData()
  const bestBid = tickerData?.bestBid ?? pricesRef.current.bestBid
  const bestAsk = tickerData?.bestAsk ?? pricesRef.current.bestAsk
  const latestPrice =
    candleData?.latestCandle?.close ?? pricesRef.current.latestPrice
  const reference =
    side === 'buy' ? (bestAsk ?? latestPrice) : (bestBid ?? latestPrice)

  // Seeding happens HERE, and only for a probability venue, because this is
  // the one component in the ticket that already subscribes to the live book —
  // the panel above deliberately holds prices in a ref so a moving market
  // cannot re-render the fields being typed into.
  //
  // Keyed on "did the user touch this field for THIS pair", not on "have we
  // seeded once". The panel clears the field when the pair changes, and child
  // effects run before parent ones, so a once-only guard would spend its one
  // shot before the clear landed and leave the field empty forever. This
  // converges instead: it re-seeds an empty field until the user types in it,
  // and then leaves a field they deliberately emptied alone.
  const touchedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!cents || reference == null) return
    if (value !== '' || touchedFor.current === pairKey) return
    // Clamped: priceToCents(0.9996) is exactly 100, which is not a tradeable
    // probability, and outcomes really do quote above 99.95 cents near resolve.
    onChange(String(clampPriceCents(priceToCents(reference))))
  }, [cents, pairKey, reference, value, onChange])

  return (
    <div className="grid gap-1.5">
      <PriceWell
        label={
          cents
            ? t('terminal.trade.priceCents')
            : t('terminal.trade.limitPrice')
        }
        placeholder={
          reference == null
            ? ''
            : cents
              ? String(clampPriceCents(priceToCents(reference)))
              : reference.toString()
        }
        unit={unit}
        invalid={invalid}
        drawn={drawn}
        wellRef={wellRef}
        value={value}
        onChange={(next) => {
          touchedFor.current = pairKey
          onChange(next)
        }}
      />
      {invalid && (
        <p className="text-xs leading-snug text-destructive">
          {t('terminal.trade.priceCentsRange')}
        </p>
      )}
    </div>
  )
}

/** The order type's own notes: something to read, or to act on, before the rest. */
function TicketNote({
  tone,
  icon,
  onDismiss,
  children,
}: {
  tone?: 'caution'
  icon?: ReactNode
  onDismiss?: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div
      className={cn(
        'flex items-start gap-2 rounded-chip bg-well px-3 py-2 text-xs leading-snug',
        tone === 'caution' ? 'text-caution' : 'text-muted-foreground',
      )}
    >
      {icon && <span className="mt-px shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
      {onDismiss && (
        <button
          type="button"
          aria-label={t('common.dismiss')}
          className="shrink-0 cursor-pointer rounded-[4px] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
          onClick={onDismiss}
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}

function TicketSwitch({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string
  label: string
  hint: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-start gap-2.5 py-0.5">
      {/* The id lands on the hidden form input, not the role="switch" element,
          so the label is wired for a click but leaves the control itself
          unnamed to a screen reader. */}
      <Switch
        id={id}
        aria-label={label}
        checked={checked}
        onCheckedChange={onChange}
        className="mt-px shrink-0"
      />
      <div className="min-w-0">
        <label htmlFor={id} className="cursor-pointer text-[13px] font-medium">
          {label}
        </label>
        <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
          {hint}
        </p>
      </div>
    </div>
  )
}

/**
 * How far the price can move against you before the position is closed for you.
 *
 * The line runs from the liquidation price to as far again on the good side,
 * the mark is where the price is now, and the red end is the last of the way
 * there.
 */
function LiquidationBar({
  label,
  value,
  price,
  liquidation,
}: {
  label: string
  value: string
  /** Nothing before the first price. */
  price: number | null
  liquidation: number | null
}) {
  // A tenth of the price either way fills the bar; a 100x position sits right
  // against the red, a 2x one at the far end.
  const room =
    price === null || liquidation === null
      ? null
      : Math.min(1, Math.abs(price - liquidation) / price / 0.125)
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
        <span className="shrink-0">{label}</span>
        <span className="truncate font-mono font-medium text-foreground tabular-nums">
          {value}
        </span>
      </div>
      <div className="relative mb-1.5 h-1.5 rounded-full bg-raised" aria-hidden>
        <span className="absolute inset-y-0 left-0 w-[18%] rounded-full bg-down" />
        {room !== null && (
          <span
            className="absolute -top-1 h-3.5 w-[3px] rounded-full bg-foreground transition-[left] duration-300 motion-reduce:transition-none"
            style={{ left: `calc(${18 + room * 80}% - 1.5px)` }}
          />
        )}
      </div>
    </div>
  )
}

function liquidationDistance(price: number, liquidation: number): string {
  return ((Math.abs(price - liquidation) / price) * 100).toFixed(1)
}
