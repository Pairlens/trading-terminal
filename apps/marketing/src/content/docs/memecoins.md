---
title: Memecoins
searchTitle: Memecoins, bonding curves and graduation
description: What a bonding curve is, why graduation matters, and how to read a launchpad token before you buy it. Then the four-column Pairlens board, the preview that opens on every coin, the safety panel, and where the data comes from.
group: traders
parent: trading
order: 10
eyebrow: For traders
updated: 30 DEC 2026
readTime: 15 min read
---

## Before anything else

Memecoins are the most hostile market in this terminal. Most of them go to zero,
many are built to. Two specific mechanisms are worth naming, because they are how
people actually lose money here rather than merely being wrong:

**A rug pull.** The creator holds most of the supply, waits for buyers, and sells
everything at once. The chart goes vertical then straight to zero, in minutes.

**A honeypot.** The token's code lets you buy and quietly prevents you from
selling. You watch it go up and cannot get out.

The Token safety panel below exists to check for exactly these before you trade.
Read it every time. And size every memecoin position as money you have already
decided to lose, because there is no thesis that survives the creator minting
another billion tokens.

## What a launchpad actually does

Most Solana memecoins are created on a **launchpad**, which is a system that lets
anyone mint a token and start trading it immediately, with no liquidity provider
needed.

It works through a **bonding curve**: a formula that sets the price purely from
how much has been bought so far. The first buyer pays almost nothing, and each
subsequent buyer pays more than the last, automatically. No seller is required,
because the curve itself is the counterparty.

**Graduation** is what happens when enough has been paid in. The curve completes,
the money it collected becomes real liquidity, and the token migrates to an
ordinary [liquidity pool](/docs/dex-trading) where it trades like any other
on-chain asset. Only a small fraction of tokens ever get there.

That is why launchpad tokens get their own board, split by where they are in that
lifecycle. It is the one thing about them that is genuinely structural rather
than vibes.

## Why they are a separate class

Memecoins route through the same connectors and the same guarded order path as
any other on-chain token. What differs is what you read before trading.

A pool desk is about reserves, fee tier and price impact. A memecoin desk is
about market cap, who is buying, and whether the creator can still mint more
supply. So the class gets its own Discovery tab, its own trade board and its own
panels.

## The board

**Discovery → Memecoins** opens on four columns, one per stage of a token's life.
Equal widths on purpose: which stage deserves your attention is a decision about
your own risk tolerance, not one a layout should make for you.

The top three of Legendary get the room their size earns. The largest coin wears
a crown.

**New mints** is what was minted in the last six hours, newest first, with the
holder count beside the ticker. Rows appear within seconds of a token's first
trade, and the age column counts in seconds while that matters.

**Graduating** ranks everything currently climbing a curve by how close it is. The
row itself is the bar: its colour fills from left to right as the curve does, with
the percentage under the name. Tokens enter this column a third of the way up.
A coin is only listed while people trade it: at least ten holders and $100 traded in
the last hour. Without that rule the top of the column belongs to coins that one
wallet bought to 99% and left. They never graduate, and they never move.

**Graduated** is everything that completed a curve in the last seven days and now
trades on a real pool.

**Legendary** is the cross-chain long tail that outlived its cycle: DOGE, SHIB,
PEPE, BONK, WIF and the rest, ranked by market cap. Volume there carries a
multiple: `$310M · 1.4×` means the coin traded 1.4 times as much of itself today
as the median coin in the column. Volume alone cannot say that, because $310M is
enormous for a $500M coin and a quiet day for a $14B one. Past 3× it is marked.

**Every row leads with market cap, not price.** A price says nothing until you know
how many tokens there are: SHIB trades below a thousandth of a cent and is worth more
than a billion dollars. The price is one glance away in
[the preview](#look-inside-a-coin).

**Under the market cap is where it has been.** On Graduating and Graduated the line
covers the last hour, or the coin's whole life when it is younger than that. On
Legendary it covers the last 24 hours and stands beside the day's move. Green went
up, red went down, and grey moved less than 1%. A cliff at the end of a line is a
pool that somebody emptied, and that row reads `$0`.

A coin is on New mints for about a minute, which is too short to have a past, so
that column shows who is buying instead: the buy count on the left, the sell count
on the right, and between them a bar whose green-to-red boundary is the ratio. The
counts are there because 8 buys to 1 sell and 800 to 100 are the same ratio and very
different events. The arrow beside the market cap says whether the coin is above or
below its first price. Graduating and Graduated carry the same bar beside the holders
when the column is wide enough for it.

A token with no picture gets a coloured mark instead of a grey one. It is
generated from the token's own address, so it is the same mark on every device
and in every session, and it follows the theme rather than fighting it. On a
column where half the rows are anonymous, that is the difference between reading
tickers and recognising rows.

Resting the pointer on a row opens [a preview of that coin](#look-inside-a-coin).
Clicking it opens the token's chart and swap ticket.

## Look inside a coin

Rest the pointer on any row for a quarter of a second and the row opens into a
card beside its list. It answers the questions you would otherwise open five tabs
for, and it never covers the list you are reading.

From the top: the coin's picture, its market cap and its price, a small chart, the
moves that matter at that age, and the highest market cap the coin ever had.
Then what was traded in the last five minutes, split into bought and sold, with
the liquidity, the holders and the traders behind it. Then who holds the coin, who
made it, and whether another coin on the board carries the same ticker.

Move down the list and the card stays put while the coin inside it changes. You
can move the pointer onto the card too. The arrow keys walk the list, <kbd>C</kbd>
copies the address of the coin you are looking at, and <kbd>Esc</kbd> closes the
card.

**The list holds still while you read.** New tokens arrive every few seconds, and
a row that moves under the pointer is how you buy the wrong coin. While the pointer
is over a column its new rows wait, the column says how many, and they drop in when
you leave.

### The eight checks

The band in the middle of the card is a verdict. It names the worst thing it found
and counts the rest. Eight checks go into it, and each one has a limit you can hold
it to:

| Check               | Warns when                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------- |
| **Top 10**          | The ten largest wallets hold more than 30% of the supply                                            |
| **Creator**         | The wallet that made the coin holds more than 10%                                                   |
| **Insiders**        | Wallets that bought in the very first block, or were sent coins by one that did, hold more than 10% |
| **Snipers**         | Wallets that bought in the first three blocks hold more than 20%                                    |
| **Bundles**         | Wallets that bought together, in one bundle of transactions, hold more than 20%                     |
| **Creator history** | The creator made more than 20 coins and fewer than 5% of them graduated                             |
| **Mint and freeze** | The creator can still mint more supply or freeze a wallet                                           |
| **Liquidity**       | The pool holds less than 5% of the market cap, or it has been emptied                               |

Jupiter decides who counts as an insider, a sniper or a bundle. The limits are ours.

One warning is written in gold. Two or more fill the whole band. The shield on the
row says the same thing before you open anything: an outline for one warning, solid
gold for two or more.

**It never says a coin is safe.** The best answer it has is "No warnings", followed
by how many checks that rests on. None of these checks can see a creator who used
fifty fresh wallets.

**A question mark means nobody reported the number.** The feed leaves out what it
does not know, and it leaves out zeros as well, so the card cannot tell the two
apart and does not pretend to. With more than two checks missing it says "Not enough
to tell". With fewer than 25 holders it says "Too early to tell", because the ten
largest of twelve wallets hold everything on every coin there is.

**Do not add the shares up.** They overlap. A creator who sniped their own launch is
counted under Creator, Insiders and Snipers at once.

Legendary coins get a shorter card: seven days of price, where today's price sits
between the day's low and high, and how far the coin is below its highest price
ever. The ones on Solana carry the holder checks too. On Ethereum, Base and the
other chains our sources do not say who holds a coin, and neither does the card.

## Sorting and filtering

The line under a column's title is its order. Click it and pick what to sort by:
the token, the stage figure, market cap, or buys against sells. Pick the same one
again to flip it, and a third time to go back to the column's own ranking, which
is a real answer rather than an absence: "closest to graduating" cannot be
reproduced from any single field once a published curve and a reconstructed one
are mixed in the same list.

Buys against sells sorts by net trades, so descending is what is being bought and
ascending is what is being dumped. Total activity would rank a token being sold
off above one being accumulated, which is the opposite of what anyone sorting by
it is asking.

The funnel beside a column's title sets bounds on it: a market cap floor or ceiling,
a liquidity or holder minimum, a curve range on Graduating, a maximum age on New
Mints, a 24-hour volume floor on Legendary. Leave a field empty for no bound.
Rows the feed published no figure for do not pass a bound, because a token whose
market cap nobody published is not a token known to clear your floor.

Above the bounds sit three narrowings that are not numbers. **Keywords**, up to
five and comma separated, keep a row when any term appears in its ticker, name
or address, which is how you watch a narrative rather than a token. **Launchpads**
are chips built from whatever the loaded rows carry (pump.fun, letsbonk.fun and
so on), and nothing selected keeps them all. Two switches keep only rows with a
social link, and only rows whose deployer has revoked both mint and freeze
authority; an unknown audit fails that switch, for the same reason the safety
panel refuses to paint a green check on one.

Every row carries what the filters read. Outside Legendary, the shield beside the
holder count is the verdict of [the eight checks](#the-eight-checks): plain when they found nothing, gold when
they found something, and a question mark when there is not enough to tell.
The name follows the ticker, under them come the stage figure (age, curve, time
since migration or the day's move), the holders and the social links, and at the
right market cap over the line of where it has been.

The picture is the pitch on a memecoin, so the mark is larger here than
anywhere else in the terminal, and clicking it grows the mark out of its row
into the image at full size, with the token's address and links under it.
Closing shrinks it back into the row it came from, so you never lose track of
which of thirty rows you just opened.

A column filtered down to nothing says so, and offers to clear the bounds, rather
than showing you the same empty pane a quiet market would.

Sorting and filters are saved per column, and they follow your account when cloud
sync is on: set a floor on the laptop and the desktop app opens with it.

Legendary rows take an extra step to get there, because that column ranks _coins_
rather than contracts, and a ticker is no help: GIGACHAD is three different
tokens on three chains. Each row is resolved to a real contract through a proper
coin-to-contract mapping.

Most large memecoins list a contract on several chains, and all but one is
usually a bridged wrapper with almost no liquidity. BONK lists eight chains, PEPE
four. Pairlens picks the one where the token actually trades deepest, which is
the only rule that gets both right: BONK is Solana-native and SPX6900 is
Ethereum-native, so any fixed chain preference sends one of them to a wrapper.

A handful of rows do not link at all, and that is correct rather than missing.
DOGE has no contract on any chain. When every candidate measures zero liquidity,
Pairlens refuses to pick one instead of guessing.

## The trade board

Open a memecoin and you get **Memecoin Terminal** rather than the pool layout:
the chart over the on-chain tape, the token's dossier and audit beside it, and
the swap ticket at the right edge with your positions under it. Every pane on
the board is sized to what it holds, so the dossier draws its rows and hands
the rest of its column to the pool rather than to empty space.

**The chart opens in market cap**, like the rows you came from. **Price** above it
switches to the price of one coin, and on a narrow chart you find it under **MCap**.
A market cap is the price times today's supply, so on a coin that burned or minted a
lot since, the older part is an estimate. More in
[the chart](/docs/chart-panel#price-or-market-cap).

**Token stats** is the dossier. It leads with the four moves (5 minutes, 1 hour,
6 hours, 24 hours) as chips, then price, market cap, fully diluted value,
liquidity, 24-hour volume, holder count, age, the launchpad that minted it,
and curve progress.

Market cap uses circulating supply and fully diluted value uses total supply. For
most launchpad tokens the whole supply is circulating and the two agree. When
they do not, the gap is supply that has not hit the market yet, which is supply
that eventually can.

**Put the talk next to it.** In the desktop app, a [Web panel](/docs/web-panel)
beside the chart opens X on this coin's contract and ticker, its DexScreener page
or its pump.fun page, and moves on when you open the next coin.

Holder count, the launchpad and curve progress are Solana knowledge, and they
read as a dash on a token opened on Ethereum, Base, BSC, Arbitrum or Polygon.
That is most of the Legendary column. A curve is a launchpad's own mechanic, and
nobody publishes one for a coin that has been trading on Uniswap since 2021.

**Buy / sell flow** puts buys against sells over 5 minutes, 1 hour, 6 hours and
24 hours, each with the price move and the volume behind it. Counts are trades,
not traders, which matters here: one wallet can be a hundred trades. It shares
a tab with the **On-chain trades** tape under the chart: the strip is the four
windows, the tape is the last two hundred prints with the wallet behind each.

**Pool stats** sits under the audit and reads the pool the token migrated into:
reserves, fee tier and price impact at a probe size. While a token is still on
its curve there is no pool, and the pane says so rather than inventing one.

**Positions** sits under the ticket and shows what the wallet holds, the open
resting orders, and the fills the terminal journaled for it.

**Token safety** is the panel to read before an order:

- **Mint authority.** Revoked means the creator cannot create more supply. Not
  revoked means your holding can be diluted at will.
- **Freeze authority.** Revoked means they cannot freeze your account. Not
  revoked is the mechanism behind a honeypot.
- **Top holders.** The share of supply held by the largest wallets. Above 30% it
  turns red, because that is enough for one seller to end the market.
- **Deployer mints.** How many tokens this wallet has launched before, and how
  many graduated. A wallet on its four-thousandth mint is telling you something.

One rule about that panel: **Unknown is not safe.** When no source publishes an
audit, it says Unknown rather than showing a green check, because a green check
here reads as permission to size up. An Ethereum-style token has no mint or
freeze authority to revoke in the first place, so on those chains the panel
reports no audit rather than inventing a clean one.

**Memecoin Sniper** is a second layout for working launches: the New and
Graduating columns stay on screen beside the chart, the flow strip and the
ticket, so the two columns that decide the entry are still visible while the
order goes in.

**Memecoins and X** is the third, in the [desktop app](/docs/desktop-app): X
opens on the coin you are looking at, right beside its chart, and follows it when
you move to the next one. The ticket and the safety checks stay within reach.

## Where the data comes from

No Pairlens server is involved. Every request goes out from your own browser to a
keyless public API, so each user spends their own rate-limit budget rather than
competing for one server's.

**New, Graduating and Graduated** come from Jupiter, whose primary feed publishes
curve completion computed by the venue running the curve. If it stops answering,
the board falls back to Jupiter's public token API and reconstructs the
percentage from market cap and the curve's own formula. A reconstructed number is
marked with a tilde (`~96%`) so you always know which one you are reading.

**Legendary** comes from CoinGecko's meme-token category. Market cap comes from
there rather than from a DEX because DEX-reported market cap is unreliable at the
top end: measured live, one venue reported BONK's market cap as over a trillion
dollars.

**The chart** comes from Jupiter too, and this is the one source that has no
alternative. A token still on its bonding curve has no AMM pool yet, so the pool
data providers have nothing to look up: measured against three mints that were
minted within the hour, the pool provider returned no pool at all for every one
of them. Jupiter charts a token by its mint rather than by a pool, so the curve
is on screen from the first trade. Off the curve it also aggregates every pool
the token trades in, which is the number you want for a token rather than for a
particular pool, and it needs one request where a pool lookup needs two. On
chains other than Solana the chart still comes from the pool providers.

**The lines and the preview** need one more thing than the list already carries: the
bars of a coin, one request each. Pairlens asks for the coins you can see on
Graduating and Graduated, a few at once when the board opens and then one every four
seconds, and for any other coin when you rest on it. Until those bars arrive the line
is drawn from the 5 minute and 1 hour moves in the list, and every refresh adds a
point to it. Who holds the coin comes in the same Jupiter answer that fills the
columns. Legendary coins bring their seven
days of price from CoinGecko, and the ones on Solana get their holders from Jupiter
in a single request for the whole column.

**One token**, which is what the three trade-board panes read, comes from Jupiter
on Solana and from DexScreener everywhere else. The split is forced by the
board's own reach: Legendary rows open on whichever of six chains a coin trades
deepest on, and Jupiter is a Solana token API. DexScreener answers for every
chain the terminal routes. It sums liquidity, volume and the trade counts across
a token's pools and quotes price, market cap and the move from the deepest one,
and it publishes no holders and no audit, which is why those read as unknown
there. It is also Solana's backstop, for a mint Jupiter has never indexed.

The launchpads' own APIs are not usable from a browser at all, so a client-side
board cannot read them.

New, Graduating and Graduated are read together every 20 seconds, and Legendary every
five minutes. A request that gets no answer is given up after 20 seconds, so a lost
connection cannot stop the lists.

Every column caches its last answer locally, so re-opening the board paints
immediately and then refreshes, and a throttled feed leaves the previous list on
screen rather than emptying the column.

A genuinely cold board draws its own shape while it waits: real headers, real
labels, and a placeholder where each figure will land, so nothing moves when the
answer arrives. If it is still waiting after a few seconds you get a line saying
why, because the fix people reach for is a reload and a reload is the one thing
that makes it slower. It throws the paced queue away and starts from cold.

### Swapping the feed

The board reads its data through a plugin capability rather than a hardcoded
fetch. The bundled feed serves it keylessly. Any plugin declaring the same
capability at a higher priority serves the same rows instead, with no panel
changing. That is the upgrade path if you want a paid feed behind the board.

## Trading one

Memecoin orders take the identical path as any other on-chain swap: the same
connector, the same wallet, the same risk guardrails, the same confirmation. See
[DEX and wallets](/docs/dex-trading) for the wallet setup and for the execution
presets, which are where slippage, the priority fee, the validator tip and the
MEV lane live. A memecoin ticket opens on the **Fast** slot: 20% slippage, a high
priority fee and the private lane with a tip, because a token minutes old is
what the public lane at 1% fails on.

### Quick buy

Every Solana row on the board ends in a bolt. Press and hold it (or click once,
if that is the gesture you chose in Settings → Risk management) and the column's amount of
SOL buys that token through the active execution preset, without opening the
chart or the ticket. The amount is the number in the column's header; click it
to change it, per column, so a fresh mint and a graduated pool can be sized
differently. A quick buy is the ordinary guarded order: the risk limits, the
vault gate and the identity check apply exactly as on the ticket. Without a
Solana wallet on the device the bolt says so and points at Accounts.

**A memecoin's identity is its chain and mint address, never its ticker.** Six
tokens on the board can be called TIMBOTHY and be six different mints. The
address is what everything pins.

## Turning it off

Memecoins are a plugin family. Uninstalling **Pairlens Memecoins** removes the
Discovery tab, the workspaces and the panels; uninstalling **Memecoin Feed**
removes the data. A deployment can drop the whole class at build time. See
[plugins](/docs/plugins-for-traders).
