---
title: Build a workflow
searchTitle: Bracket orders with stop and take-profit
description: Bracket orders, explained and then built. Wire an entry, a take-profit, a stop-loss and conditional branches into one reusable chain you fire from the order ticket.
group: traders
parent: automation
order: 1
eyebrow: For traders
updated: 29 DEC 2026
readTime: 7 min read
---

## The problem this solves

You buy something at $100, intending to take profit at $110 and cut the loss at
$95. Then the market moves, and you are deciding in the moment rather than
sticking to the plan. That is where most discipline is lost.

A **bracket order** fixes it by deciding both exits at the same moment you
decide the entry. One action places the buy and arms a take-profit above and a
stop-loss below. The exchange watches both prices for you. On Binance, Coinbase
and OKX spot the two are one order, so when one fills the exchange cancels the
other. Elsewhere, cancel the one that is left yourself: Pairlens does not do that
yet.

In Pairlens you build that once as a **workflow**, then fire it from the order
ticket on any pair. Open **Workflows** in the left nav and start from one of the
four plans (bracket the fill, scale out in three, ladder the entry, cut it if it
stalls), or from a blank canvas: press a step in the palette, or drag it where you
want it. It arrives already connected, under the step you have selected. With
nothing selected, an exit goes under the order that opens the trade. Every step
carries its own controls, so a size, a price or a wait is set right
there on the graph.

Workflows go further than a plain bracket when you need it: scale out in
tranches, wait for a condition before adding, branch on whether something
filled. But if you only ever use them for entry plus stop plus target, that
alone is worth the ten minutes.

## Describe it instead

The assistant that writes Python indicators and deploys bots wires steps here
too. Open it from **Build with AI** above the workflow list, or from its bubble
on any page. "Buy at market, take profit at +5% and stop out at -3%" gets you the
graph, laid out and connected, in one message. It reads the installed step palette
first, so it uses the steps this terminal actually has rather than inventing one,
and it reads the validator back: a missing trigger or a dangling edge is its
problem to fix before it answers.

What it cannot do is commit. Everything it writes lands as pending changes on
the canvas, exactly as if you had dragged the steps in yourself, and the commit
bar is still where a workflow becomes real. Ask it to change the plan and it
rewrites the graph; the diff shows you what moved.

The empty page leads with the same offer, one sentence and three starting
points. When a request is really an alert (something that fires on its own
rather than when you run it), it says so and builds it on
[Notifications](/docs/alerts-notifications) instead, without restarting the
conversation.

## The plan, on the price

Next to the canvas the same workflow is drawn a second time, on a chart. Left of
the middle is what the market did in the last hours, right of it is what your plan
does once you run it: where it buys, where it takes profit, where it stops out,
what it adds on the way down. Drag a level there and the number on the canvas
follows, and the other way round.

It also reads the plan back to you in money: what you make if every take profit
fills, what you lose if the stop is hit, and how much you risk for each dollar you
could make, before fees. If nothing opens the trade before its exits, it says so,
with a button that adds the market order. And if nothing would close the trade when
the price goes against you, it offers the missing stop loss the same way.

A plan without a price in it has nothing to put on a chart, so it is drawn in time
instead: what happens after fifteen minutes, and what happens then.

## The step palette

### Trigger

**Order Input.** Every workflow starts here. It carries what you set in the
ticket (side, size and pair) to the steps after it. It does not place an order
itself, so the first step after it is usually the market order that opens the
trade.

### Orders

**Market Order.** Fires immediately. Side can inherit from the trigger, invert
it (which is how an exit is expressed), or be pinned to buy or sell. Size is
either a percentage of the ticket's amount or a fixed amount of the coin.

**Limit Order.** Same side and size options, plus a price mode: a fixed price,
a percentage offset from current price, or an absolute offset from current
price. Offsets are what make a workflow reusable across price levels. If you
typed the amount in dollars, it becomes coins at the limit price.

**Take Profit.** Goes to the exchange right after the market order before it.
Trigger on a percentage gain or an absolute price level, close all or part of
what that order sent with the **Close %** slider, and sell at market when it
fires. On a short, the gain is below the entry.

**Stop Loss.** The mirror image: trigger on a percentage loss or a price level,
close all or part, at market.

Both need a market order before them. A limit order is not enough, because it
may not have filled when the exits go out. A plan without one can't be saved,
and the ticket won't run it.

Take Profit and Stop Loss use exchange-native trigger orders where the venue
provides them, so the order rests at the exchange and survives Pairlens being
closed. On a venue with no trigger-order support, a take-profit rests as a plain
limit order at the target, which is what an on-chain venue like Jupiter or
KyberSwap offers, and a stop-loss is refused rather than faked. A resting limit
below the market would fill instantly, which is the opposite of a stop.

Coinbase has no stop at market: every stop there carries a limit price. Pairlens
sets it 5% past your stop, so it fills in all but the fastest crash, and if the
market jumps further than that the order waits at its limit. The ticket says so
before you run the plan. A take profit there is a limit order at your target.

Gate doesn't keep a waiting order forever. Pairlens asks it for 30 days, and for
7 or 1 if Gate refuses that long. After that Gate cancels the order, and the
position is left without an exit.

Workflows run from a wallet as well as from an exchange account. On a DEX venue
that rests orders, the ticket's Workflow tab is there, the market leg is a swap
carrying your execution preset, and a limit or take-profit leg rests at the
venue. The compatibility check still names any step the venue cannot run before
you press the button.

### Logic

**Condition.** Two outputs, pass and fail, so the chain forks. Conditions are
price above a level, price below a level, or percentage change from the entry
price (signed: +5 passes on a 5% rise, -3 on a 3% fall).

**Parallel Split.** Two to eight branches that run at once. This is how you
scale out: split into three, and give each branch its own Take Profit at a
different level with a different close percentage.

**Wait.** Pause for a duration in seconds, minutes, or hours before continuing.

Installed plugins can contribute more step types through the
`workflow:step-types` capability, and they show up in the palette next to the
built-ins.

## A worked example: entry with a bracket

1. **Order Input**, the side and size from the ticket.
2. **Market Order**, same side, 100%. This is the entry.
3. **Stop Loss**, trigger at -2%, close 100%, market.
4. **Take Profit**, trigger at +4%, close 100%, market.

Wire the market order off the trigger, and both exits off the market order. Save.
Now select this workflow in the ticket's **Workflow** tab, set your size, and hold
to run. You get the entry and both exits from one action, at a 2:1 reward-to-risk
ratio you can read off the canvas.

One thing to know on a spot account. Some exchanges set your coins aside for the
first exit and refuse a second one on the same coins. On Binance, Coinbase and OKX
Pairlens sends the stop loss and the take profit as one order, so you get both.
If the exchange turns that order down, for example because the price has already
run past your target, the stop loss goes out on its own and the run says that the
take profit is missing. On other exchanges, wire the stop loss first: if the
second exit is refused, the run tells you, and you still have the stop.

If the exchange takes its fee out of the coins you bought, the exits sell what is
left, so 100% works.

## A worked example: scaling out

1. **Order Input**
2. **Market Order**, same side, 100%
3. **Parallel Split** into three branches
4. Branch one: **Stop Loss** at -3%, close 100%
5. Branch two: **Take Profit** at +2%, close 50%
6. Branch three: **Take Profit** at +5%, close 50%

On Binance, Coinbase and OKX spot this becomes two orders of half the size, each
with one target and the same stop. When the first target fills, only its half of the stop
goes with it, and the other half still protects what you hold.

## On futures

Every exit goes out as reduce-only, so the one left over after the other closed
your position can't open a new one. The entry uses the leverage in the ticket,
and with the ticket's **reduce-only** switch on, no order in the plan can add to
your position.

## Validating and running

The canvas validates as you build. A step with a missing or out-of-range field
is flagged before you can commit, and the commit bar summarises what changed.

When you select a workflow in the order ticket, Pairlens checks it against the
selected venue first. If a step is unsupported there, the ticket names the step
and the reason instead of letting you run something that would half-execute.

While a workflow is executing a message follows its progress. Afterwards it is
kept under **Runs**, below the list on the Workflows page, with every step marked
done, skipped or failed, so a chain that took the fail branch is legible after
the fact rather than mysterious.

## Linking to one workflow

The workflow on the canvas is in the address, as `/workflows?workflow=<id>`. A
link opens that plan rather than an empty canvas, the back button walks between
the ones you were comparing, and "add a second take-profit to this" needs no
further explanation to the assistant.

## Guardrails still apply

Every order a workflow places goes through the same guarded path as a manual
trade. If it would breach a [risk guardrail](/docs/risk-guardrails), it is
blocked and the workflow reports it. A stop-loss step that cannot be armed
fails loudly rather than leaving you unprotected and unaware.
