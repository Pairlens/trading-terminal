---
title: The chart
searchTitle: How to read a candlestick chart
description: 'How to read a candle, what a timeframe really changes, and everything the Pairlens chart panel does: 16 chart types, an axis in prices, market cap or percent, a log scale, bar replay, symbol comparison, screenshots and CSV export.'
group: traders
order: 1
eyebrow: For traders
updated: 30 DEC 2026
readTime: 11 min read
---

## How to read a candle

A price chart draws time across the bottom and price up the side. Each mark on
it covers one slice of time, and the standard mark is a **candle**, which packs
four numbers into one shape:

```
        │  ← the highest price reached in this slice
      ┌─┴─┐
      │   │  ← the body: from the opening price to the closing price
      └─┬─┘
        │  ← the lowest price reached
```

Green (or hollow) means it closed higher than it opened. Red means it closed
lower. The body shows where most of the action settled; the thin wicks show how
far price got pushed before coming back.

That last part is the reason candles beat a plain line. A long upper wick means
buyers pushed price up and got rejected. A line chart would just show you the
close and hide the whole fight.

## What a timeframe changes

Pick 1m and each candle covers one minute. Pick 1D and each covers a day. Same
market, same data, completely different picture.

There is no correct timeframe. There is only the one that matches how long you
intend to hold. If you plan to be out by lunch, a daily chart tells you almost
nothing about today. If you plan to hold for months, a 1-minute chart is noise
that will talk you out of a good position.

Most traders keep two open: a slower one for direction, a faster one for timing.

## The toolbar

### Symbol

With one chart on the board there is nothing to pick here: the chart shows the
market in the top bar, and pressing that tab moves everything, book and ticket
included.

Add a second chart and each one starts its toolbar with a chip that names what it
is showing. The list behind it opens by itself on a chart you just added: type a
coin and press <kbd>Enter</kbd>. Later, clicking the chip points **this chart**
somewhere else, leaving the rest of the board where it is. A chart holding its own symbol is badged **Pinned**, so on
a four-chart board you can see at a glance which panels still follow the top bar.
**Follow the board** at the bottom of the picker hands one back.

### Timeframes

Eleven of them, ten with a single-key shortcut. The common ones sit in the
toolbar, and the arrow beside them opens the rest. Press the digit anywhere in the
app and the active chart switches.

| Key | Timeframe | Key | Timeframe |
| --- | --------- | --- | --------- |
| 1   | 1m        | 6   | 2h        |
| 2   | 5m        | 7   | 4h        |
| 3   | 15m       | 8   | 1D        |
| 4   | 30m       | 9   | 1W        |
| 5   | 1h        | 0   | 3D        |

Monthly is in the menu without a shortcut.

**Not every exchange offers every interval.** Kalshi has three, Polymarket four,
and each futures exchange publishes its own list. The picker shows only what is
actually available.

Your choice is remembered rather than overwritten. Point a chart pinned to 15m
at an exchange that does not have it and you get the nearest shorter interval,
because a finer bar still covers the window you asked for. Go back to an
exchange with 15m and you are on 15m again.

### Chart types

Sixteen, all drawn on the GPU so they stay smooth with a year of history loaded.

**Candle family.** Candles, Heikin-Ashi, Hollow Candles, Bar, High-Low.

**Line family.** Line, Step Line, Area, HLC Area, Baseline.

**Bar family.** Histogram, Column.

**Alternative.** Renko, Line Break, Kagi, Point and Figure.

**Look before you pick.** Rest the pointer on a type and your own chart is drawn
that way behind the menu, at the same zoom. Move on to compare, click to keep
one, or press Esc to go back to the one you had. The arrow keys do the same, and
Enter keeps it.

Start with candles. **Heikin-Ashi** is worth knowing about too: it averages
neighbouring candles to smooth out the chop, which makes a trend easier to see
and a reversal harder to catch early. The four alternative types drop the fixed
time axis entirely and draw a new mark only when price moves a set amount, which
filters noise out of a trend at the cost of knowing when anything happened.

**Prediction markets open on Step Line.** A contract's price is a probability
that trades in occasional jumps, so candles come out as a row of tiny ticks with
nothing between them, which looks like a flat market when the market is only
quiet. See [prediction markets](/docs/prediction-markets).

### Crosshair

**Free** follows your pointer. **Magnet** snaps to the nearest high,
low, open or close, which is what you want when you are drawing a level off a
wick and want it exactly on the wick. **Hidden** removes it for a clean
screenshot.

On a phone there is no pointer, so you touch and hold the chart and a crosshair
appears under your finger. See
[the mobile terminal](/docs/mobile-terminal#the-chart).

### What the price axis shows

The numbers at the side of a chart can answer different questions. The buttons in
the toolbar say which one they answer now, and the one that is lit is the one on the
axis:

| Button         | What the axis says                                       |
| -------------- | -------------------------------------------------------- |
| **Price**      | What one coin, share or contract costs                   |
| **Market cap** | What all of them are worth together                      |
| **%**          | How far the price moved since the first candle on screen |

The arrow beside them opens the rest: **Indexed to 100**, where the first candle on
screen counts as 100 (the arrow then says **100**), and **Invert scale**. Each line
of that menu shows what the axis would say at the last price, so you see an answer
before you pick it. A right click on the axis opens the same menu.

On a narrow chart there is one button. It is named after what the axis shows, so
**Price** can read **MCap** or **%**, and it opens the menu.

**Percentages move with you.** They are counted from the first candle on screen, so
the numbers change when you scroll or zoom. **Price** brings the prices back.

**Invert scale** flips the axis upside down. Traders use it to check whether a
setup still looks convincing from the other side of the trade, which is a
surprisingly effective way to catch your own bias.

### Price or market cap

**Market cap** puts the size of the coin on the axis instead of its price.

A price only means something next to a supply. PEPE at 0.00000374 says nothing.
PEPE at $1.55B says how it stands beside every other coin. **A memecoin opens
this way** on its own page, everything else opens in price, and your choice is
remembered per kind of market.

The candles do not change, because market cap is the price times one number. What
changes is every value the chart writes: the axis, the bar under your pointer,
the indicators on the price, alert lines, the prices in your drawings, and the
measurement you get with <kbd>Shift</kbd> and a drag. The big price above the chart and your orders stay
in price, and alerts still wait for a price. The right-click menu shows both.

**It uses today's supply for the whole chart.** On a coin that minted, unlocked or
burned a lot of its supply, values from last year are an estimate.

You get the button wherever the supply is known: the largest coins, on spot and on
perps, tokens on a chain, and US stocks with one kind of share. Alphabet, Meta and
Berkshire have several, so they stay in price. So do prediction markets and NFTs,
and pairs quoted in another coin, like ETH-BTC.

### Log scale

**Log** is a button of its own, because it is a different question: not what the axis
says, but how it is spaced. It works on prices and on market caps.

**Use it on anything with a long history.** On an even scale, a move from $1 to $2
(a doubling) looks like a tiny wiggle next to a move from $60,000 to $61,000 (under
2%). A log scale fixes that: the same percentage move is the same distance anywhere
on the chart, so a trendline drawn across years actually means something.

Percentages are evenly spaced, so **Log** goes out while **%** is on. It is not
forgotten: press **Price** or **Market cap** and the log scale is there again.
Pressing **Log** over percentages brings the prices back with it.

Indicators on the price and your drawings follow the scale you pick, and so do
overlays you write yourself in [Python](/docs/custom-python-indicators).

### Bid and ask lines

Toggle **Bid/Ask** to draw the live best buy and sell prices across the chart.
On a thin market the gap between them is what a market order will actually cost
you, and seeing it drawn to scale changes how you size. See
[the order book](/docs/order-book).

### Screenshots

The camera menu gives you **Copy image** and **Download image**. On desktop the
file lands in a real folder and the toast tells you which. Everything on screen
comes with it, drawings and indicators included.

### Export data

The spreadsheet button saves the chart's bars as a CSV. Take **Visible bars** or
**All loaded bars**, and choose how timestamps are written.

One row per bar with time, open, high, low, close and volume. Indicators on your
chart come along as extra columns, one per line they draw, so a MACD arrives as
three. Bars from before an indicator had enough history to compute leave the cell
empty rather than borrowing the next value, which keeps a spreadsheet honest.

### Fullscreen

Expands the chart over the whole workspace. <kbd>Esc</kbd> leaves, one step at a
time: with an indicator's settings or the picker open, the first press closes
that and the chart stays full screen. If you are not in fullscreen,
<kbd>Esc</kbd> drops the active drawing tool instead.

## Zoom and pan

The chart moves the way TradingView's does, and the numbers underneath are the
same: one mouse-wheel notch is a 10% zoom step, a trackpad tick is a fraction
of a notch in proportion to how far your fingers moved, and the bar under your
cursor stays under your cursor while you zoom. Zoom in eight notches and out
eight and you are back on exactly the view you left.

**Scroll** to zoom the time axis about the cursor. A burst of notches glides
into one motion that speeds up and settles instead of jumping a step per
notch.

**Swipe sideways** on a trackpad, or hold <kbd>Shift</kbd> and scroll, to pan.
**Drag** the chart to pan too; let go while moving and it coasts to a stop.

There is room on the right as well. Pan past the last candle, until two are left
in view, and the time axis shows the days to come. That is where a
[drawing](/docs/drawing-tools#ahead-of-the-last-candle) says when and not only
how high. New candles leave you where you are, unless the latest one is on
screen: then the chart moves along with it.

**Pinch** on a trackpad to zoom the time axis about your fingers. Pinch and
pan are the same gesture on the phone: see the
[mobile terminal](/docs/mobile-terminal).

**Drag the time axis** to zoom anchored at the right edge: left zooms out,
right zooms in. **Double-click the time axis** to reset to the default view at
the latest bar.

**Scroll over the price axis**, or hold <kbd>Alt</kbd> (<kbd>Option</kbd> on a
Mac) while scrolling anywhere, to zoom the price axis about the price under the
cursor. **Drag the price axis** to stretch it. Either one takes the price scale
off auto until you **double-click the price axis** or press <kbd>F</kbd>.

You can zoom down to five bars and out until a bar is half a pixel wide.
Panning past the oldest bar loads more history.

## Bar replay

This is the single best practice tool in the terminal, and almost nobody finds
it.

Replay hides the future and steps historical bars forward one at a time. You see
exactly what you would have seen live, make your decision, then advance the bar
and find out if you were right. Pan left first to load deeper history, then open
**Replay** and use play, pause and next bar.

Indicators recompute as replay advances, so an EMA crossover looks the way it
looked at the time rather than the way hindsight paints it. If you want to know
whether a setup works, this is how you find out without paying for the lesson.

## Compare symbols

**Compare** in the chart's toolbar opens a list beside the chart. The chart
stays in view and makes room for it.

Point at a pair and its line is drawn before you decide. Click to keep it, click
it again to take it off. The list stays open, so three pairs are three clicks.
Without a mouse, the arrow keys move through the list and <kbd>Enter</kbd> adds.

It opens with the same coin as a perpetual (or as spot, if you are on the
perpetual), then the pairs you looked at last, then the popular ones. **Spot**,
**Perps** and **Stocks** each list everything of that kind. On a prediction, the
other answers to the same question come first. Pairlens uses the exchange you are
on whenever it lists the pair, and names the exchange when it is another one.
Stocks need a connected [Alpaca](/docs/equities) account for their prices.

When you are done, the **×** on the Compare button takes every pair off at once
and the candles are back. **Clear all** in the panel does the same, and so does
the one under the names on a phone. **Undo** in the message brings them back, in
the same colours.

Every line has a colour, and its name stands at the end of it on the chart. The
panel shows how far each one moved over the time on screen, and the numbers
follow when you zoom, pan or point at a candle. Below them you pick how the
lines are drawn together:

**Percent.** Every line starts from its first candle in view, and the axis says
how far it moved since. This is the right choice for "which of these outran the
other", and the one you want almost always.

**Price.** Raw prices on one axis. Only readable when the pairs trade in a
similar range. The axis belongs to all of them, so there is no market cap here.

**Separate.** Each line keeps its own scale. Good for pairing an asset against
something on a completely different order of magnitude. The axis belongs to the
pair the chart is about.

The buttons above the chart know about it. While the lines are in percent **%** is
lit, and pressing **Price** goes to Separate, or to Price when that is what you used
last.

A prediction contract starts on Separate, because a contract priced at 47¢ next
to Bitcoin at 64,000 would otherwise be a flat line along the bottom.

## Right-click menu

The fast path to what you do most:

- Add indicator
- Horizontal line at the clicked price
- Trend line, ray, arrow, Fibonacci retracement, and
  [all the other tools](/docs/drawing-tools) in the toolbar on the left
- Add alert at the clicked price, which creates a real
  [notification rule](/docs/alerts-notifications) with the level filled in
- Fit content, scroll to latest
- Delete drawing, when you right-clicked one

On the prices at the side it is another menu:
[what the axis shows](#what-the-price-axis-shows).

## What is remembered

Chart state is saved per pair: chart type, timeframe, indicators and their
settings, and your drawings. Reopen a pair next week and it looks the way
you left it. Local by default, synced across devices when you are signed in.

Three things are saved per market type instead of per pair: chart type, compare
mode, and price or market cap. So candles on Bitcoin and a step line on an
election contract hold at the same time, and choosing Line on a stock does not
turn your crypto charts into lines.

Percentages and the log scale hold for all your charts. Several charts on one board
each keep their own.

## Multiple charts

Add as many chart panels as you like, on a pair page or on a
[workspace of your own](/docs/workspaces#several-charts-one-board). Each keeps
its own symbol, exchange, timeframe, type and indicators. A new one starts on
the timeframe of the chart you used last, so two coins are comparable from the
first look.

**Two charts** and **Four charts** in the Workspaces menu are the ready-made
versions. The first panel follows the pair you were already on, the rest arrive
with their own, and every one is changeable from its symbol chip.

**Three timeframes** is the other way round: one market on the day, on four hours
and on the timeframe you work in. All three follow the pair when you change it.

Keyboard shortcuts go to the chart you last pointed at, so digits and tool
chords land where you expect.

## Related

- [Drawing tools](/docs/drawing-tools)
- [Indicators](/docs/chart-indicators)
- [Reading the market](/docs/market-data) for the book, tape and depth panels
- [Keyboard shortcuts](/docs/keyboard-shortcuts)
