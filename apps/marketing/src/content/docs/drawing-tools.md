---
title: Drawing tools
searchTitle: Chart drawing tools and shortcuts
description: Why traders draw on charts, which five tools carry most of the weight, and how all 45 work, from placing points and choosing what lies behind the candles to alerts on a line and filling the order ticket.
group: traders
parent: chart-panel
order: 1
eyebrow: For traders
updated: 29 DEC 2026
readTime: 11 min read
---

## Why draw on a chart

Markets have memory. A price where buyers stepped in last month tends to matter
again, because the people who missed it the first time are waiting there, and
the people who bought there are watching their entry.

Drawing is how you mark those places so you notice when price returns. A
horizontal line under a price that has bounced three times is not magic, it is a
note to yourself that says "something happened here, pay attention if we come
back".

Two ideas cover most of it:

**Support** is a price level where buying has repeatedly appeared, stopping a
fall. **Resistance** is the same thing above, where selling has repeatedly
appeared. Cross one convincingly and it often becomes the other, because the
crowd that defended it has now given up.

You do not need to believe in complicated chart patterns to get value from this.
Mark where price actually turned, and you will find out fairly quickly whether
the market agrees with you.

## Five tools worth learning first

**Horizontal line.** Support and resistance. This is the workhorse and it will
be 80% of your drawing.

**Trend line.** Connects a run of rising lows or falling highs. Same idea as a
horizontal level, tilted.

**Long position and short position.** Click your entry, click your target, and
the stop is there as well: green where the move helps you, red where it hurts,
and how much you can win for what you can lose. Drag any of the three and the
numbers follow. Use this before every trade, because it makes you name a target
and a stop before you have any money on the line. Then it can
[fill the order ticket](#fill-the-ticket) for you.

**Measure.** From one point to another: the move in price and percent, and how
much time it took. It is there for a look and goes once you click somewhere else.
To keep one, use **Date and price range**.

For a quick reading you do not need the tool at all. Hold <kbd>Shift</kbd> and
drag across the chart: you get the move in price and percent, the number of bars
and the time between them. Let go and it is gone. Nothing is saved and nothing
lands on undo. It works whenever no drawing tool is in your hand, and
<kbd>Esc</kbd> drops it while you drag.

**Fibonacci retracement.** From where a move began to where it ended, it draws
horizontal levels at 38.2%, 50% and 61.8% of the way back. Plenty of traders
watch those levels, which is a large part of why they sometimes work.

## The toolbar

Eight families stand down the left edge of the chart, and each shows the tool you
used last. Press it and you have that tool. Rest on it and the whole family comes
out, one small picture for each tool.

**Point at a tool and it is drawn on your own candles**, faintly, before you pick
anything. A line at the bottom of the tray says how many clicks it takes.

[See each of them drawn on a chart](/charts/drawing-tools), and try it there.

**Lines (9).** Trend line, ray, extended line, info line, trend angle, horizontal
line, horizontal ray, vertical line, cross line.

**Channels (3).** Parallel channel, pitchfork, Fibonacci channel.

**Fibonacci and Gann (6).** Retracement, extension, time zones, wedge, Gann fan,
Gann box.

**Patterns (5).** ABCD, XABCD, head and shoulders, triangle, Elliott wave.

**Shapes (10).** Rectangle, rotated rectangle, circle, ellipse, triangle, diamond,
star, hexagon, arc, polyline.

**Notes (5).** Text, callout, arrow, brush, highlighter.

**Plan a trade (4).** Long position, short position, forecast, anchored VWAP.

**Measure (3).** Measure, date range, date and price range.

Press the star on a tool in the tray and it gets a place of its own at the top of
the toolbar.

## Placing a drawing

Every tool works the same way: **click for each point.** The drawing is there on
the way to the next one, so you see where it will be before you commit. A small
note beside the pointer says which point it is, and which price the magnet has
caught. Prefer to press, drag and let go? That still draws anything with two
points in one move.

| While you draw                                 | What it does                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------ |
| <kbd>Shift</kbd>                               | Keeps the line straight: level, upright or halfway between the two |
| <kbd>Alt</kbd>                                 | Lets go of the magnet for as long as you hold it                   |
| <kbd>Backspace</kbd>                           | Takes the last point back                                          |
| <kbd>Enter</kbd>, or a click on the last point | Ends a polyline or an Elliott wave                                 |
| <kbd>Esc</kbd>                                 | Drops the drawing you are on, then the tool                        |

The brush and the highlighter are the exception. You press and draw, and the
magnet stays out of it.

**Notes are typed on the chart**, where they will stand. Click, type, and press
<kbd>Enter</kbd>. A callout takes two clicks first: the spot it is about, and the
place for the words.

### One drawing, or many

After a drawing you are back on the pointer. Laying down six levels? Press the
**pin** near the bottom of the toolbar, or press the tool a second time, and it
stays in your hand until <kbd>Esc</kbd>. Your choice is remembered.

## Magnet

With the **magnet** on, your points land on the nearest open, high, low or close.
It is the difference between a support line sitting exactly on three wicks and one
sitting nearly on three wicks, which matters when you are going to place an order
against it.

## The bar beside a drawing

Click a drawing and a small bar opens next to it, never on top of it: colour, line
width, line style, and what only that kind has. A trend line has how far it goes
on: to its second point, on to the right, or both ways. A Fibonacci has its
levels, which you switch on and off one by one. A level, a vertical line or
a box can have a **name**, written on the chart where you can read it.

The rest is the same for all of them: duplicate, lock and delete. A locked drawing
stops responding to the pointer, which is what you want once a level is final and
you are drawing busily around it.

Style choices carry forward. Make one trend line thick and dashed and the next
comes out the same way. Each tool remembers its own, so your Fibonacci settings do
not follow your trend lines. Until you change something, the colour says what a
drawing is: yellow for lines and shapes, orange for channels, blue for Fibonacci
and Gann, magenta for patterns, cream for notes and measuring. Green and red are
kept for money.

## Tell me when the price gets here

Select a horizontal line, a horizontal ray, a trend line, a ray, an extended line,
a channel or a Fibonacci and press the **bell**. You hear when the price gets
there, and a small bell on the line shows that somebody is watching.

The alert goes where the line goes. Move the line and the alert moves with it.
Delete the line and the alert goes too, and <kbd>⌘Z</kbd> brings back both. A
slanted line is watched at the price it has at that moment, and a Fibonacci or a
channel at every one of its lines.

On stocks only level lines have a bell. The market closes at night, so nobody can
say what a slanted line is worth by the clock. Like every alert, it needs Pairlens
open to ring. See [alerts](/docs/alerts-notifications).

## Fill the ticket

A long position is a plan with an entry, a target and a stop. Press **Fill the
ticket** in its bar and all three land in the [order ticket](/docs/place-an-order#take-profit-and-stop-loss)
as a buy with a take profit and a stop loss. An entry at the current price becomes
a market order, any other becomes a limit order.

**It fills in the fields and nothing else.** You still choose the amount, and you
still hold the button.

The button is there where the exchange you are on can take a stop loss. A short
position has it on [perps](/docs/cex-futures) only, because on spot there is
nothing to sell short.

## The list, and what lies in front

The button with the layers opens a list of everything on this chart, the drawing in
front at the top. Point at a row and its drawing lights up on the chart. Click it
and the chart goes there. Each row can be locked, hidden or deleted.

**Drag a row to change what covers what**, the way you would with layers in a
drawing app. The candles are a row too. Drop something below **Candles** and its
lines and colour lie behind them, while its words and prices stay readable in
front.

From the keyboard, with a drawing selected:

| Keys                                             | What it does                             |
| ------------------------------------------------ | ---------------------------------------- |
| <kbd>]</kbd> and <kbd>[</kbd>                    | All the way to the front, or to the back |
| <kbd>Alt</kbd> with <kbd>↑</kbd> or <kbd>↓</kbd> | One step forward, or one back            |
| <kbd>H</kbd>                                     | Hide it                                  |
| <kbd>L</kbd>                                     | Lock or unlock it                        |

**Hide all** clears your view without losing anything. **Clear all** removes every
drawing, and the message that follows has an **Undo**. Indicators are not touched:
they have a **Clear all** of their own in the
[indicators panel](/docs/chart-indicators#managing-what-is-on-the-chart).

## When the assistant draws

Ask for the levels on a chart and the [assistant](/docs/ai-copilot) draws them in
front of you. Its small bubble comes over to the chart and pulls each line with its
tail, so you see what is new and who put it there. The list says **By the
assistant** on those rows. They are ordinary drawings otherwise: move them, restyle
them, delete them.

If your system asks for less motion, they are simply there.

## Shortcuts

Fifteen tools have a chord. Hold <kbd>Alt</kbd> (<kbd>Option</kbd> on macOS) and
press:

| Chord            | Tool            | Chord            | Tool       |
| ---------------- | --------------- | ---------------- | ---------- |
| <kbd>Alt</kbd>+T | Trend line      | <kbd>Alt</kbd>+I | Info line  |
| <kbd>Alt</kbd>+Y | Ray             | <kbd>Alt</kbd>+A | Arrow      |
| <kbd>Alt</kbd>+E | Extended line   | <kbd>Alt</kbd>+X | Text       |
| <kbd>Alt</kbd>+H | Horizontal line | <kbd>Alt</kbd>+R | Rectangle  |
| <kbd>Alt</kbd>+V | Vertical line   | <kbd>Alt</kbd>+F | Fibonacci  |
| <kbd>Alt</kbd>+C | Cross line      | <kbd>Alt</kbd>+M | Measure    |
| <kbd>Alt</kbd>+L | Long position   | <kbd>Alt</kbd>+D | Date range |
| <kbd>Alt</kbd>+S | Short position  |                  |            |

Editing:

| Chord                                     | Action                         |
| ----------------------------------------- | ------------------------------ |
| <kbd>⌘Z</kbd>                             | Undo                           |
| <kbd>⇧⌘Z</kbd>                            | Redo                           |
| <kbd>Delete</kbd> or <kbd>Backspace</kbd> | Delete the selected drawing    |
| <kbd>Esc</kbd>                            | Put the tool in your hand away |

Shortcuts go to the chart you last pointed at, so they work even when focus is
somewhere else in the app.

## Ahead of the last candle

The empty space on the right has dates too. A trend line can end next week, a
target can sit on the day you expect it, and **Forecast** and **Long position**
have room to say how long you give the trade. Drag the chart to the left to make
more of that space: it goes on until two candles are left in view.

The dates follow the market. Crypto goes on through the weekend. For a stock the
candle after Friday's close is Monday's open, so a line you draw across a weekend
keeps its angle when Monday comes.

## On the phone

All 45 tools are there, with a [target you move instead of your
fingertip](/docs/mobile-terminal#the-chart), the same list, the same colours and
the same bell. What you draw on one is on the other.

## Persistence

Drawings are saved per pair alongside the rest of your chart state. Close the
app, come back next week, and your levels are where you left them. Local by
default, synced across devices when you are signed in, which is why a level you
drew on your phone is on your laptop, in the same order. Draw on the same pair on
both and you keep the drawings of both. Delete one and it is gone from the other
device too.

## Custom shapes

Plugins can contribute drawing tools the built-in set does not cover. See
[Fast Financial Charts](/docs/charts).
