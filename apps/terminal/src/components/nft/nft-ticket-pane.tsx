// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Four things a person does on an NFT market, said in the terminal's own order
 * vocabulary.
 *
 * The whole point of treating a collection as a book is that its trades are
 * ordinary orders, so this ticket refuses to invent a fifth grammar for them.
 * A side first, like every other ticket, and then whether you take the price
 * that is there or name your own. The line underneath says what that does to
 * your money, because nobody should have to guess:
 *
 *   Buy, cheapest now    market buy, size N. Takes the N cheapest listings.
 *   Buy, make an offer   limit buy at P, size N. A collection offer, any N.
 *   Sell, best offer     market sell of one token you own, into the top bid.
 *   Sell, set a price    limit sell at P of one token you own.
 *
 * Pointed at ONE token (its own page), it is that token's ticket: buy exactly
 * this one, or sell it when it is yours. There is no offer there. The venue
 * order this terminal can sign is a collection offer, which any holder can hit
 * with any item, and somebody who opened #7897 did not ask for "one of them".
 *
 * Sizes are item counts, whole, because an NFT is indivisible and a fractional
 * size is a bug rather than a rounding artefact.
 *
 * A sweep is priced from the ladder, not from the floor. Buying five items when
 * the floor is one listing deep costs the sum of five asks, and quoting 5x the
 * floor would understate the trade by whatever the book is shaped like. The
 * summary shows the realised average alongside the total for the same reason.
 *
 * THE TICKET SENDS THE CEILING IT SHOWED. A market order carries a bound, not
 * just a size: the priciest ask in the swept set on a buy, the best bid on a
 * sell, each nudged by `MARKET_BOUND_TOLERANCE` so a book that ticked while the
 * confirm button was held still fills. The book pane caches for twenty seconds,
 * which is long enough for the three listings quoted at 3.07 to be taken and
 * replaced by three at 15, and a market order with no bound would buy those
 * instead. The bound is per item, so a steep ladder stays inside it and a
 * re-priced book does not. Without one the connector refuses the order outright,
 * which is the right answer: the number the user agreed to is the only number
 * anybody may spend.
 *
 * Everything goes out through the shared guarded `placeOrder`: the risk limits,
 * the vault gate and the lock screen all live inside it, and a pane that
 * reached a connector directly would be outside every one of them.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUpRight, ShoppingBasket } from 'lucide-react'

import { cn } from '@pairlens/ui'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@pairlens/ui/components/ui/select'

import type { NftChain, NftItem, NftListing } from '@pairlens/shared/nft-types'
import type { TicketSide } from '@/components/terminal/ticket/ticket-parts'
import { toast } from '@/lib/messages'
import { clearOrderTrouble, orderTrouble } from '@/lib/messages/order-messages'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { PaneEmpty } from '@/components/panes/pane-primitives'
import {
  NoticeTiles,
  PaneNotice,
  PaneNoticeButton,
} from '@/components/panes/pane-notice'
import { PaneCredentialsRequired } from '@/components/layout/pane-credentials-required'
import { TradeConnectGate } from '@/components/terminal/trade-connect-gate'
import { OrderButton } from '@/components/terminal/order-button/order-button'
import {
  AmountWell,
  QuickPick,
  SideKeys,
  TicketRow,
} from '@/components/terminal/ticket/ticket-parts'
import {
  NFT_NO_VALUE,
  NftPaneFallback,
  nftChainIcon,
  nftChainLabelKey,
  nftPanePhase,
} from '@/components/nft/nft-pane-primitives'
import {
  nftWalletChain,
  useNftBoardWallet,
  useNftPaneTarget,
} from '@/components/nft/nft-board-target'
import {
  useNftBook,
  useNftCollection,
  useNftHoldings,
  useNftReadOnly,
} from '@/hooks/use-nft-market'
import { useTradeConfirmMode } from '@/hooks/use-trade-confirm'
import { useInPicture } from '@/lib/layout/board-picture'
import { useMarketData } from '@/lib/market-data-provider'
import {
  formatNftPrice,
  formatNftUsdFull,
  formatTokenId,
  openSeaCollectionUrl,
} from '@/lib/nft/format'
import { pricedInOtherMoney } from '@/lib/nft/ticket-money'
import { openExternalUrl } from '@/lib/platform'
import { track } from '@/lib/analytics-events'
import { collectionOrder } from '@/lib/orders/terminal-order'
import { tradeHoldMs } from '@/lib/settings/trade-confirm'

/** The four intents, and the order each one really is. */
type NftIntent = 'sweep' | 'offer' | 'list' | 'accept'

/** What each side can do, the price that is there first. */
const SIDE_INTENTS: Record<TicketSide, ReadonlyArray<NftIntent>> = {
  buy: ['sweep', 'offer'],
  sell: ['accept', 'list'],
}

const INTENT_ORDER: Record<
  NftIntent,
  { side: 'buy' | 'sell'; type: 'market' | 'limit' }
> = {
  sweep: { side: 'buy', type: 'market' },
  offer: { side: 'buy', type: 'limit' },
  list: { side: 'sell', type: 'limit' },
  accept: { side: 'sell', type: 'market' },
}

/**
 * How far a market order's bound sits from the price the ticket quoted, as a
 * fraction.
 *
 * It exists because the quote is a float in ETH and the connector re-derives
 * every price in wei from the maker's own order, and because a live book moves
 * a little between the render and the confirm. One percent absorbs both and
 * still refuses the case this bound is for: a book that re-priced by multiples
 * while the ticket sat on screen.
 */
const MARKET_BOUND_TOLERANCE = 0.01

const INTENT_LABEL_KEYS: Record<NftIntent, string> = {
  sweep: 'nftTicket.intents.sweep',
  offer: 'nftTicket.intents.offer',
  list: 'nftTicket.intents.list',
  accept: 'nftTicket.intents.accept',
}

const INTENT_MAPPING_KEYS: Record<NftIntent, string> = {
  sweep: 'nftTicket.mapping.sweep',
  offer: 'nftTicket.mapping.offer',
  list: 'nftTicket.mapping.list',
  accept: 'nftTicket.mapping.accept',
}

/** Literal keys, never a template: only a literal is auditable for coverage. */
const INTENT_PLACED_KEYS: Record<NftIntent, string> = {
  sweep: 'nftTicket.placed.sweep',
  offer: 'nftTicket.placed.offer',
  list: 'nftTicket.placed.list',
  accept: 'nftTicket.placed.accept',
}

const INTENT_GO_KEYS: Record<NftIntent, string> = {
  sweep: 'nftTicket.go.sweep',
  offer: 'nftTicket.go.offer',
  list: 'nftTicket.go.list',
  accept: 'nftTicket.go.accept',
}

export function NftTicketPane() {
  const { t } = useTranslation()
  const target = useNftPaneTarget()

  if (!target) {
    return (
      <PaneEmpty
        body={t('nftTicket.noPairBody')}
        icon={ShoppingBasket}
        title={t('nftTicket.noPairTitle')}
      />
    )
  }

  return <NftTicket chain={target.chain} contract={target.contract} />
}

export function NftTicket({
  chain,
  contract,
  token,
}: {
  chain: NftChain
  contract: string
  /** The one token this ticket is about. Absent on a collection's board. */
  token?: NftItem
}) {
  const { t } = useTranslation()
  const { placeOrder } = useMarketData()
  const { wallet, sealed, loaded } = useNftBoardWallet(chain)
  const readOnly = useNftReadOnly(chain)
  // Nothing can be pressed there, so the form is shown without a wallet too.
  const inPicture = useInPicture()

  const [confirmMode] = useTradeConfirmMode()
  const owned = Boolean(
    token?.owner &&
    wallet &&
    token.owner.toLowerCase() === wallet.address.toLowerCase(),
  )

  const [picked, setIntent] = useState<NftIntent>('sweep')
  // One token is bought or, when it is this wallet's own, sold. Derived rather
  // than corrected in an effect: a frame of the wrong side is a frame in which
  // the button would have said it.
  const intent: NftIntent = token
    ? owned
      ? picked === 'list'
        ? 'list'
        : 'accept'
      : 'sweep'
    : picked
  const [quantity, setQuantity] = useState('1')
  const [price, setPrice] = useState('')
  const [chosenToken, setChosenToken] = useState('')
  const tokenId = token?.tokenId ?? chosenToken
  const [submitting, setSubmitting] = useState(false)

  const { book, ...bookStatus } = useNftBook(chain, contract)
  const { collection } = useNftCollection(chain, contract)
  // Owned tokens are what a sell intent names. Asked for only when one is
  // selected, so a buy-side ticket costs nothing out of the shared budget.
  const { holdings } = useNftHoldings(
    chain,
    wallet?.address,
    contract,
    Boolean(wallet) && !token && (intent === 'list' || intent === 'accept'),
  )

  // One token has one ask: its own. The ladder under it is other tokens.
  const asks = useMemo(
    () =>
      token
        ? token.listPrice
          ? [{ price: token.listPrice }]
          : []
        : [...(book?.asks ?? [])].sort((a, b) => a.price - b.price),
    [book, token],
  )
  // Collection-wide bids only. A trait or single-token offer can sit at the top
  // of the book and the connector will still refuse to sell into it (its
  // criteria cannot be confirmed client-side), so quoting one would price the
  // accept against a bid this ticket can never take, and the floor derived from
  // it would block the bid it actually can.
  const bestBid = useMemo(() => {
    const bids = (book?.bids ?? [])
      .filter((bid) => !bid.trait && !bid.tokenId)
      .sort((a, b) => b.price - a.price)
    return bids[0] ?? null
  }, [book])

  const pricedIn = book?.priceCurrency ?? collection?.priceCurrency
  const otherMoney = pricedInOtherMoney(pricedIn)

  if (readOnly || otherMoney) {
    const openSeaUrl = collection?.slug
      ? openSeaCollectionUrl(collection.slug)
      : null
    return (
      <div className={token ? 'h-[300px] shrink-0' : 'h-full min-h-0'}>
        <PaneNotice
          art={
            <NoticeTiles
              a={{ src: nftChainIcon(chain) }}
              b={{ src: '/posters/opensea-nft-connector.png' }}
            />
          }
          body={
            readOnly
              ? t('nftTicket.readOnlyBody')
              : t('nftTicket.otherMoneyBody')
          }
          title={
            readOnly
              ? t('nftTicket.readOnlyTitle', {
                  chain: t(nftChainLabelKey(chain)),
                })
              : t('nftTicket.otherMoneyTitle', { currency: pricedIn })
          }
        >
          {openSeaUrl ? (
            <PaneNoticeButton onClick={() => void openExternalUrl(openSeaUrl)}>
              {t('nft.openOnOpenSea')}
              <ArrowUpRight strokeWidth={2} />
            </PaneNoticeButton>
          ) : null}
        </PaneNotice>
      </div>
    )
  }

  // The manifest gates this pane on a wallet, but a sealed vault and a fresh
  // profile both reach it anyway, and they need different sentences.
  if (!inPicture && (sealed || (loaded && !wallet))) {
    const venueLabel = t(nftChainLabelKey(chain))
    return (
      <div className={token ? 'h-[300px] shrink-0' : 'h-full min-h-0'}>
        {sealed ? (
          <PaneCredentialsRequired
            kind="wallet"
            market={chain}
            state="sealed"
            venueLabel={venueLabel}
          />
        ) : (
          <TradeConnectGate
            chain={nftWalletChain(chain)}
            market={chain}
            venueLabel={venueLabel}
          />
        )}
      </div>
    )
  }

  const phase = nftPanePhase(bookStatus, Boolean(book))
  if (phase === 'unsupported' || phase === 'needsKey' || phase === 'failed') {
    return (
      <NftPaneFallback
        emptyBody={t('nftTicket.emptyBody')}
        emptyTitle={t('nftTicket.emptyTitle')}
        icon={ShoppingBasket}
        phase={phase}
        status={bookStatus}
      />
    )
  }

  const currency = book?.priceCurrency ?? collection?.priceCurrency ?? undefined

  // The one honest FX rate on this board: whatever the provider itself used to
  // price the floor. Deriving it here rather than fetching a second source is
  // what keeps the ticket and the header agreeing about the same trade.
  const usdPerUnit =
    collection?.floorPrice && collection.floorPriceUsd
      ? collection.floorPriceUsd / collection.floorPrice
      : null

  const { side, type } = INTENT_ORDER[intent]
  const wantsQuantity = !token && (intent === 'sweep' || intent === 'offer')
  const wantsPrice = type === 'limit'
  const wantsToken = intent === 'list' || intent === 'accept'
  const namesToken = wantsToken || Boolean(token)

  const count = wantsQuantity ? normalizeCount(quantity) : 1
  const limitPrice = wantsPrice ? normalizePrice(price) : null
  const quote = quoteOrder({
    intent,
    asks,
    bestBidPrice: bestBid?.price ?? null,
    count,
    limitPrice,
  })

  // A limit order is priced by its field; a market order is bounded by the
  // ladder it was quoted from. Either way the connector receives one number,
  // and a market order that cannot produce one is not submittable at all.
  const orderPrice = wantsPrice ? limitPrice : quote.bound

  const canSubmit =
    !submitting &&
    Boolean(wallet) &&
    count > 0 &&
    orderPrice !== null &&
    orderPrice > 0 &&
    (!namesToken || tokenId.length > 0) &&
    (intent !== 'sweep' || asks.length > 0) &&
    (intent !== 'accept' || bestBid !== null)

  const submit = async (): Promise<boolean> => {
    clearOrderTrouble()
    if (!canSubmit || !wallet || orderPrice === null) return false
    setSubmitting(true)
    try {
      const result = await placeOrder(
        collectionOrder({
          market: chain,
          pair: contract,
          side,
          type,
          // Item counts, whole. The venue counts tokens, never fractions.
          items: count,
          price: orderPrice,
          // Which token a sell names, and a buy of one token's own listing.
          // A collection-wide buy carries none.
          ...(namesToken && tokenId ? { tokenId } : {}),
          walletId: wallet.id,
        }),
      )

      if (result.success) {
        // What the venue actually filled, never what this ticket asked for. A
        // sweep of ten against a book three deep buys three, and saying ten
        // would be the ticket inventing a trade out of its own input.
        const done = result.filled ?? count
        const body = t('nftTicket.placedBody', {
          count: done,
          collection: collection?.name ?? contract,
        })
        track('nft_order_submitted', {
          intent: token && !owned ? 'buy' : intent,
          size: done,
        })
        toast.success(
          t(
            token && !owned
              ? 'nftTicket.placed.token'
              : INTENT_PLACED_KEYS[intent],
          ),
          {
            // A short fill carries its reason from the connector, in the same
            // untranslated voice every other venue refusal reaches this pane in.
            description: result.error ? `${body} ${result.error}` : body,
          },
        )
        if (wantsQuantity) setQuantity('1')
        if (wantsPrice) setPrice('')
        return true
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

  const usd = (value: number | null) =>
    usdPerUnit === null || value === null
      ? NFT_NO_VALUE
      : formatNftUsdFull(value * usdPerUnit)
  const royalty = collection?.royaltyRate
  const hold = confirmMode === 'hold'
  const nothingToBuy = intent === 'sweep' && asks.length === 0

  return (
    <div
      className={cn(
        'flex flex-col gap-2.5',
        token ? 'shrink-0' : 'h-full min-h-0 overflow-y-auto pb-0.5',
      )}
    >
      {!token && (
        <SideKeys
          buyLabel={t('terminal.trade.buy')}
          className="shrink-0"
          onChange={(next) => setIntent(SIDE_INTENTS[next][0])}
          sellLabel={t('terminal.trade.sell')}
          side={side}
        />
      )}

      {(!token || owned) && (
        <div className="flex shrink-0 flex-wrap gap-0.5">
          {SIDE_INTENTS[side].map((option) => (
            <button
              aria-pressed={option === intent}
              className={cn(PICK, option === intent && PICK_ON)}
              key={option}
              onClick={() => setIntent(option)}
              type="button"
            >
              {t(INTENT_LABEL_KEYS[option])}
            </button>
          ))}
        </div>
      )}

      {wantsToken && !token && (
        <Select
          onValueChange={(value) => setChosenToken(value ?? '')}
          value={chosenToken}
        >
          <SelectTrigger
            aria-label={t('nftTicket.token')}
            className="h-11! w-full shrink-0 rounded-xl border-transparent bg-well px-3 text-[13px]"
          >
            <SelectValue placeholder={t('nftTicket.tokenPlaceholder')} />
          </SelectTrigger>
          <SelectContent>
            {holdings.map((holding) => (
              <SelectItem key={holding.tokenId} value={holding.tokenId}>
                {formatTokenId(holding.tokenId)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {wantsPrice ? (
        <AmountWell
          below={usd(quote.notional)}
          label={
            intent === 'offer'
              ? t('nftTicket.offerEach')
              : t('nftTicket.yourPrice')
          }
          onChange={setPrice}
          unit={currency ?? ''}
          value={price}
        />
      ) : (
        <div className="shrink-0 rounded-[12px] bg-well px-3 pt-[9px] pb-2.5">
          <p className="text-xs text-muted-foreground">
            {t(intent === 'accept' ? 'nftTicket.youGet' : 'nftTicket.youPay')}
          </p>
          <p className="mt-0.5 flex h-[42px] items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-display text-[34px] font-semibold tracking-[-0.045em] tabular-nums">
              {formatNftPrice(quote.notional)}
            </span>
            <span className="text-[13px] font-semibold text-muted-foreground">
              {currency}
            </span>
          </p>
          <p className="h-4 truncate font-mono text-xs leading-4 text-muted-foreground tabular-nums">
            {usd(quote.notional)}
          </p>
        </div>
      )}

      {wantsQuantity && <CountRow count={quantity} onChange={setQuantity} />}

      <p className="shrink-0 text-xs leading-[1.4] text-muted-foreground">
        {token && !owned
          ? nothingToBuy
            ? t('nftTicket.notForSale')
            : t('nftTicket.mapping.token')
          : t(INTENT_MAPPING_KEYS[intent])}
      </p>

      <dl className="flex shrink-0 flex-col gap-1.5">
        {intent === 'offer' && count > 1 && (
          <TicketRow label={t('nftTicket.notional')}>
            {formatNftPrice(quote.notional, currency)}
          </TicketRow>
        )}
        {quote.average !== null && count > 1 && intent === 'sweep' && (
          <TicketRow label={t('nftTicket.averagePrice')}>
            {formatNftPrice(quote.average, currency)}
          </TicketRow>
        )}
        {quote.bound !== null && (
          // The number that is actually signed for. A book that moves past it
          // is refused by the connector, so it is what the reader agrees to.
          <TicketRow
            label={t(
              intent === 'accept'
                ? 'nftTicket.neverLess'
                : count > 1
                  ? 'nftTicket.neverMoreEach'
                  : 'nftTicket.neverMore',
            )}
          >
            {formatNftPrice(quote.bound, currency)}
          </TicketRow>
        )}
        <TicketRow label={t('nftTicket.royalty')}>
          {royalty == null
            ? NFT_NO_VALUE
            : t('nftTicket.royaltyValue', {
                // A rate, not basis points: 0.025 IS 2.5%, so the percent is
                // one multiplication and the amount is none at all.
                percent: (royalty * 100).toFixed(2),
                amount:
                  quote.notional === null
                    ? NFT_NO_VALUE
                    : formatNftPrice(quote.notional * royalty, currency),
              })}
        </TicketRow>
        {type === 'market' && (
          <TicketRow label={t('nftTicket.networkFee')}>
            <span className="font-sans font-medium">
              {t('nftTicket.onTop')}
            </span>
          </TicketRow>
        )}
      </dl>

      {quote.shortfall > 0 && !token && (
        <p className="shrink-0 text-xs text-caution">
          {t('nftTicket.thinBook', { count: quote.shortfall })}
        </p>
      )}

      <OrderButton
        className={cn('shrink-0', !token && 'mt-auto')}
        disabled={!canSubmit}
        hint={t('terminal.trade.gestureAndMoney', {
          gesture: t(
            hold ? 'terminal.trade.holdToPlace' : 'terminal.trade.clickToPlace',
          ),
          money: t('terminal.trade.realMoneyOn', { venue: 'OpenSea' }),
        })}
        holdMs={tradeHoldMs(true)}
        key={`${contract}:${tokenId}:${intent}`}
        label={
          quote.notional === null
            ? t(side === 'buy' ? 'terminal.trade.buy' : 'terminal.trade.sell')
            : t(INTENT_GO_KEYS[intent], {
                price: formatNftPrice(quote.notional, currency),
              })
        }
        onConfirm={submit}
        sentLabel={t('terminal.trade.sentTo', { venue: 'OpenSea' })}
        tone={side}
        waitLabel={t('nftTicket.placing')}
      />
    </div>
  )
}

const COUNTS = ['1', '3', '5', '10'] as const

/** How many. The usual few are one press, any other number is typed. */
function CountRow({
  count,
  onChange,
}: {
  count: string
  onChange: (count: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <label className="flex h-7 min-w-0 flex-[1.6] cursor-text items-center gap-1.5 rounded-pick bg-well px-2 text-xs text-muted-foreground has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring">
        <span className="truncate">{t('nftTicket.quantity')}</span>
        <input
          className="w-full min-w-6 flex-1 bg-transparent text-right font-mono font-medium text-foreground tabular-nums outline-hidden"
          inputMode="numeric"
          onChange={(event) => onChange(event.target.value)}
          placeholder="1"
          value={count}
        />
      </label>
      {COUNTS.map((value) => (
        <QuickPick
          key={value}
          on={count.trim() === value}
          onClick={() => onChange(value)}
        >
          {value}
        </QuickPick>
      ))}
    </div>
  )
}

/** A whole, positive item count, or 0 for anything that is not one. */
function normalizeCount(raw: string): number {
  const value = Math.floor(Number(raw))
  return Number.isFinite(value) && value > 0 ? value : 0
}

function normalizePrice(raw: string): number | null {
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : null
}

/**
 * What the order actually costs, walked against the real ladder.
 *
 * `shortfall` is how many of the requested items the book cannot fill. A sweep
 * of ten against six listings is not a ten-item trade, and the ticket says so
 * rather than quoting six and letting the size field claim otherwise.
 */
function quoteOrder({
  intent,
  asks,
  bestBidPrice,
  count,
  limitPrice,
}: {
  intent: NftIntent
  asks: Array<Pick<NftListing, 'price'>>
  bestBidPrice: number | null
  count: number
  limitPrice: number | null
}): {
  notional: number | null
  average: number | null
  shortfall: number
  /**
   * The per-item bound a market order carries: a ceiling on a buy, a floor on a
   * sell. Null on the limit intents, where the price field is the bound.
   */
  bound: number | null
} {
  if (count <= 0)
    return { notional: null, average: null, shortfall: 0, bound: null }

  if (intent === 'sweep') {
    const taken = asks.slice(0, count)
    if (taken.length === 0)
      return { notional: null, average: null, shortfall: count, bound: null }
    const notional = taken.reduce((sum, listing) => sum + listing.price, 0)
    // The priciest ask in the set, not the average: the connector holds every
    // single listing under the bound as well as the basket, and an average
    // would refuse the top of the very ladder this quote just walked.
    const worst = taken.reduce(
      (high, listing) => Math.max(high, listing.price),
      0,
    )
    return {
      notional,
      average: notional / taken.length,
      shortfall: count - taken.length,
      bound: worst > 0 ? worst * (1 + MARKET_BOUND_TOLERANCE) : null,
    }
  }

  if (intent === 'accept') {
    return bestBidPrice === null
      ? { notional: null, average: null, shortfall: 1, bound: null }
      : {
          notional: bestBidPrice,
          average: bestBidPrice,
          shortfall: 0,
          bound: bestBidPrice * (1 - MARKET_BOUND_TOLERANCE),
        }
  }

  // Both limit intents are priced by the field, which is the whole point of a
  // limit: the book does not get to decide what it costs.
  if (limitPrice === null)
    return { notional: null, average: null, shortfall: 0, bound: null }
  const units = intent === 'offer' ? count : 1
  return {
    notional: limitPrice * units,
    average: limitPrice,
    shortfall: 0,
    bound: null,
  }
}
