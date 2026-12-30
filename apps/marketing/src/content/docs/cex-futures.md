---
title: Perpetual futures
searchTitle: Perpetual futures, leverage and funding
description: Leverage, funding and liquidation explained with real numbers, then how to trade perps in Pairlens across six venues, with the funding scanners, the ticket, and the liquidation map.
group: traders
parent: trading
order: 8
eyebrow: For traders
updated: 30 DEC 2026
readTime: 17 min read
---

## Read this part first

Perpetual futures are where most new crypto traders lose money, and they lose it
quickly. Everything below is here so that if you trade them, you do it knowing
exactly what you signed up for.

### What a perpetual is

A **perpetual future** is a contract whose price tracks an asset without you ever
owning the asset. Buy a Bitcoin perpetual and you do not have any Bitcoin. You
have an agreement whose value moves with Bitcoin's price, settled in dollars or
a stablecoin.

Two things make it different from just buying the coin:

**You can go short.** Sell a perpetual you do not own and you profit if the
price falls. On spot, "selling" just means disposing of something you held; here
a short is a real position that can gain or lose.

**You can use leverage.** Put up $100 of margin at 10x and you control $1,000 of
exposure.

### What leverage really does

Leverage does not multiply your returns. It multiplies your _exposure_, and the
returns and losses follow.

$1,000 of Bitcoin exposure, funded with $100 of margin at 10x:

| Bitcoin moves | Your position is worth | Your $100 margin is now |
| ------------- | ---------------------- | ----------------------- |
| +10%          | $1,100                 | $200                    |
| +1%           | $1,010                 | $110                    |
| -1%           | $990                   | $90                     |
| -10%          | $900                   | $0. Gone.               |

That last row is the one that matters. **At 10x leverage, a 10% move against you
wipes out your entire margin.** At 25x it takes 4%. At 100x it takes 1%, which
Bitcoin does several times a week.

### Liquidation

You do not get to sit through that 10% move and hope. Before your margin reaches
zero, the exchange force-closes your position to protect itself. That is a
**liquidation**, and it is final: the position is gone and the margin with it.
You do not get a second chance if price comes back an hour later.

Your **liquidation price** is the price at which that happens. Know it before you
open the position, not after.

### Funding

A perpetual never expires, so something has to keep its price tethered to the
real asset. That mechanism is **funding**: every few hours, one side pays the
other.

When more traders are long than short, the perpetual trades above spot, and
longs pay shorts. When the crowd is short, shorts pay longs. The rate is usually
tiny per payment and enormous when annualised: 0.01% every eight hours is about
11% a year, and crowded markets go many times higher.

Two consequences. **Holding a position costs or earns money independently of
whether you are right about the price.** And funding is a live readout of crowd
positioning, which is why the scanners below exist.

### The honest summary

Perpetuals are a professional instrument. They are useful for hedging, for
shorting, and for expressing a view with less capital tied up. They are also the
fastest way to lose an account that has ever been invented, and the leverage
sliders on every exchange go far past anything sensible.

If you trade them: use low leverage (2x to 5x is plenty), know your liquidation
price before entering, and set your
[risk guardrails](/docs/risk-guardrails) first. Practise on a testnet, which
five of the six venues below provide free.

## In Pairlens

A perpetual behaves like any other market: chart, order book, tape, and the same
guarded order ticket. What changes is that size is counted in **contracts**, a
position can be liquidated, and a short is a real position.

All six venues here trade linear perpetuals settled in a stablecoin or dollars.
Inverse futures and futures that end in weeks or months are not supported.

## Six venues

|               | Binance           | ByBit          | OKX               | Hyperliquid       | KuCoin          | Kraken          |
| ------------- | ----------------- | -------------- | ----------------- | ----------------- | --------------- | --------------- |
| Charts run    | Anywhere          | Anywhere       | Anywhere          | Anywhere          | Desktop app     | Desktop app     |
| Connects with | Your Binance key  | Your ByBit key | Your OKX key      | An API wallet     | Your KuCoin key | Your Kraken key |
| Settled in    | USDT              | USDT           | USDT or USD       | USDC              | USDT            | USD             |
| Max leverage  | 125x              | 100x           | 100x              | 40x               | Per contract    | Per contract    |
| Practice mode | Yes, demo trading | Yes, testnet   | Yes, demo trading | Yes, test network | Checks orders   | Checks orders   |

Regional notes: Binance and ByBit do not serve US accounts, and OKX uses whichever
regional entity your account was registered on. An account in the European Economic
Area is with ByBit EU, which has coins and no futures. ByBit Futures shows you its
prices there, and you can trade them on paper. Binance and KuCoin are
[closed there](/docs/connect-an-exchange#closed-where-you-live), Binance for want of a
licence and KuCoin because the EU has sanctioned it. KuCoin does not serve US accounts
either. KuCoin and Kraken futures need the
[desktop app](/docs/desktop-app), because their APIs refuse connections from web
pages. Binance shows its prices to a web page and lets none into an account, so its
orders need the desktop app too, as do those of an OKX account from Europe, the US or
Australia. With the United States as your country, Hyperliquid shows you prices and
lets you close what is open, but Pairlens opens no position there: its terms rule
that out. They rule out Ontario in Canada as well, which a country setting cannot
tell, so that one is on you.

Kraken and KuCoin have no practice site. On paper they look your order over and say
whether they would take it, and
[no position opens](/docs/paper-trading#exchanges-that-only-look-orders-over).

## Connecting

Five of the six need nothing new. The key you already added for spot Binance,
ByBit, OKX, KuCoin or Kraken lights up the futures venue too: one entry in Accounts,
two venues. Your Binance and KuCoin keys do need Futures permission enabled on the
exchange's side, or the venue rejects the first request for positions. An OKX key
needs the futures ticked under **Markets**, or OKX refuses the first order.

Hyperliquid has no API keys at all. It has [a section of its own](#hyperliquid), and
so do [Kraken](#kraken), [KuCoin](#kucoin) and [OKX in Europe](#okx-in-europe).

Either way the secret goes into your keychain and never to a Pairlens server.
See [connect an exchange](/docs/connect-an-exchange).

### OKX in Europe

An OKX account from the European Economic Area trades the contracts settled in
dollars and none of the ones in USDT. OKX calls them **X-Perps**. In Pairlens they
are under OKX Futures with everything else, and the pair ends in USD twice: open
`BTC-USD-USD`, not `BTC-USDT-USDT`.

- **They have an end date, five years out.** Until then they work like any
  perpetual: funding, leverage, no monthly rollover.
- **You choose what a dollar is.** In the settings of your OKX account, contracts in
  dollars can be paid with USD, USDC or USDG. The ticket shows the balance of the one
  you chose.
- **OKX asks you some questions first.** European rules want that for futures with
  leverage. On its site it is under **Trade → Unlock X-Perps**, once your identity is
  verified, and you do it once.
- **The API key has to allow them.** An OKX key has a list of the markets it may
  trade, and X-Perps are under **Expiry** there. Tick it next to **Spot & Margin**
  when you make the key, or edit the one you have.
- **Futures have to be on.** In **Spot mode** an OKX account takes no futures. OKX
  refuses the order until you switch the account mode to **Futures mode** on its own
  site, and the ticket says so. The same goes for **Hedge mode**, in Europe and
  elsewhere: Pairlens holds one position per contract, so the position mode has to be
  **One-way mode**.

Like everything on a European OKX account, orders need the
[desktop app](/docs/desktop-app). The charts work anywhere.

### Kraken

One key opens both halves of Kraken. Make it at
[kraken.com](https://www.kraken.com/u/security/api), under **Settings → API**, and
connect it under **Accounts → Connect Account → Kraken**. It has to be allowed to:

- query funds
- query open and closed orders and trades
- create and modify orders
- cancel and close orders
- use the WebSocket API. Without this one there are no futures, because that is the way
  their orders go, and no news of your orders in coins either.

Leave depositing and withdrawing off.

**Keys from futures.kraken.com have stopped working here.** Kraken Futures used to give
out keys of its own, for a connection that Kraken switches off on 1 March 2027. Pairlens
is on the new one, which takes a normal Kraken key and no other. If you connected a
Kraken Futures account before, open it in Accounts: it says so and takes you to the new
connection. Your positions and orders are not affected, they are at Kraken.

**The money may have to move first.** Many Kraken accounts keep the money for futures
apart from the rest. If the ticket shows nothing to trade with, transfer some to
futures on Kraken's own site.

**Leverage makes the position isolated.** When you pick a leverage in the ticket,
Kraken gives that contract margin of its own, and at worst you lose that part. When you
leave the row alone, the contract stays the way you set it at Kraken.

### KuCoin

Your KuCoin key opens both halves here too, once it is allowed to trade futures. Make it
at KuCoin under **API Management** with **General**, **Spot** and **Futures**, and leave
the permissions for withdrawing and transferring off.

KuCoin has two kinds of account, and Pairlens finds out by itself which one is yours.

- A **classic account** keeps the money for futures apart from the money for coins. If
  the ticket shows nothing to trade with, transfer some to futures on KuCoin's own site.
  The money for coins has to be in the trading account, not in the funding one.
- A **unified account** has one lot of money for everything. The Accounts page counts it
  once.

Whether a contract shares your money or has margin of its own is what you set at KuCoin,
contract by contract, and every order goes by it.

### Hyperliquid

Hyperliquid is an exchange on a chain of its own, and your account there is a
wallet address. What you connect is an **API wallet**: a second address that you
allow to trade for the first one. It can place and cancel orders. It cannot
withdraw.

1. Open [app.hyperliquid.xyz/API](https://app.hyperliquid.xyz/API), give the API
   wallet a name, choose how long it lasts and approve it with your wallet. Its
   private key is shown to you once.
2. In Pairlens, go to **Accounts → Connect Account → Hyperliquid**.
3. Paste the address of your account, the one that holds the money, and the
   private key of the API wallet.

Never paste the private key of your main wallet or its recovery phrase. Pairlens
does not need them, and nobody else does either.

**An API wallet runs out.** Hyperliquid allows 180 days at most. After that your
orders are refused and Pairlens tells you to connect a new one.

**No fee on top.** Hyperliquid lets an app add a fee of its own to your orders.
Pairlens does not, so you pay what Hyperliquid charges and nothing else.

**Paper is its test network**, with prices of its own that can be far from the real
ones. The chart shows the real market. Make a separate API wallet for it at
[app.hyperliquid-testnet.xyz/API](https://app.hyperliquid-testnet.xyz/API). The
pretend money goes to addresses that have made a deposit on the real network.

The contracts that Hyperliquid lists itself are here. Its spot market is not, and
neither are the contracts on stocks, gold and indices that others run on it.

## Finding a contract

Perpetual keys have three parts rather than two. `BTC-USDT-USDT` is Bitcoin,
quoted in USDT, settled in USDT. `BTC-USD-USD` is the one settled in dollars, at
Kraken and at OKX, and `BTC-USDC-USDC` is the one on Hyperliquid.

That third part is what tells the terminal this is a contract and not the spot
pair sharing its name, everywhere from the chart address to the risk check. A
perpetual can never be mistaken for spot.

The pair picker has a **Perps** tab. Contract lists come from each exchange's own
table, so the tab fills in as you connect venues.

You can also arrive from spot. Open the exchange beside the price, and under the
spot list sits a **Perp** group headed by BTC-USDT-USDT, holding the futures
venues. Or open the pair in its tab at the top, and an **Also as Perp** row sits
under your recents with the contract itself. Either one adds the settle leg,
swaps the board for the perps one, and opens the contract. Both are on the phone
too, and both work in reverse from a contract back to the spot pair.
<kbd>⌘K</kbd> takes the venue half of that.

## The funding scanners

A perpetual desk does not shop by price. The same contract exists on six
exchanges at effectively the same price and costs six different amounts to
hold. That difference is the trade.

So the **Perps** tab in Discovery opens on carry rather than on a price scanner,
with four panels:

**Funding matrix.** Every asset against every connected exchange, one cell per
contract. Rates are shown annualised, because exchanges settle on different
clocks (Kraken and Hyperliquid hourly, most others every eight hours) and their raw
per-interval numbers are not comparable. Click a cell to open exactly the contract that quoted
it. A wide panel stands several lists side by side, ranked across, so the top row
is always the largest assets.

Sorting stays on asset ranking until you click an exchange column, deliberately:
sorting by rate just puts whichever illiquid contract printed an outlier at the
top on every refresh.

**Basis monitor.** The gap between the perpetual and the spot price it tracks, in
basis points. This panel does not annualise, because extrapolating a momentary
4 basis point discount produces a number like -196% a year, which is
arithmetically true and completely useless. Measured carry is the matrix above.

**Open interest.** How much money is in each contract and which way it moved
today. Rising open interest with rising price means new money is coming in;
rising price on falling open interest means people are closing shorts, which is
a weaker move.

It is deliberately not summed across exchanges. Pairlens only sees the venues you
connected, so a "total" would mean one exchange's worth on a fresh install and
six on a full one, under the same label. In the browser OKX does not share its
history, so with OKX alone the 24h change is left out. The desktop app has it.

**Funding extremes.** The dearest and cheapest carry, with each rate ranked
against that contract's own 30-day range. A perpetual that funds at 40% a year
every week is not news; one that has just tripled its usual rate is. Contracts
under $1M of open interest are skipped so the list is not permanent dust.

None of these panels open a live stream. Funding moves once per settlement, so
they read a cached snapshot and only the countdown ticks.

On a pair page, the **Funding** board adds a **Funding belt** above the chart: the
countdown to the next payment, the current and predicted rate, what the last 8
hours, 24 hours and 7 days paid or cost, and what holding is costing you. With a
position open it prices your actual position.

### What is behind a move

Add **Movers** to a Perps board and it lists the perps of your futures exchange that
moved most, with what each contract traded in a day. Rest the pointer on a row and a
card sets the price beside open interest, which leaves four possibilities:

| Price | Open interest | What happened                |
| ----- | ------------- | ---------------------------- |
| Up    | Down          | **Shorts are closing**       |
| Up    | Up            | **New money is buying**      |
| Down  | Down          | **Longs are closing**        |
| Down  | Up            | **New shorts are coming in** |

Then what it costs to stay: who pays whom, the time to the next payment, and what a
$1,000 position held for a day would pay or earn at the current rate. From 1% a day
that comes first, in gold. Last, what was liquidated in 24 hours on each side, for
contracts where somebody reports it. In the browser OKX does not share its open
interest history, so there the card says it can not tell yet; the desktop app can.

## The ticket

Select a perpetual and the order ticket changes.

**A leverage row.** Presets from 1x up to the exchange's own ceiling. It applies
per order, and it is never remembered between sessions or carried across a market
switch. 25x inherited from last night is a decision nobody is making now.

Until you pick one, the row reads "As set on Binance Futures" (or whichever
exchange you are on) and your order uses the leverage your account already has
there. Pairlens does not change it behind your back, and shows no estimated
liquidation price, because that depends on a number you set somewhere else.
KuCoin is the exception: in isolated margin it takes the leverage from the order
itself, so an order without a choice goes out at 1x, and the row says that.

**Contracts, not amounts.** Size is a contract count. There is no sell-percentage
slider, because selling here opens a short rather than disposing of a holding.

Where an exchange's contract is a fraction of the asset, a line under the field
tells you what your count is worth. KuCoin's Bitcoin contract is 0.001 BTC, so
ten contracts is 0.01 BTC. Reading that as ten Bitcoin is a
three-orders-of-magnitude mistake worth one line of text to prevent.

The order book and the trades list need no such line. Their sizes are in the
coin on every exchange, so you can compare one book with another. The assistant
works in the coin too: ask it to buy 1000 DOGE and its order card shows 1000
DOGE, with the number of contracts that makes on that exchange.

**A reduce-only toggle.** With it on, the exchange shrinks your open position and
refuses to open the opposite side. This is what makes closing safe: a size larger
than what is actually open cannot accidentally flip you short.

**Funding at entry.** One row: the current rate, which side pays, and the
countdown. Entering a long four minutes before a +0.09% payment settles is a
different trade from entering the same long an hour after, and nothing on a chart
shows you that.

**Exposure and an estimated liquidation price.** Your exposure is what your
[risk guardrails](/docs/risk-guardrails) measure. The liquidation figure is
explicitly an estimate, because the real level depends on your whole margin
balance, the exchange's maintenance rules at your size, and funding paid since
entry, none of which exist before the position does. Treat it as "roughly how
close is this to the chart", not as a level to plan against.

The venues use cross margin, with two exceptions: a few contracts that Hyperliquid
only offers isolated, and Kraken, where a contract
[you pick a leverage for](#kraken) is isolated. KuCoin goes by what you set there.
Choosing it in Pairlens is not possible yet.

## Positions

The **Futures positions** panel lists what you hold across every connected
futures account: the contract, which way it leans, size, entry price, current
mark, liquidation level, leverage, and unrealised profit or loss.

Every number comes from the exchange's own record. The panel refreshes on a timer
and when the window regains focus, which is the pace positions actually move at.

With more than one account on an exchange, a paper and a live one for example,
each row also says which account the position is in.

If an exchange does not answer, the panel names it and shows the reason, and
asks again a few seconds later. It only says you have no open positions when
every exchange has said so.

Each row has a **Close** button. It places a reduce-only market order for the
full size, behind a confirmation, down the same guarded path as any other order.
Reduce-only is what makes a stale row safe to act on.

## Reading the risk

The **Liquidations** board is built around three panels, with the order book and
the ticket next to them.

### Liquidation map

A heatmap over time and price showing where positions were actually
force-closed. Big clusters of liquidations mark prices where a lot of leverage
was sitting, and those prices often act like magnets: cascades feed on
themselves.

**These are real prints, not a model.** Binance and Bybit publish public
liquidation streams; Pairlens holds those open and buckets what comes out. That
distinction matters, because most liquidation heatmaps sold elsewhere are
_inferred_ from open interest and assumed leverage. A chart that looks like
measured data but is not is the most confident kind of wrong.

Two honest caveats, and the panel states both:

**Binance undercounts during cascades.** Its own documentation says it publishes
at most one liquidation per symbol per second, so exactly when hundreds arrive at
once, it reports one. Bybit publishes everything. The two are labelled
differently and should never be added into one number. Compare by dollar value,
which survives the difference; do not compare counts, which do not.

**Coverage is not universal.** OKX, Hyperliquid, KuCoin and Kraken are not collected, so the
panel reports them as uncovered and offers the collected venues as an explicit
alternative rather than silently substituting one. History runs 72 hours, with
chips for 1h, 6h, 24h and 72h.

Over the cells sit **your own liquidation prices**, taken straight from each
exchange's position record, drawn as dashed lines thickened by how much is at
risk and labelled with the distance from the current price.

If you want the uncovered exchanges, the bundled **Coinglass Liquidations**
plugin fills them in with your own Coinglass API key, with seven days of history.
Three things to know: it needs the desktop app, it needs Coinglass's Standard
plan or above, and it shows liquidations above a size cutoff you set, so its
counts are a lower bound. Where both can answer, the free collected feed wins.

### Margin health

One section per connected futures account, because a margin ratio is an account
fact rather than a position fact. Cross margin pools every position against one
balance, so a merged gauge across two exchanges would be a number neither of them
would ever liquidate you on.

### Risk controls

Your daily loss cap, trade count, maximum position size and kill switch, editable
beside the chart instead of behind Settings. It is not a second risk system:
these write the same settings the order path reads, so a limit set here is live
on the next order with no save button.

## Expected move

People who buy options put money on how far a coin will go, and the price they
pay says what they expect. The **Expected move** panel reads those prices on
Deribit, the largest market for them, and turns them into one number: Bitcoin,
7% either way by next Friday.

It is a distance and never a direction. Two times out of three the price should
stay inside the inner band, which also means that one time out of three it does
not. That makes it useful for where to put things: a stop well inside the band
sits in the range the market calls normal, and a target far outside it needs a
week that options do not expect.

Below the drawing, how many puts are open for each call, the price at which option
buyers lose the most, and, on BTC and ETH, the fear gauge (DVOL) against its last
90 days. None of it needs a key.

Only BTC, ETH, SOL, XRP, HYPE, TRX and AVAX have options on Deribit. On another
coin the panel says so and offers three of those. It works on spot pairs too.

## Guardrails still apply

Every futures order goes down the same guarded path as a spot order. One thing
worth being explicit about: **position caps measure exposure, not margin.** A
one-contract Bitcoin position is the same exposure at 1x and at 25x. Leverage
changes how much margin the exchange holds against it, not how big it is.

The hold-to-confirm gesture, the paper badge and the vault behave exactly as they
do on spot.

## What is not here yet

Funding and mark price are panels rather than chart overlays. The liquidation map
hosts its own chart rather than painting onto the main one, and hovering a cell
gives no per-cell readout. Also missing: collected liquidations from OKX,
KuCoin and Kraken without a vendor key, any from Hyperliquid, funding history as a series, isolated margin,
per-position margin adjustment, inverse (coin-margined) contracts, dated futures,
and running a bot on a perpetual. Bots refuse leverage by construction, so a
strategy cannot be pointed at a futures venue in this release.

## Next

- [Risk guardrails](/docs/risk-guardrails), which you should set before your
  first perpetual order
- [Connect an exchange](/docs/connect-an-exchange) for where credentials live
- [Place an order](/docs/place-an-order) for the rest of the ticket
- [Paper trading](/docs/paper-trading) to practise on a testnet first
