---
title: Terminal tour
description: A guided walk around the screen. What the left rail does, what a workspace is, how to read the price header, and the one keyboard shortcut worth learning first.
group: get-started
order: 3
eyebrow: Get started
updated: 29 DEC 2026
readTime: 8 min read
---

Pairlens opens on a live chart. Everything else is one click or one keystroke
away. Here is the map, along with the handful of words the terminal uses in a
specific way.

## Four words to know first

**Pair.** A market. Always two assets: what you are buying and what you are
paying with. `BTC-USDT` is Bitcoin priced in Tether. `AAPL` is Apple priced in
dollars. Traders say "pair" even for a stock, out of habit.

**Venue.** The exchange or broker a price came from. Bitcoin does not have one
price, it has a price on Binance, another on Coinbase, another on Kraken. They
are close but never identical, and you can only trade at the venue you are
connected to.

**Panel.** One box on screen doing one job: a chart, an order book, a list of
your positions.

**Workspace.** A saved arrangement of panels. You will build a few, one per way
you trade.

## The left rail

The rail down the left edge is how you move between the big surfaces. The page
you are on is a solid block, and each page keeps its own colour, so after a week
you stop reading labels and just look at where the colour is. **Charts** is the
exception: it wears the colour of whatever you are trading, gold on a spot pair
and orange on a perpetual, the same colour as the tab in the top bar.

| Entry                       | What lives there                                                             |
| --------------------------- | ---------------------------------------------------------------------------- |
| **Pairs**                   | Every market your connectors can reach, plus the ones you looked at recently |
| **Charts**                  | Your workspaces and workspace folders                                        |
| **Research**                | Reports on a company, a coin or a topic, written by your AI                  |
| **Accounts**                | Exchange keys, broker keys, and wallets, plus a portfolio overview           |
| **Notifications**           | Your alerts, what they delivered, and the builder for the complex ones       |
| **Workflows**               | The order-automation canvas                                                  |
| **Indicators & Strategies** | The Python workbench, if you write your own                                  |
| **Bots**                    | Strategies deployed to a market, running on paper or live                    |
| **Plugins**                 | The Plugin Store and everything you have installed                           |

Click **Charts** for your recent pairs. Below the plugins sit **Workspaces**,
which opens the list of the ones you saved, and the Workspace Store. At the foot
are feedback and your account.

## The workspace grid

The middle of the window is your workspace: panels tiled into a grid you
arrange. Drag the gap between two of them to resize. Drag a panel by its title
to move it: the board opens the place it would land in and says what will
happen, a new column, a split or a tab. **Panels** in the top bar lists everything
you can add.

One hundred panels ship in the box. You will use six of them daily. Broadly:

**Finding something to trade.** Scanner, watchlist, movers, heatmaps, the
funding and basis scanners for perps, the launchpad columns for memecoins, the
event board for predictions, the earnings and economic calendars for stocks.

**Reading a market.** Chart, order book, market depth, liquidity heatmap,
multi-price, timeframes, big trades, seasonality, plus the ones specific to a market type: funding on a perp, pool
stats on-chain, the session clock on a stock, the probability chart on an event.

**Trading it.** Trade entry, position size, positions, portfolio, risk, and the class-specific
tickets like the NFT sweep ticket or the prediction basket.

**Context.** News, symbol news, the pair dossier, your own notes, and What moved
it.

Full catalogue in [panels](/docs/panels); the layout model in
[workspaces](/docs/workspaces).

Each market type keeps its own layout, with a default built for what it trades.
Rearranging your perpetuals desk leaves your spot desk alone. Beyond the
default, each type carries boards for a way of trading in the <kbd>⌘⇧L</kbd>
menu, each one drawn the way it will look: Scalping, Swing trading and Order flow
on spot, Funding and Liquidations on perps, News and earnings on stocks, and more
on every other tab.

## Discovery: where to look when you do not know what to trade

**Pairs** opens Discovery, the market-wide view, and it changes completely
depending on which tab you pick at the top: Spot, Stocks, Perps, On-chain,
Predictions, Memecoins or NFTs. Perps opens on funding and basis, on-chain on
chains and pools, memecoins on four columns of launchpad tokens, NFTs on
collections, stocks on the session and the calendars, predictions on the event
board. Drag the tabs into the order you work in.

That is deliberate. What you want to see first is different for each market:
on a perp it is who is paying whom to hold a position, on a stock it is whether
the market is even open.

## Your open markets

Every market you open stays as a tab in the top bar, with its live price. The
one on screen is a solid block in the colour of its market type, with the type
beside the name: **Spot**, **Perp**, **On-chain**, **Meme**, **Stock** or
**Event**. Click it to change market, press the plus for another one, and close
a tab from its corner or with a middle click.

The market type matters more than it looks. Buying $100 of a spot pair and
buying $100 of a perpetual are different trades with different ways to lose, so
the tab says which one you are on rather than leaving you to decode the ticker.
Two of them add the detail that changes the answer: a token names its chain, and
a stock names the session when you are outside regular hours. Rest on the tab
for a one-line explanation.

Prefer to see only the market you are on? Turn off **Markets as tabs** in
**Settings → Appearance**.

## The price header

The top of the chart is the loudest thing on the board, on purpose: what you are
trading, what it costs, and how its day is going. Beside it sit the venue, the
account you trade from, a star that opens your watchlists and a bell for alerts.

Next to the venue, four small bars and a time say how well you are connected to
it. The time is a round trip: how long a message takes to reach the exchange and
come back. More bars mean a shorter trip, and a `~` marks an estimate, for
exchanges that answer no ping. Where there is nothing to measure it says
**Live**.

The signal stays grey while all is well. When it is not, the number becomes a
word in amber: **Delayed** once a feed falls behind the rhythm it had been
keeping with its socket still open, **Reconnecting** once it goes quiet
altogether. A round trip over 400 ms turns amber too. Rest on it for the reason
and for how long ago the last update came in. Delayed is the one worth knowing
about, because a weak connection does not fail cleanly. It keeps trickling
frames in late, and a price that is seconds behind is the reading that costs
you.

The venue button lists only the venues that can serve what you are
looking at. Spot exchanges under a spot pair, perpetual venues under a perp,
your broker under a stock. Tokens and event contracts carry their venue inside
their own identity, so there the button is a label rather than a menu: a
Polymarket contract does not exist on Kalshi, and the same address on a
different chain is a different asset.

That same button sits on the **Spot** Discovery board, so you can change
exchange while browsing rather than opening a pair you did not want. It is one
choice across the app: pick Binance there and the scanner, the movers table, the
heatmap and every watchlist row price on Binance from then on.

## The assistant

A speech bubble sits in the rail with a line of text that changes with the page:
**Analyze the chart of BTC/USDT** on a chart, **Build a workflow** on the
workflows page. Click it, or press <kbd>⌘/</kbd>, and a chat opens over the
terminal. Its first line says what it is looking at.

Ask it what a panel is telling you, to add an indicator, to research an asset,
or to draft an order. It reads what is on your screen, so "why is this moving?"
is a complete question. A trade arrives as a card you approve or reject, and on that
card you can also let it go ahead without asking.

Prefer it in the corner? **Settings → Assistant** moves the bubble to the bottom
right. The chat window drags anywhere by its header and stays where you drop
it. It sits outside the workspace grid, so it takes no layout space and
minimizing it never stops work already running. See
[the AI assistant](/docs/ai-copilot).

## What the address bar says

A chart's web address names three things: the market type, the venue, and the
instrument.

```
/spot/okx/BTC-USDT        a crypto spot pair on OKX
/spot/gate/BTC-USDT       the same pair, Gate's book
/stocks/alpaca/AAPL       a US stock through your broker
/dex/base/0x532f…-WETH    a token on Base, addressed by contract
```

The venue is in the address because a price without its exchange is not a fact.
Switching venue changes the address, so the back button returns you to the
previous venue with the drawings you made there, and a link you send someone
opens the exact market you were looking at.

The venue button lists the exchanges that carry what you are
looking at, and one more group when there is one. A spot pair carries a
**Perp** section holding the five futures venues, headed by the contract key
you would land on: pick Binance Futures under BTC-USDT and the address, the
board and the ticket all become BTC-USDT-USDT. It works in reverse from a
contract, and it is the same on the phone, where the venue sheet grows an
**As Perp** section under the exchange list.

The tab answers the same question from the other side. Click it on a spot
pair and an **Also as Perp** row sits under your recents, holding that pair's
own contract; open it on a contract and the row is the spot pair. One click
either way, and the board follows.

Tokens are addressed by contract rather than ticker, because dozens of tokens
share a symbol and a link built from a ticker can open the wrong asset. Older
`/pair/BTC-USDT` links still work and redirect to the full form.

## Search everything

Press <kbd>⌘K</kbd> (<kbd>Ctrl</kbd>+<kbd>K</kbd> on Windows and Linux). This is
the shortcut to learn. It searches:

- Pairs, including ones you have never opened
- Venues, which moves the chart on a pair page and sets your default elsewhere
- Pages, workspaces, workflows, and alert rules
- Panels you can add to the current layout
- Plugins
- Indicators, and actions such as switching theme, opening settings, or opening
  a new window

The result you are on opens into a coloured block that answers before you press
Enter: the price and the day of a pair, what a page is for, a theme you can try
on the spot. When nothing on your device has that name, search asks the chains
and the prediction markets, says which ones it is still waiting on, and offers
the question to the assistant.

Picking a venue here does what the venue button does, with one difference: the
button only lists venues that can take the instrument, while search lists every
connector you have. Choose one that cannot trade what is charted, a stock
broker while you are on a crypto pair, and it says so and leaves the chart
alone rather than opening a market that does not exist.

## Multiple windows

On the desktop app you can pull any view into its own window with <kbd>⌘N</kbd>,
from the titlebar button, or from search. Windows stay in sync, and a
notification fires once rather than once per window.

## Signed in or not

Everything above works with no account. Signing in with your email adds
cross-device sync for workspaces, watchlists, chart layouts, alerts, workflows and
your trade journal, and offers it for your assistant conversations, which stay on the
device that made them until you say otherwise.

Signing in never changes where your keys live. Exchange credentials stay on your
device either way.

## Where to next

- [Reading the market](/docs/market-data) for the book, the tape, and depth
- [The chart](/docs/chart-panel) for chart types, drawings, and indicators
- [Trading](/docs/trading) to connect a venue and place your first order
- [Keyboard shortcuts](/docs/keyboard-shortcuts) for the full list
- [Glossary](/docs/glossary) if a term here was new
