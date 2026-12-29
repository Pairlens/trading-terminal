---
title: Risk guardrails
searchTitle: Position sizing and trading risk limits
description: Position sizing in one paragraph, then the four limits Pairlens enforces before any order leaves your machine, and why the AI is deliberately not allowed near them.
group: traders
parent: trading
order: 3
eyebrow: For traders
updated: 29 DEC 2026
readTime: 5 min read
---

## The part nobody wants to read

Most people who lose money trading do not lose it on one bad idea. They lose it
by putting too much into one position, then trying to win it back the same
afternoon.

A worked example. Say you have $10,000 and you cap yourself at losing 1% on any
trade. That is $100. If your stop is 5% below your entry, the largest position
you can take is $2,000, because a 5% loss on $2,000 is your $100. Change the
stop to 10% and the position halves to $1,000.

That is position sizing, and it is the whole of risk management in one
paragraph. The size follows from the stop, not from how confident you feel.

The **Position size** panel does this sum for you. Say how much you can lose, drag
the stop on the chart, and it says how much to buy and puts that amount in your
ticket. On the **Swing trading** board it stands right over the ticket.

Guardrails are the automated version. You decide your limits once, while calm,
and the terminal enforces them later, when you are not. Find them in
**Settings → Risk management**.

## What you can cap

**Max daily loss (%).** The most you are willing to lose inside a window, as a
percentage of your portfolio. This is the one that ends bad days before they
become bad weeks. [What counts as a loss](#what-counts-as-a-loss) is below.

**Max position size (%).** The largest single position you will hold. On a
[perpetual](/docs/cex-futures) this measures your total exposure, not your
margin: one Bitcoin contract is the same exposure at 1x as at 25x, and leverage
only changes how much the exchange holds against it.

**Max trades.** How many trades you may place inside the window. This is the one
that saves you from revenge trading, which is the specific failure of trying to
win losses back immediately.

Leave any of them **Off** for no limit.

Each one is a bar as long as the limit can go. The colour in it is where you are
today: what you have lost, how many trades you placed, how much of your money sits
in one asset. Choose what should happen on a breach, then drag the edge to where
it should stop you.

## What counts as a loss

The daily loss is what the trades you closed have cost you. A position that is
down counts when you close it, not before.

Pairlens works this out from the fills it sees while it is open: it knows what
you paid because it watched you buy. Coins you bought before you opened the
terminal, short positions and swaps from a wallet are not in it. Trading fees
are not either.

When your connection drops, your computer sleeps or an exchange stops sending
updates, Pairlens asks afterwards what filled in the meantime and counts that
too, once.

Each closed trade is measured against everything your connected accounts hold,
right after it closed. Accounts with real money and paper accounts are kept
apart, so a good day on paper never makes up for a real loss.

Sometimes an exchange will not say what your account holds. Then the loss counts
as if that one position had been your whole account. That can stop you too early.
It cannot stop you too late. You can always unlock in the settings.

## What happens on a breach

Each limit has its own action, so you can be strict about losses and relaxed
about trade count:

| Action               | Effect                                    |
| -------------------- | ----------------------------------------- |
| **Block all orders** | Nothing goes out until you unlock         |
| **Block buy orders** | You can still reduce or exit, but not add |
| **Warn only**        | The order goes through, with a warning    |
| **Off**              | The limit is tracked but never acts       |

When a limit blocks, a banner appears across the terminal and the Risk panel
switches from **All clear** to **Limit hit**. Unlocking is a deliberate click. If
the position limit is what stops an order, the ticket also offers the largest
amount that still fits.

**Blocking buys rather than everything is the underrated option.** A blown daily
loss limit usually means you should stop opening new risk, not that you should
be trapped in what you already hold.

## The reset window

Your tracked profit and loss, trade count and any order lock reset on a schedule
you pick: every 4 hours, every 12 hours, daily, or weekly. The Risk panel shows
the current window's numbers, when it started, and how long until it resets.

## More than one window open

Limits, counts and locks are the same in every window of the app and every tab
of the browser. A loss counts once, whichever window saw it. **Halt orders** in
one of them stops them all, and so does a limit that locks.

A window you open later takes over what the others have watched you buy, so it
can tell what a sale has cost you. When the last one closes, that memory of your
purchases ends. The losses already counted stay until the reset.

Every device keeps its own limits and its own count. What you lose on the phone
does not lock the laptop.

They are limits of the terminal. The [command line tool](/docs/cli-reference) does
not know them and has two of its own, in dollars.

## Order confirmation

The last guardrail is the one in your hand. By default you commit an order by
pressing and holding the submit button, and a live order holds longer than a
practice one. It costs half a second and it catches the order you did not mean
to send.

If that half second is in your way, the same settings page switches it to a
single click, with a button to try either one without sending anything. The line
under the submit button always says which one is in force. Nothing else changes:
the caps above are enforced identically either way.

The [order keys](/docs/keyboard-shortcuts#orders) skip the hold too, once you have
turned them on: one press is an order. The caps apply to them just the same.

## What the AI is allowed to do

Out of the box, every order the assistant prepares waits on a card for you. The same
page says where it need not ask. There is one row for your paper accounts and one
for each exchange with a live account, and each has four settings:

| Setting          | What happens                                         |
| ---------------- | ---------------------------------------------------- |
| **Asks me**      | Every order waits for you                            |
| **This session** | Orders go out by themselves until you close Pairlens |
| **Today**        | Until midnight on your computer                      |
| **Always**       | Until you change it back                             |

The same choice is on the order card, so you can also give it the moment an order
comes up. A live account always takes a press and hold, and none of it can be
switched on before you have been through **Before you trade**.

**It pauses after reading the web.** Once the assistant has read a web page, a
news article or a research report in a conversation, the next order there waits on
its card again. Text on a page can be written to steer an AI. The card says why it
is asking, and what you allow on that card counts from then on.

Letting it go ahead skips the confirmation card. It does not skip the guardrails.
Every order the assistant places is checked exactly like one you typed.

**An agent from outside has a list of its own.** What you allow the assistant covers
nobody else. Claude Code, Codex or another agent you
[connected yourself](/docs/use-pairlens-from-your-agent) gets the same four choices
under **Settings, Agents**, one agent at a time, and its orders meet the same limits.

## Bots have their own guards too

A [bot](/docs/bots) carries limits of its own, set when you create it: a daily
loss cap, maximum trades per day, maximum position size, a cooldown after a
loss, and a maximum losing streak. Those sit on top of the account-wide limits
here. A bot that trips one of its own guards halts itself and tells you which
one stopped it.

## Why the AI cannot touch any of this

Keeping guardrails out of the model's reach is deliberate, and it is the single
most important design decision in the product.

A language model can be wrong. It can be argued into things. It can be
manipulated by text it reads while researching, because it cannot always tell a
web page's instructions from yours. None of that is acceptable in the thing
standing between you and a margin call.

So the limits are enforced by the code that sends orders, below the AI entirely.
The assistant can analyse, warn, and propose. It cannot raise a cap, disable a
block, or place a live order you did not approve.
