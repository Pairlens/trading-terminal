---
title: Place an order
searchTitle: Market and limit orders, step by step
description: Market versus limit explained with numbers, how to size a trade, and everything on the Pairlens order ticket, including how it changes for stocks, perpetuals, on-chain swaps, predictions and NFTs.
group: traders
parent: trading
order: 2
eyebrow: For traders
updated: 29 DEC 2026
readTime: 10 min read
---

## The two orders that matter

Almost every trade you will ever place is one of two things.

**A market order says: get me in now, at whatever it costs.** It takes the best
prices currently available in the [order book](/docs/order-book) and fills
immediately. You are guaranteed to trade. You are not guaranteed a price.

**A limit order says: get me in at this price or better, and wait.** It sits in
the book until someone trades against it. You are guaranteed a price. You are
not guaranteed to trade at all.

A worked example. Bitcoin's best ask is $70,105 and there is 0.4 BTC there,
with the next 1.2 BTC at $70,110.

- A market order for 0.5 BTC takes all 0.4 at $70,105 and 0.1 at $70,110. You
  paid an average of about $70,106. Done in a second.
- A limit order for 0.5 BTC at $70,100 sits there. If sellers come down to you,
  you save $6 per coin. If price runs away upward, you own nothing and you watch
  it go.

**Which to use.** Market when getting in or out matters more than the price:
closing a losing position, reacting to news, or trading something so liquid the
spread is negligible. Limit when the price matters more than the certainty:
building a position patiently, or on any market where the spread is wide. On a
thin market a market order can cost you far more than any fee.

Most exchanges also charge less for limit orders that rest in the book, because
you are providing liquidity rather than taking it.

## Sizing

Before the mechanics, one sentence: decide your size from your stop, not from
your confidence. The arithmetic is in [risk guardrails](/docs/risk-guardrails),
and the terminal will enforce whatever caps you set there before this ticket
sends anything. The **Position size** panel does the arithmetic: drag your stop,
read the amount, and press **Put it in the ticket**. The stop itself does not
travel with it, so place that one too.

## The ticket

The **Trade** panel is the order ticket. Add it to any workspace, or use a
preset that already has one. It follows your active pair and the account you
choose above the chart, next to the price.

With no account on that exchange, the ticket asks for one, and **Another
exchange** lists every other exchange for the pair, each checked before you pick
it. If you already have an account on one that lists the pair, the ticket leads
with that one: **Trade on Kraken** moves the chart and the ticket there.

**Buy and Sell.** Two tabs at the top. The whole ticket recolours, so you can
never be in doubt which side you are on.

**Order type.** Market, Limit, and on centralized exchanges, Workflow.

**Amount.** Type a size, or click the badge beside the field to switch between
quoting the size in the asset (0.05 BTC) and in money (2,000 USDT). Your
available balance for the current side is shown right above.

**Presets.** On the buy side, a row of one-click amounts. Configure them with
the button at the end of the row, so if you always ladder in at 250 / 500 / 1000
you can make that the row.

**Sell percentage.** On the sell side, 25%, 50%, 75% and 100% buttons that size
the order from what you actually hold.

**Press and hold to submit.** There is no separate confirmation dialog. The
submit button fills while you hold it, and it takes longer for real money than for
practice. Let go early and nothing is sent.

The button also says what kind of money is at stake. Green buys and red sells with
real money, and the line under it names the venue: "Real money on OKX." On a
practice account the button is cream, reads **Buy BTC on paper**, and the line says
"No real money moves."

If the hold is in your way, switch it to a single click in **Settings → Risk
management**. The line under the button always says which is in force. Your risk
limits apply identically either way.

**Or press a key.** <kbd>⇧B</kbd> buys and <kbd>⇧S</kbd> sells what the ticket says,
<kbd>⇧1</kbd> to <kbd>⇧4</kbd> pick a quick amount, and <kbd>⇧X</kbd> cancels the
limit orders that wait on this pair. The first press only asks whether you want
that. After your yes, one press is an order. See
[order keys](/docs/keyboard-shortcuts#orders).

**The receipt.** Once the order is sent, the ticket turns into its receipt: what
you bought or sold, the price, the venue's fee once it reports the fill, and what
is left of your balance. **New order** brings the empty ticket back.

**When one of your own limits stops the order**, the ticket says which limit, and
where a smaller size would pass it offers one: **Lower to 7,254 USDT**. The button
only changes the amount. Placing the order is still up to you.

The limit price field prefills with the best available price and updates live,
so an aggressive limit is one keystroke away from a patient one.

## Take profit and stop loss

An order can bring its exits with it: a price where you take the profit, and one
where you accept that you were wrong. The easiest way to set them is to draw the
trade. Put a [long position](/docs/drawing-tools#fill-the-ticket) on the chart, press
**Fill the ticket**, and the entry, the take profit and the stop loss fly over to
the ticket. Change any of them there, or take one out with its cross. Under them
stands what you win at the one and lose at the other.

How the two reach the exchange depends on the exchange, and it matters:

- **OKX and ByBit**, spot and perps, take them along with the order. They wait there
  until it fills, also with Pairlens closed. On ByBit spot that goes for limit orders,
  and on OKX spot for limit orders and for a market buy with its amount in money. With
  an amount in coins, OKX gets the two right after the purchase.
- **Hyperliquid** takes them along with the order too, and places them once all of it
  has filled. Cancel an order that is partly filled and the two go with it, so set a
  stop for the part you got.
- **Other exchanges with stop orders** get them right after a market order has gone
  through. On Binance, Coinbase and OKX spot the two go as one order, and the exchange
  cancels one when the other fills. Elsewhere, cancel the one that is left yourself.
- **A limit order on those exchanges cannot carry them.** It may fill tomorrow, with
  your computer off, and nobody would be there to place the stop. The ticket says so
  and offers to buy at the market price or to leave the two out, rather than let you
  believe that you are protected.

A take profit on the wrong side of the price, or a stop loss, stops the order before
it leaves.

## Bracket orders

A bracket is an entry with a take-profit and a stop-loss attached to it. Get in
here, get out at either of these two prices, whichever comes first. It is the
single most useful order structure in trading, because it decides your exit
while you are still calm.

For one trade, [draw it](#take-profit-and-stop-loss). For the same structure every
time, use the third order type, **Workflow**. Build the
chain once on the [Workflows](/docs/build-a-workflow) canvas, then select it in
the ticket and run it. A market order step opens the trade, and the take-profit
and stop-loss steps after it go to the exchange right away. On Binance and
Coinbase they go as one order, and the exchange cancels one when the other fills.
Elsewhere, cancel the one that is left yourself: Pairlens does not do that yet.

If a step is not supported at your exchange, the ticket tells you before you run
anything, naming the step and the reason. Stop-losses in particular need the
exchange to support trigger orders natively. Where it does not, Pairlens refuses
to place a fake stop rather than quietly resting a limit order that would fill
immediately at completely the wrong price.

## How the ticket changes per market

### On-chain swaps

**Limit** and **Workflow** appear where the chain can keep an order waiting. There is
a **Slippage** row with 0.1%, 0.5%, 1% and 3% presets.
Slippage tolerance is the worst price you will accept: on-chain your trade takes
time to confirm, and the price can move in between. Too tight and the swap
fails; too loose and you can be sandwiched by a bot. Limit orders, where the
chain supports them, do not need it. See [DEX and wallets](/docs/dex-trading).

### US stocks

Stocks trade on a schedule, so the ticket behaves differently on Alpaca.

The broker's calendar accounts for holidays and early closes. When the market
is closed, a limit order can wait for the next eligible session.

**Outside regular hours the ticket switches to Limit.** The desktop ticket
disables Market and Workflow. The phone disables Market and Stop. Both explain
the restriction below the order types.

To trade the pre-market or after-hours session instead of waiting for the open,
leave **Extended hours** on. It turns itself on during those sessions and is one
tap to clear. It never carries over to another pair or another day, deliberately:
those sessions are thin and spreads are wide, so trading them should be a choice
you remember making.

**Fractional shares work**, and the percentage buttons produce them routinely:
selling 25% of a 7-share position is 1.75 shares. You can also size in dollars
rather than shares, which is how you buy $500 of a stock trading at $305.

One exception: stops and take-profits need whole shares. A fractional one could
only ever be a same-day order, and a stop-loss that quietly expires at the
closing bell is worse than no stop at all. The ticket asks you to round rather
than placing one. See [US equities](/docs/equities).

### Prediction contracts

The ticket switches to probabilities. The question replaces the ticker, with its
resolution date beside it. You size in dollars and the ticket converts that into
contracts. Prices are typed in cents.

Above the submit button, a payout card states what the trade returns if you are
right, with max payout, max loss and average fill price. Where the question has
exactly one other side, a switch flips the whole ticket to it; on a race, the
other runners are listed instead.

There is no Workflow tab, because neither prediction venue offers trigger
orders. See [prediction markets](/docs/prediction-markets).

### Perpetual futures

The ticket grows a leverage row and a reduce-only toggle, and sizes in contracts
rather than in the asset. Under the size field it shows what those contracts are
worth, and above the submit button it shows your total exposure and an estimated
liquidation price.

Leverage is set per order and never remembered between sessions, which is
deliberate. **Reduce-only** shrinks an open position and refuses to open the
opposite side, which is what makes closing safe. See
[perpetual futures](/docs/cex-futures).

### NFT collections

Four intents, each printing the ordinary order it really is right under the
tabs. **Sweep N** is a market buy of the N cheapest listings. **Make offer** is
a limit buy across the whole collection. **List item** is a limit sell of a
token you own. **Accept bid** is a market sell into the best standing offer.

Sizes are whole numbers, because an NFT is indivisible. A sweep is priced off
the actual ladder rather than off the floor, so five items when the floor is one
listing deep costs the sum of five asks, not five times the floor. See
[NFT collections](/docs/nft-trading).

## Watching the order

Add the **Positions** panel for four tabs: **Positions** for what you hold with
entry price and profit and loss, **Orders** for anything still waiting with a
cancel button, **Fills** for your trade history including fees, and **Balances**
for what is on the account. See
[positions and portfolio](/docs/positions-and-portfolio).

## Orders the assistant proposes

The [assistant](/docs/ai-copilot) can draft a trade. It arrives as a card in the
chat showing the pair, side, size and price along with its reasoning, and
nothing happens until you confirm. The card lets you pick paper or live at the
moment of approval, and that choice picks the account: paper goes to a paper
account, live to a live one. Paper is preselected, unless every account you have
on that exchange is live. If you have no account of the kind you picked, the
order is refused and nothing is sent.

The assistant does not place orders from a wallet, so on-chain swaps, Polymarket
and NFTs stay on the ticket.

On the card you also choose how far your yes goes: just this order, this session,
today or always. The longer ones cover your paper accounts, or live trades on that
one exchange, and you change them in **Settings → Risk management**. An order that
goes out without asking is still checked against your
[risk guardrails](/docs/risk-guardrails). It asks again in a conversation where the
assistant has read the web, because
[a page can try to steer it](/docs/ai-copilot#order-proposals-and-the-boundary).

## Every route ends the same way

Manual ticket, workflow, bot, or AI proposal: all four converge on the same
guarded path, where your limits are checked once. There is no route that skips
them.
