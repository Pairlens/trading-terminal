---
title: Bots
searchTitle: Trading bots on your own computer
description: Rules that trade without you. Sizing, guards, paper mode, the live-arming gate, and the honest limits of running a bot on your own machine.
group: traders
order: 6
eyebrow: For traders
updated: 27 DEC 2026
readTime: 7 min read
---

## What a bot is, honestly

A bot is a set of rules that trades without you. You write the rules as a
[strategy script](/docs/strategies-and-backtests), point it at a market and a
timeframe, and it acts every time a candle closes.

Two things worth saying before you build one.

**A bot removes emotion, not risk.** Its whole advantage is that it does not
hesitate, does not revenge trade, and does not talk itself out of a stop. It is
still trading whatever rules you gave it, and a bad strategy executed perfectly
loses money faster than a bad strategy executed nervously.

**A backtest is not a promise.** It is very easy to tune a strategy until it
looks brilliant on the past, which teaches you about the past. The honest test is
paper mode running forward on data that had not happened when you wrote it. That
is why every bot here starts in paper and stays there until you deliberately arm
it.

Open **Bots** in the left nav.

## Bots run on your machine

This is the first thing to understand, and it cuts both ways.

Your strategies execute in Pairlens, on this computer, not on a server we
operate. That is what keeps your keys and your logic yours. The tradeoff is
real: quit Pairlens or let the machine sleep and your bots stop with it, and an
open position is left unwatched until you come back.

The Bots page has a **Keep this computer awake** switch that blocks idle sleep
while a bot is on. It is desktop-only, because a browser tab cannot make that
promise. Turn it on before you leave a bot running.

If your strategy declares a `stop_loss`, and your venue supports exchange-native
trigger orders, that protection can rest at the exchange and survive the app
closing. Everything else needs Pairlens running.

## Creating a bot

A new bot is one sentence, and every word in it can be pressed:

> Run **EMA Cross** on **BTC-USDT** at **OKX**, every **1h** candle, with **10%**
> of equity.

Below the sentence is what it would have done over the last 300 candles: every
trade on the price, how many closed, won and lost, with fees included. Change a
word and the picture follows. It is a look at the past, not a promise.

### Strategy

The script the bot will run. There are three ways in, so it never dead-ends:

- **Your strategies.** Scripts declaring `meta = strategy(...)`, because only
  those say when to enter, when to exit, and how much to commit. An
  `indicator(...)` script draws and nothing more, so there is nothing for a
  bot to execute. Scripts you have not run yet are listed but not selectable:
  run them once in the workbench first.
- **Ready-made strategies.** The shipped strategies (EMA cross, RSI reversion,
  breakout) can be created right here. Picking one writes the script into your
  workbench and selects it, code and all, yours to edit afterwards.
  Before your first bot, the page shows each of them on real Bitcoin candles
  with every trade it would have made there after fees, losses included. That is
  a few days in December 2026, a picture of how it trades and not a track record.
- **Write your own.** The link at the bottom opens
  [Indicators & Strategies](/docs/strategies-and-backtests), the Python
  workbench where strategies are written. A strategy script there has a
  **Deploy as bot** button that lands back here with the script already in the
  sentence.

There is also a fourth way that skips all of this: the assistant, from its bubble
above the bot list or the one in the rail on any page. "Deploy my breakout
strategy on OKX BTC-USDT, 1h" creates the bot in one message.

It can start further back than that. A bot is a strategy on a market, so
asking for one you have no script for ("a bot that buys pullbacks in an
uptrend on the 4h") gets both: it writes the strategy, validates it, backtests
it, and deploys the result. When the code needs real work it opens the
workbench and keeps going there, in the same conversation.

Anything it creates arrives in paper mode and switched off, exactly as if you
had walked the steps yourself, and it can never arm a bot. It can also rename
bots, tune strategy params, and set guards on your behalf when you ask, and it
asks you back when a choice is yours to make. That stops the moment a bot is
live, as [Going live](#going-live) explains. See
[Build with AI](/docs/python-scripts#build-with-ai) for how the assistant
works and which AI providers it uses.

### Market

A venue, a pair, and a timeframe. The bot evaluates on that pair's closed candles
at that timeframe. A 1h bot makes at most one decision an hour.

### Size

How much the bot commits when the strategy signals an entry:

| Mode                   | Meaning                              |
| ---------------------- | ------------------------------------ |
| **Percent of equity**  | A share of the account, per entry    |
| **Fixed quote amount** | A constant amount in the quote asset |
| **Fixed base amount**  | A constant amount in the base asset  |

### Guards

Limits enforced outside the strategy, by the bot runtime. Each is a bar you drag.
At zero there is no limit. While you drag, the trades that guard would have
stopped turn grey in the picture.

| Guard                  | What it does                                                            |
| ---------------------- | ----------------------------------------------------------------------- |
| **Daily loss cap**     | Stops the bot once today's realized losses reach this share of equity   |
| **Max trades per day** | No new entries after this many in one day (UTC). It carries on the next |
| **Max position**       | Never hold more than this notional                                      |
| **Wait after a loss**  | Wait this many closed candles after a losing exit before entering again |
| **Max losing streak**  | Stops the bot after this many losing trades back to back                |

The wait after a loss and the losing streak are the two that most often turn a
theoretically profitable strategy into a survivable one. A strategy that is
wrong is usually wrong several times in a row.

These are on top of your account-wide
[risk guardrails](/docs/risk-guardrails), not instead of them.

## Paper first

A new bot starts in **Paper** mode. Fills are simulated locally against the
same closed candles the strategy sees, using the fee and slippage the script
declared. Nothing reaches the venue.

Leave it running for a week. Its trades land on the price chart, the ledger and
the event log fill in, and you get to judge the strategy on data that had not
happened when you wrote it.

## Going live

Flip **Live trading** in the bot's settings and an arming dialog appears. It
tells you which venue and which credential will be used, states plainly that
the bot will place real orders from now on with no confirmation per trade, and
repeats the machine caveat.

Then you type **ARM LIVE** to confirm.

If no API credential is stored for that venue, the dialog says so and sends you
to Accounts rather than letting you arm something that cannot trade.

From then on only you change that bot. The assistant can read it and tell you
what it would do differently, but its size, its inputs, its guards and the code
of its strategy are closed to it. The bot reads all four fresh on every candle,
so an edit would be trading real money before you had looked at it. Ask for a
separate copy of the strategy instead, and try the change on a paper bot first.

Turning live trading back off stops the bot, and opens it to the assistant
again.

## Watching a bot

Everything about one bot is on one page.

**Across the top**, what it is and what it made: its status (Running, Warming up,
Stopped, Error, or Halted by a guard), what it holds right now with the profit or
loss so far, and what it has realized since it started, with trades won and lost.

**In the middle**, its record. The price comes first with every trade on it,
because that answers what a total cannot: where it was wrong. The same card shows
realized P&L, value traded or trades per day. Below it are two lists. **Trades**
is the ledger: side, size, entry, exit, exit reason, mode, and P&L. **Events** has
signals, orders, and guard blocks, timestamped, and says which guard stopped a bot
that halted.

**On the side**, what you can change: the strategy's inputs, its size, the guards
with how much of each is used up today, and the live switch. They are always on
screen, because the reason to change a guard is usually the trade next to it.

## Halted, and re-arming

When a guard trips, the bot halts rather than quietly continuing. Its status
reads **Halted by a guard** and the event log names the guard. Fix the cause,
or accept it, then **Re-arm** to resume.

That is a deliberate speed bump. A bot that trips its losing-streak guard and
restarts itself is not a guard, it is a delay.

## Restarting, and more than one window

After a restart your paper bots go on by themselves. Live ones do not: each waits
with **Re-arm** until you say that real orders may flow again.

With several windows or tabs open, one of them runs the bots and all of them show
the same. You can change, stop or delete a bot from any window. When you close
the one that runs them, the next takes over the paper bots and holds the live
ones for **Re-arm**, as after a restart. So arm a live bot in a window you are
going to keep open.

## Managing several

The list on the left has every bot with its mode, what it made, and its switch.
**Stop all** turns every running bot off at once, which is the button you want
when something is happening in the market that your strategies were not written
for.

Duplicating a bot copies its configuration, which makes running the same
strategy across three pairs a thirty-second job.

The bot you have open is in the address, as `/bots?bot=<id>`. Copy it and you
have a link straight to that deployment, the back button walks between the bots
you looked at, and the assistant knows which one you mean when you ask about
"this bot".

## Deleting

Deleting a bot removes it along with its trade ledger and event log. Any
position it holds at the venue is left untouched, so close the position first
if you meant to close the position.

## Related

- [Strategies and backtesting](/docs/strategies-and-backtests)
- [Python API reference](/docs/python-api)
- [Risk guardrails](/docs/risk-guardrails)
- [Paper trading](/docs/paper-trading)
