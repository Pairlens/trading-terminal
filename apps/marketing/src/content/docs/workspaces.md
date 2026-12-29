---
title: Workspaces
searchTitle: Trading layouts and workspaces
description: Build layouts that suit how you trade, bind panels to variables so one workspace serves every pair, copy ready-made ones from the store, or ask the assistant to build one for you.
group: traders
order: 8
eyebrow: For traders
updated: 29 DEC 2026
readTime: 17 min read
---

A workspace is a saved arrangement of panels, and it is the feature that turns a
terminal into _your_ terminal.

The reason to bother: different kinds of trading need genuinely different things
on screen. Trading in and out over minutes wants an order book, a depth chart
and a ticket, all large. Holding for weeks wants a daily chart, news and
research, and does not need a book at all. Rather than rebuilding your screen
every time you change mode, you keep both and switch between them.

Most people end up with three or four: one per market they trade, plus a
research one.

## Building one

**New Workspace** in the **Workspaces** list, which opens from the left rail,
asks what to start from: four ready-made boards for what you are trading, each
for a different kind of trader, or an empty one. The board you point the choice
at is laid out beside the list with its panels named, so you see what you get
before you get it. Give it a name and an icon and it opens.

An empty board offers six panels to begin with, and **All panels** for the rest.
It already follows a pair, the last one you looked at, so a chart you put on it
draws straight away. After that, add more from **Panels** in the top bar
(<kbd>⌘⇧P</kbd>), or from omni-search (<kbd>⌘K</kbd>, then **Add to layout**).

**Add panel** is a list on the right edge of the board. Drag a panel out of it
and drop it where you want it, or click it: it stays in your hand until you
click a place. Point at a row and a card beside the list draws that panel the
way the board would, filled with sample numbers, with what it needs before it
can show anything: whether it follows the workspace's active pair, whether it
wants a connected account, whether it only runs in the desktop app. The plugin
that brings it is named at the bottom. A panel you can only have once says so
when it is already on the board.

Add as many charts as you like. A new one opens its list of pairs by itself, so
you pick its coin right away, and it starts on the timeframe of the chart you
used last. [Several charts](#several-charts-one-board) has the rest.

Type to search across every panel at once. The search reads names, descriptions,
categories and the contributing plugin, so "nfts" finds the whole NFT family and
"funding" finds the panels that answer a funding question. The arrow keys move
through the results and <kbd>Enter</kbd> takes the one you are on. From there
the arrows walk it around the board, <kbd>Space</kbd> drops it and
<kbd>Esc</kbd> puts it away.

At the foot of the list, **Grid layout** cuts the board into an even grid to
fill in, and **Reset to default** brings back the arrangement it came with. If
that was one click too many, **Undo** on the message at the bottom left brings
yours back.

Some panels fit on a board once, because a second one would show the same thing:
Portfolio, News and the markets list are among them. The
[full list](/docs/panels#singletons) is short.

Rename a workspace, change its icon, or delete it from its context menu.

## Start from a ready-made board

**Workspaces** in the top bar (<kbd>⌘⇧L</kbd>) lists the boards made for the page
you are on. Each one is drawn the way it will look, the one on your screen has a
check, and a line says what it is for. Click one and your panels move to their
new places. A panel that is on both boards stays open, so a chart keeps its
drawings and its zoom.

A message at the bottom left says which board opened and offers **Undo**, which
brings back your own arrangement exactly as it was. To keep the one you have for
good, choose **Save as workspace** at the top of the same menu before you pick.

On an ultrawide monitor, from about 3,000 pixels, every board opens on an
arrangement of its own: more panels beside each other, not the same ones
stretched. A board you already arranged stays the way you left it.

## Or ask for one

The assistant builds workspaces. It reads the panel catalogue first, so it
works from the panes you actually have rather than a list it remembers, and
plugin panes are in that catalogue the moment you install them.

> Build me a perps desk: chart on the left, funding and open interest stacked
> on the right, liquidation map underneath. Put it in a Perps folder.

It creates the folder, builds the board, wires the panes that follow a pair to
the workspace's `$pair` variable, seeds that variable with whatever you had on
screen, and opens it. Then you can keep going in the same breath: "add a tape
under the book", "call it Funding desk instead", "copy the Scalping board into
that folder too".

It also works the other way round. Rearrange a board by hand and say **save
this as a workspace**, and what is on screen becomes a saved one, variables
derived and panes bound. On a board you are already on, **rebuild this** asks
before it lands: replacing every pane shows you the new geometry on a card
first. Deleting a workspace asks too.

Full tool list in the
[assistant tool reference](/docs/copilot-tools#building-workspaces).

## Several charts, one board

To watch BTC, ETH, XRP and PEPE side by side, add four charts and give each its
coin. There are two ways.

**By hand.** Open **Panels**, take **Chart**, and click a place. Type the coin
and press <kbd>Enter</kbd>. Do it again for the next one. Charts next to each
other start out equally wide.

**With the assistant.** Say what to compare:

> Build a workspace with four charts: BTC, XRP, ETH and PEPE.

It finds a pair for each coin on an exchange you can use, builds the board and
opens it. On a board that is already open, "add a SOL chart", "point the last
one at DOGE" and "put the ETH chart on 4h" work too.

One pair leads the board: the one in the bar above the panels, or in the top bar
on a pair page. The order book, the ticket and every chart without a coin of its
own follow it. A chart that holds its own coin says **Pinned** next to it, and
picking a coin there never moves the ticket, so looking at another chart cannot
change what an order buys. **Follow the board** in the same list hands the chart
back.

## Moving a panel

Drag a panel by its title or by the grip at the right end of its title row. The
grip is always there, faint, and lights up when your pointer enters the panel.
A small copy of the panel follows your pointer, still live, and the board opens
the place it would land in. Each kind of place has its own colour and picture:

- **Add as tab** (blue) in the middle of another panel, or between two names in
  its title row.
- **Split top** (gold) and **Split bottom** (pink) at its upper and lower edge.
- **New column** (orange) at its left and right edge.

Let go to drop it. Take it back to where it was, or press <kbd>Esc</kbd>, and
nothing changes. A message at the bottom left offers **Undo** for a few seconds
after every move, and it puts the sizes back too.

In a row of tabs, drag a name to change its place or pull it out to give it a
place of its own. The grip moves the whole row. With the keyboard, focus a grip
or a name and press <kbd>Space</kbd>, then use the arrows.

Drag the line between two stacked panels, or the gap between two columns, to
share the room differently. The share of each side shows while you drag, and it
stops at even halves, thirds and quarters when you are close. The arrow keys
work there as well.

A close button sits beside the grip. **Close panel** in the panel's right-click
menu does the same, next to **Pop out to column**, **Pop out below** and the
variable bindings described further down.

A few panels size to what they draw rather than to a share of the column: the
trade ticket, the risk bar, and the equities session strips. They take the
height they need and hand the rest to whatever is stacked with them, which is
why the session strip on the stock boards is one row tall on a 4K screen and
one row tall on a laptop. When a column is too short to hold one of them
outright, the panel scrolls instead of squeezing its neighbours to nothing:
every other panel in that column keeps at least the height it declares.

## Discovery is one board per asset class

Discovery carries tabs in the top bar, one per asset class: **Spot**,
**Stocks**, **Perps**, **On-chain**, **Predictions**, **Memecoins**, **NFTs**.
Each tab is a full workspace of its own. Rearrange the perps board and the
spot board has not moved, and each one remembers its own arrangement between
sessions.

Every class has one fixed colour, and it is the same colour its tab in the top
bar wears on the trade page (see [terminal tour](/docs/terminal-tour)). Gold is
spot, green is stocks, orange is perps, blue-violet is on-chain, sky blue is
event contracts, magenta is memecoins, cream is NFTs. Pick a tab here and the
pair you open from it wears the colour you clicked.

Every tab opens on a board built for what that class is actually shopped on,
and not one of them opens on an A-to-Z list of pairs.

**Spot** opens on what moved and why. The left column is the size and the mood
of the market: market pulse, Fear & Greed, and the sector tape. The movers take
the middle at full height, and your watchlist sits over the news on the right.
Clicking a sector in the tape narrows the movers to that sector rather than
navigating away, and a chip on the table says which
sector it is holding; click the chip to let all of them back in. Every pane on
this board works with no account connected. The full markets scanner is not on
it, since the list you want by name is a keystroke away in omni-search: add the
panel from **Panels**, or open the **Scanner** board from the workspaces menu,
and it follows the same sector selection.

**Stocks** is built around the calendar rather than the tape. The movers take
the left, the session state leads the middle over the earnings calendar, and the
macro releases sit over the news wire on the right. No sentiment gauge and no
heatmap here: both read a crypto index and would be quietly wrong above a list
of tickers.

**Perps** scans by cost of carry instead of by price. The funding matrix
takes the wide column, and beside it stand the funding extremes, open interest
and the basis monitor. A price scanner already exists on the
spot board, and repeating it here would have made the section the same page a
fifth time.

**On-chain** is chain first, then pool: a chain rail on the left, the pool map
in the middle over the flow chart, where each pool is placed by its volume and
the liquidity behind it, and the selected pool's detail on the right.

**Memecoins** is four columns, one per stage of a token's life: **New mints**
minted in the last few hours, **Graduating** climbing a bonding curve with
progress against the threshold that migrates them, **Graduated** already
trading on an AMM pool, and **Legendary** the large caps that outlived their
cycle. Equal widths, because which stage deserves your attention is your call.
Full details in [memecoins](/docs/memecoins).

**Predictions** swaps the pair scanner for the event board, since outcomes are
listed and resolved daily and never sit in a catalog of pairs. Categories on the
left narrow the board, over a list of what settles soonest. The right side
carries crypto's up and down windows over the biggest odds moves.

**NFTs** gives the rankings the wide column. The chain picker beside them is the
argument every other pane takes rather than a filter over one result set, since
NFT data is chain-scoped at the provider: picking Base re-asks for rankings,
movers, mints and the tape. Under it, floor movers, new collections and big
sales share one set of tabs, over the volume of the day. See
[NFT collections](/docs/nft-trading).

The markets scanner is on whatever board you add it to. It opens on that tab's
asset class and remembers its own filter per tab, so widening one board to
every market is a decision about that board alone.

Drag a tab to reorder it, or right-click one and move it left or right. If you
trade event contracts and nothing else, put Predictions first. The
**Workspaces** menu and **Browse Workspace Store** follow the open tab, so the
suggestions match the markets in front of you. A tab appears only while the
plugin that owns its board is installed, which makes uninstalling Pairlens
Predictions the way to remove predictions from Discovery entirely.

The same menu carries a few boards for looking around rather than for one class.
**All markets** puts what moved today on one page, whatever it is: coins, funding
rates, odds, memecoins about to graduate, and the news behind them. **My money**
adds up everything you hold, with your open positions and your limits for the day
next to it, and says how many different bets it all really is. On the Spot tab there are also **Scanner**, every market with filters,
**Market map**, every coin as a tile, **News**, a page to read with the economic
calendar beside it, and **Crypto Up/Down**.

## One pair layout per asset class

The pair page itself is a workspace too, and it is saved per asset class. Spot,
perpetuals, on-chain tokens, stocks, prediction markets, and NFT collections each
keep their own arrangement: rearrange the panels while charting a perp and your
spot layout has not moved.

Each class ships a default built for what it trades.

**Spot Execution** is the chart with the tape, positions and market data tabbed
below it, and a column that leads with the cross-venue ladder above the order
book and the ticket. The ladder goes first because the question right before
clicking is which venue fills this cheapest.

**Perps Terminal** keeps that skeleton and swaps the spot positions pane for
**Futures positions** with entry, mark and liquidation, beside a leverage-aware
ticket.

**DEX Terminal** drops the order book entirely, because pool-quoted depth is
synthetic. In its place: the chart over **Pool stats**, the on-chain tape
beside it, and the swap ticket above the aggregator **Route**, so the slippage
on the ticket has a cause you can read.

**Memecoin Terminal** is not the DEX board with a different name. A pool desk
reads reserves, fee tier and price impact; a memecoin desk reads market cap,
who is buying, and whether the deployer can still mint. So the chart sits over
the **On-chain trades** tape and **Buy / sell flow**, with **Token stats**,
**Token safety** and **Pool stats** in the middle column, and the swap ticket
over **Positions** on the right. **Memecoin Sniper** keeps the New and
Graduating columns on screen beside the chart, for working launches without
leaving the board.

**Equities Terminal** leads with the session clock, because extended hours
change what the ticket will accept rather than just a label on it. Level 1
quotes sit over the ticket and the symbol wire.

**Prediction Terminal** leads with the event header, since a prediction pair is
a question and the question belongs above the chart. The data strip opens on the
**Outcome ladder**, so every answer to that question is priced and one click
from the ticket before you have scrolled anywhere; What moved it, the tape and
your open contracts sit behind it as tabs. The right column carries the event
brief over the event browser.

**NFT Desk** puts the two-sided ladder right beside the floor chart, because on
an NFT market the ladder is the liquidity story:
a floor with two items behind it and a floor with two hundred are the same
number and completely different markets. Listings and offers sit under the
ladder, the ticket leads the right column over the collection and your items,
and the items grid shares the tabs under the chart with the sales and the trait
breakdown.

Beyond the default, each class carries its own boards in the same menu. They are
there for a way of trading, so pick the one that matches what you are about to
do:

| Class       | Boards beside Default                                                                                                                                                                                                                                                                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spot        | **Scalping**, with the order book from top to bottom. **Swing trading**, with the numbers and the news behind a coin, how much to buy over the ticket, and no book at all. **Order flow**, for where the big orders wait and who is hitting them, on up to eight exchanges at once. **Best price**, the same coin on every exchange. **News trading**, headlines first |
| Perps       | **Scalping**, with the next funding payment counting down above the chart. **Funding**, for a contract you mean to hold. **Liquidations**, with the map in place of the chart, and your margin and your limits next to it                                                                                                                                              |
| On-chain    | **Liquidity**, for the other side of the pool, with the manage panel beside it. **Cross-Chain**, for the same token priced on every chain, with the bridge beside it                                                                                                                                                                                                   |
| Memecoins   | **Sniper**, with the new coins on the left and the ticket on the right. **Memecoins and X**, with what people say about a coin next to its chart                                                                                                                                                                                                                       |
| Stocks      | **News and earnings**, for trading around the calendar. **Company**, the ticker read as a business rather than a price, with its insider filings under it                                                                                                                                                                                                              |
| Predictions | **Race**, for a field of a hundred rather than a handful: the outcome ladder gets the whole strip and the basket ticket sits beside it                                                                                                                                                                                                                                 |
| NFTs        | **Collector**, for picking a token rather than the floor: the items grid takes the wide column with the trait breakdown beside it, and the ticket still there                                                                                                                                                                                                          |

Four more work on almost any market. **Three timeframes** puts the day and four
hours beside the chart you draw on. **Two charts** and **Four charts** hold a
market each. **Chart only** is one chart and nothing else.

**Chart and X** is in the menu on spot, perps and stocks, and like **Memecoins
and X** only in the [desktop app](/docs/desktop-app). It puts X next to the
chart, opened on what you are trading, and it changes when you change the pair.
Swap the site for any other you like: [the Web panel](/docs/web-panel) says what
it can do. In a browser these two are left out of the
menu, because most sites refuse to open inside a browser tab.

The **Workspaces** menu follows the same rule as the defaults: on a prediction
market it suggests layouts built for prediction markets, not a spot execution
desk, and **Browse Workspace Store** opens the store already filtered to that
asset class.

## Layouts ship with the plugin that owns them

Those per-class layouts are not baked into the app. Each asset-class plugin
carries its own: the perps desk and the futures Discovery board come from
Pairlens Futures, the prediction desk and the event-market board from Pairlens
Predictions, the on-chain boards from Pairlens DEX, the stock boards from
Pairlens Equities, the collection boards from Pairlens NFTs. Disable or
uninstall one from the Plugins page and its
layouts leave the Workspace Store, the Workspaces menu, and Discovery (its
tab included) immediately. Enable it again and they come back.

Spot is the exception, and deliberately: its boards ship in Pairlens Core,
which cannot be uninstalled, so the Spot tab is always there and the terminal
always has a home to open on.

A layout you already saved keeps working either way. Only the ready-made
entries come and go with the plugin.

Third-party plugins ship workspaces the same way, through a `workspaces` block
in the manifest. See the [Plugin SDK](/docs/plugin-sdk) for the
declaration.

## Folders

Workspaces nest in folders, and folders nest in folders. Once you have a dozen
layouts, grouping them by asset class or by strategy is the difference between
a sidebar you scan and a sidebar you search.

Deleting a folder moves its workspaces to the root rather than deleting them.

## Variables

This is the feature that makes a workspace reusable rather than a snapshot.

A variable is a named binding that panels attach to instead of hard-coding a
pair. Four types:

| Type          | Binds                          |
| ------------- | ------------------------------ |
| **Pair**      | An instrument, with its market |
| **Timeframe** | A candle interval              |
| **String**    | Any text value                 |
| **Wallet**    | One of your connected accounts |

Declare `$main` as a pair variable, point three panels at it, and switching
`$main` switches all three at once. Declare `$compare` as a second pair
variable and you have a side-by-side comparison layout that works for any two
instruments you point it at.

The variables editor shows how many panels use each variable, so you know what
you are about to affect before you change one.

A panel can also hold an instrument of its own without a variable behind it.
That is what the chart's [symbol chip](/docs/chart-panel#symbol) writes, and
what the ready-made **Two charts** and **Four charts** boards arrive with: one
panel per instrument, changeable panel by panel. Its pane menu clears the pin and
hands the panel back to the page's pair.

Panels declare what they need. A chart needs an active pair; a trade ticket
needs a pair and a wallet. A panel whose requirement is unbound tells you what
to pick rather than rendering empty.

## Multiple windows

On desktop, **Open in new window** pulls a workspace into its own OS window.
Two monitors, two workspaces, one running app. State stays in sync across
windows, and one window is elected leader so notifications fire once.

## The Workspace Store

Rather than building from scratch, copy one. **Workspace Store** in the left
rail opens on a sentence you finish: "Show me desks for any trader who trades
anything on any screen, made by anyone". Change a word and the wall below
follows. Every card draws the real arrangement in the colour of what it trades,
and the plus on it copies the desk into your workspaces. Your copy is separate:
changing it never touches the original. A desk with a panel that needs the
desktop app says so on its card when you browse from a tab.

Rest the mouse on a card and it grows into the desk itself: the real panels,
small, with live prices in them. Point at one and it says what it does. The page
you get by opening the card shows the same desk larger. Both use an example,
such as BTC-USDT for spot, Apple for stocks or the busiest question for
predictions. It is there to be looked at: nothing in it can be pressed, no order
can leave it, and it changes none of your settings.

A panel that has nothing to show yet stays a drawing. That is a panel that waits
for an account, a key or the desktop app. Without a broker connected, the Apple
chart comes from the perpetual contract on the stock, which every visitor can
read.

Open a card to see who it is for, which screen it fits, and what it needs before
you take it:

**Ready to use.** Every plugin it uses is already installed.

**Some plugins disabled.** You have them, but turned off. Enable them from the
Plugins page.

**Needs extra plugins.** Some panels rely on plugins you do not have. You can
still add the workspace; those panels stay empty until you install them.

Templates also declare their security posture. Most panels come from bundled
plugins that already run with full access. If a template pulls in a plugin
requiring full access, you are asked to approve it explicitly before it is
activated, and told which plugin and why.

Templates come from three sources: **Pairlens** (bundled with the app or
shipped by one of its plugins), **Community** (shared by other traders), and
**Yours**.

## Sharing your own

Built something good? **Share to store** publishes a workspace as a template
others can browse and copy. Give it a name, a one-line hook, a description,
tags, what it trades and who it is for. A preview beside the form shows the card
the way the store will. Sharing needs a signed-in account at least 48 hours old,
which keeps throwaway spam accounts out of the store. A newer account is told
the date it can share from. You can remove a template from the store later, and
the copies people already made keep working.

The first time you share, you are asked what people should call you: a name or
nickname, shown under the desk. Your email is never shown. Change the name in
**Settings → Profile** and it changes on every desk you share too. Names that
read as Pairlens itself are refused.

Sharing publishes the layout, not your data. No credentials, no positions, no
chart history.

## What syncs

Your workspaces, their folders, layouts and variables are saved on this device.
Sign in with [cloud sync](/docs/settings#cloud-sync) on, and your other devices
have them too. The same goes for the boards you arranged on a pair page or on
Discovery.

**The newest change wins.** Every board and every workspace is compared by
itself, so what you do to one on the laptop never undoes another on the desktop.
Delete a workspace on one device and it is gone from the others.

**A new device takes the boards of your account.** If you had arranged boards of
your own there, a message tells you they were replaced, and **Undo** brings them
back.

**It takes a moment.** A change is sent two seconds after you make it. Another
device picks it up when it starts, when you change something on it, or when you
come back to it after five minutes or more. Without a connection your changes
wait on this device and go out once there is one.

Which tab is open stays with each device. So do your credentials, signed in or
not.

## Related

- [Panels](/docs/panels) for the full catalogue
- [Terminal tour](/docs/terminal-tour)
- [Plugins](/docs/plugins-for-traders) for adding new panels
