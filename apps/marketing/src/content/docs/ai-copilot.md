---
title: The AI assistant
searchTitle: The AI trading assistant
description: Ask your AI to analyze a chart, write Python or draft an order. Learn what the assistant can see and how order approvals and risk limits work.
group: traders
order: 4
eyebrow: For traders
updated: 29 DEC 2026
readTime: 14 min read
---

The assistant can read your current chart, panels, positions and risk limits.
Ask it to mark a price level, add an indicator, set an alert, write a strategy
or build a workspace.

By default, you review and confirm each order the assistant drafts. You can
enable automatic approval for paper trading or a specific exchange. Your risk
limits apply either way.

## Opening it

The assistant is the violet speech bubble in the left rail. Point at it and it
offers something for the page you are on: on a chart **Analyze the chart of
BTC-USDT**, on the workflows page **Build a workflow**, on Discovery **Find me
something to trade**.

Click it, or press <kbd>⌘/</kbd>, and the chat grows out of the bubble, over the
terminal, ready to type in. <kbd>Esc</kbd> folds it away again. The shortcut works even while you are typing in a field, because
reaching the assistant should not cost you the sentence you were in the middle
of. The first line of the window says what it can see: **Looking at BTC-USDT on
OKX, 15m**.

<kbd>⌘J</kbd> works too, though on the web terminal prefer <kbd>⌘/</kbd>, since
Chrome and Firefox on Windows and Linux take Ctrl+J for their Downloads panel
before the page ever sees it. Both are rebindable in **Settings → Keyboard**.

## Where it sits

Three placements, in **Settings → Assistant**:

**Sidebar** is the default. The bubble sits in the left rail, so it is a tool
among tools and never covers anything you are reading.

**Bottom bar** puts it in the bottom right corner with the suggestion readable
beside it, in a strip the terminal reserves under your panels. Same corner as
floating, none of the overlap.

**Floating** is the loudest: the bubble and its suggestion sit over your
workspace, always readable, and the only placement that covers part of your
layout.

The chat window itself drags anywhere by its header, and stays where you drop it
across reloads. It is clamped so you can never lose it off-screen, and a reset
button appears once you have moved it.

## Good first questions

If you are not sure what to ask it, these all work as typed:

- "What is this chart telling me?"
- "Explain what the order book is showing right now"
- "Is Bitcoin overbought on the 4-hour?"
- "Add a 50 and 200 EMA and tell me if they have crossed"
- "Research SOL"
- "Set an alert if ETH breaks 3,200"
- "Mark my entry, stop and target on this chart"
- "Build me a workspace for trading perpetuals"
- "Put BTC, XRP, ETH and PEPE next to each other, one chart each"
- "What did I trade this week, and how did it go?"

An empty conversation asks **What are we working on?** and offers a few starters
for whatever screen you are on, which is the fastest way to find out what it can
do here.

## Reading a run

One question can trigger a lot of work, so the chat shows you what it did rather
than a spinner.

**One line says what it is doing.** "Reading the order book, ETH-USDT", then
"Thinking", then the next thing. It stays closed, so nothing scrolls past while
you wait for the answer. When the answer starts, the line changes to what was
done: "Used 6 tools", or "Reasoned for 12s" if it only had to think.

**Everything is behind that line.** Open it to read the reasoning and every tool
call in the order they happened. Open a call to see the arguments it was given
and the result it got back, which is how you check what the assistant actually
read before forming an opinion. This matters: an AI answer you cannot audit is
an opinion, and an AI answer with its inputs visible is a workflow.

If you prefer to watch, open the line while it is working. It then opens by
itself on the next question, until you close one the same way.

**Answers that searched the web carry their sources.** If it tells you a listing
is confirmed, you can see where it read that.

**Code gets its own block**, with a copy button and, for Python, an **Open in
workbench** action that puts the script in your library ready to run.

**Chart screenshots land in the conversation** rather than being described.

**Under each answer is what it used.** A dollar amount when the cost is known, and
a number of tokens when it is not. Tap it for the count behind it.
[What a question costs](/docs/ai-providers#what-a-question-costs) says which
providers show which.

Hover any answer for a copy button, which is the fastest way to get a level out
of the chat and into an order ticket. On a phone, the newest answer always shows
it. Failed runs carry a **Retry** rather than making you retype, and the newest
answer has a regenerate button.

## While it is working

The composer never locks. Type during a run and your message waits its turn,
marked **Queued**, and sends itself when the current answer finishes. One message
waits rather than a backlog, because a second would be answered with context from
before an answer you have not read.

The thread follows the answer while you are at the bottom, and lets go the moment
you scroll up, because reading something further back is a decision rather than
an accident. A button takes you back down and tells you which case you are in:
**Jump to latest**, or **New messages** if something landed while you were away.

Closing the window does not stop anything. The bubble reports what it is doing in
place of the suggestion (**Thinking...**, **Using tools...**, **Looking on the
web...**), so a closed assistant is never a black box. Going to another page does
not stop it either: ask for a backtest, go read the order book, and the run is
still going when you come back. Switching to another conversation is the same: the
answer keeps writing in the background, and it is there when you return.

## Your conversations

**History**, at the top of the window, holds every conversation, newest first. A
dot on it means one of them is waiting for your answer, and a small bubble that
one has an answer you have not read.

Clicking a row opens it exactly as you left it, tool activity and cards included.
**Find a conversation** searches the names and everything that was said, and if
nothing has those words you can ask them as a new question right there.

What you ask from somewhere else gets a conversation of its own: **Build with AI**
on a page, one of the examples there, a question typed into the search, or a page
in the Web panel. The conversation you were in stays as it was, and an answer that
was still being written there is finished in the background.

Conversations name themselves from your first message, then get a better title in
the background. The pencil on a row renames it. The bin deletes it at once and
leaves an **Undo** in its place for a few seconds. Deleting is also the one way to
stop an answer that is still being written there. The last 50 are kept.

### Where they are stored

**On your device, unless you say otherwise.** Conversations live in local storage
on the machine you typed them on. Nothing is uploaded by default, whether or not
you have an account.

Signed in, the list asks once whether to sync them. Either answer retires the
question, and the switch lives in **Settings → Cloud sync** afterwards.

This is the only sync domain that ships off, and the reason is worth stating:
what you ask an assistant is a fuller record of what you are thinking about than
a chart layout is. Uploading that should be a decision you make rather than one
you discover.

With sync off, threads never leave the machine, and clearing your browser data
deletes them for good. With sync on, your 25 most recent conversations travel
between your signed-in devices whole, and so do your
[notes about how you trade](#tell-it-how-you-trade).

The model sees your messages either way, because it has to answer them. Which
model, and who runs it, is your choice. See [AI providers](/docs/ai-providers).

## What it can do

117 tools, and one turn can chain up to 28 of them: enough to read your chart,
pull two more timeframes, write a strategy, backtest it and deploy it without
coming back to you in between.

**Markets.** Candles, prices, order books, signals, multi-timeframe reads and
pair comparisons, for any instrument on any connected exchange, not just the one
on screen. It reads any indicator the same way, your own Python ones too, whether
or not it is on your chart. It can search for instruments it does not know.

**Charts.** Add and configure indicators, draw lines, trendlines, rectangles and
Fibonacci levels, mark entry, stop and target, change chart type and scale, add a
comparison symbol, run replay, and read back what is on the chart right now,
including the levels you drew yourself. What it adds to a chart on screen is drawn in
front of you, by its own small bubble, so you see where it went and who put it there.

**Your account.** Balances, open orders, your risk limits and what today has used
of them, your trade journal, your watchlists, and which venues are connected. It
can see that an account exists. It can never see its keys.

**Scripts and bots.** Read, write and validate Python indicators and strategies,
run backtests through the same engine live bots use, and deploy a strategy as a
bot.

**Automation.** Build and edit workflows, price alerts and alert flows.

**Workspaces.** Read the whole panel catalogue and build you a saved layout out
of it, from scratch, from a template, or from the board you are looking at, with
as many charts as you ask for and a coin on each. See
[workspaces](/docs/workspaces).

**Research.** Web search, news, top coins and market sentiment. Ask for research, a
report or a deep look and it hands the question to the
[Research page](/docs/research-reports), or answers from a report you already have.

**Navigation.** Take you to any page, pair or workspace, and then act there.

**Trading.** Prepare orders for you to confirm, and cancel resting ones.

Full list in the [assistant tool reference](/docs/copilot-tools).

## Tell it how you trade

Two short notes in your own words, under **Settings → Assistant**. The assistant
reads both with every question, so you say it once instead of in every
conversation. An empty chat leads to them too, through **What it knows about you**.
In Settings each note has a few common phrases to tap, if a blank box is a hard
place to start.

**How I trade.** Your markets, your timeframes, the rules you keep. "BTC and ETH
perps on the 4h chart, 1% per trade, flat before the weekend" is enough for it to
open the right chart, size a plan your way, and tell you when an idea breaks a
rule of yours. It tells you in one sentence and then does what you asked: the
rule is yours to break. Research reads this note too, to pick what to look at, never
for the answer.

**How to answer me.** Length, order, tone, what to leave out. "Short. Levels
first, then the reason."

A note can hold 1,500 characters. Both are kept on your device, and go to the AI
you connected along with your questions. They reach your Pairlens account only if
you sync the assistant, which is [off until you turn it on](#where-they-are-stored).

A note is a wish, not a setting. The code that checks an order never reads one,
so nothing you write there can raise a limit, switch you to live trading or
approve an order. Limits that must hold belong in **Settings → Risk management**.

Leave out what an AI has no use for: account numbers, passwords, keys.

## What it remembers

The notes are what you write down. The rest comes up while you talk, and the
assistant can remember that too. It keeps three kinds of things:

- **A rule you trade by.** "Never risk more than 1% on a trade."
- **How you like your answers.** "Levels in USDT, not in percentages."
- **An idea you are following.** "Long SOL above 63, wrong below 56."

**It asks first, every time.** When you say something worth keeping, a card under
the answer asks **Remember this?** The words it comes from are underlined in your
own message. Change them, say yes, or say no and it does not ask that again. A yes
folds into a small bubble with **Undo** on it.

Only something you typed can be remembered. The terminal looks the words up in your
own messages before the card appears, so nothing the assistant read on a web page
can end up in there.

When an answer leans on something you said, a small violet bubble stands behind the
sentence. Open it to see what it was and when you said it, and to change or forget
it.

### A rule that can stop you

A memory only reminds the assistant. When a rule says when you are done for the day
("when I lose 3% in a day, I stop", or a number of trades), one more card asks
**Remind you, or stop you?** The second answer sets the real limit in
[Risk management](/docs/risk-guardrails), the one that blocks orders. Only your tap
does that. Forgetting the rule later leaves the limit where it is.

### An idea with a price that proves it wrong

An idea belongs to one coin and has up to two prices: the one you are waiting for,
and the one that proves you wrong. On the card you can change both, the size of the
candles that count, and how long to follow it. If you did not name a price and the
assistant worked it out, the card says so.

- **On the chart** the two prices are dashed violet lines, **Long above** and
  **Wrong below**.
- **The terminal does the checking**, on closed candles from the exchange you were
  looking at. No AI is asked and nothing is sent. A wick through your price does not
  count.
- **When a price is reached** the bubble in the rail says so, and the assistant opens
  on it: what happened, what you had said, and what you could do next. On a phone a
  message at the top of the screen says it. If you allow system notifications, one of
  those comes too.
- **Nothing is ordered for you.** Not when it turns on and not when it is wrong.

Ideas are followed while Pairlens is open. When you open it again, it goes through
the candles that closed in the meantime. An idea ends after 30 days unless you keep
it longer.

### See it, change it, leave it out

Everything is in one list: **What it knows about you**, on the first screen of a new
conversation and under **Settings → Assistant**. Change a line, forget it, or add
one yourself. Telling the assistant "forget the 1% rule" works too. The list holds
60 things.

Your rules and how you like your answers go to the AI you connected, along with your
questions. An idea only goes along while its own coin is on screen. **Not this time**
starts one conversation without any of it, and the switch at the top of the list
turns it off everywhere.

All of it stays on this device. It reaches your Pairlens account only if you sync the
assistant, which is [off until you turn it on](#where-they-are-stored).

The same boundary holds as for the notes: nothing that checks, sizes or sends an
order ever reads the list.

## Three personas

Pick one in **Settings → Assistant**. Each shows how it would answer the same
question, so you can hear the difference before you choose.

**Mentor.** Explains its reasoning step by step, with analogies. Best when you
are learning why a setup is a setup.

**Balanced.** Clear signals with enough context to judge them. The default.

**Technical.** Data and structure, terse. Key levels, percentages, one sentence
per point. Best when you already know what you are looking at.

Your own note about how to answer you comes on top of the persona. The persona
changes how it writes, not what it can do. All the tools and all the
safety rules are identical in each.

## It can see what you are looking at

Every panel on screen publishes what it is showing, and the assistant is handed
that on every turn. A chart reports its pair, exchange, timeframe, indicators and
drawings. So "is this overbought?" is a complete question, and "add an order book
to this" has something to refer to.

Pages report the record they have open, not just their own name. On Workflows the
answer to "what am I looking at" is the workflow, with its name and steps. On
Bots it is the deployment, with its mode and status, so an answer about "this
bot" can never come back about the wrong one.

That means "tighten the stop on this" needs no follow-up question.

Prediction events go further, publishing the whole field: the question, every
answer with its probability, when it resolves, and which outcome your ticket is
pointed at. Ask "which of these is worth a look?" and the assistant is reading
the same ladder you are.

## It can point at things

When the assistant changes something you were not watching, it lights it up for a
few seconds: ask it to add indicators and the chart does; ask to see an
indicator's code and the editor does.

It is a pointing finger rather than an explanation, so the reply still tells you
what changed. Navigation lights the frame by itself, because the screen changing
under someone who was reading it is exactly the moment it matters whether the
assistant moved you or you clicked something.

## Order proposals, and the boundary

**By default, each order needs your confirmation.** A card in the chat shows
the pair, side, size and price, with the assistant's reasoning above it. Paper
trading is preselected unless every account you have on that exchange is live.
Press and hold to confirm, just as you would on the order ticket.

It prepares orders for exchanges and brokers, not for anything you trade from a
wallet. For an on-chain swap, Polymarket or an NFT it sends you to the ticket.

The card also asks how far your yes goes: **Just this one**, **This session**,
**Today** or **Always**. The last three let the assistant place the next orders
without a card, either on your paper accounts or on the live account of one
exchange. You see and change all of it in **Settings → Risk management**.

That skips the card. **It does not skip your
[risk guardrails](/docs/risk-guardrails)**, which are enforced by the code that
sends orders, below the AI entirely.

This is the boundary the whole design rests on. A language model can be wrong. It
can be argued into things. It can be manipulated by text it reads while
researching, because it cannot always tell a web page's instructions from yours.
It should not be the thing standing between you and a blown account.

So what you allowed pauses once the assistant has read the web. After the first
page, news article or research report in a conversation, the next order in it waits
for your tap again, and the card says why. What you allow on that card counts, because
you gave it knowing. A new conversation starts clean. Prices, order books and your own
positions do not count as the web.

The same shape holds anywhere it builds something that could cost you money. A
bot it creates is always in practice mode and switched off, and it has no tool
that can arm one. Workflows and alert flows land as drafts for you to review.
Simple price alerts are the one exception, because an alert nobody armed is not
an alert, and it tells you when it makes one.

When a decision is genuinely yours, it asks with buttons rather than a paragraph,
and waits.

## What it can see

It sees market data your terminal already has, the panels you have open, whatever
your prompt includes, your two notes, and [what you let it
remember](#what-it-remembers). Chat history is local by default and synced only if
you turn that on.

In the desktop app it can also read the website open in a [Web
panel](/docs/web-panel), when you ask about it. **Ask about this page** in the
panel's menu writes the question for you.

**It never receives your API keys or private keys.** Those live in your OS
keychain or encrypted vault and are read only by the connector signing a request.
There is no path from the assistant to them.

## On a phone

The [mobile terminal](/docs/mobile-terminal) has no room for a floating window,
so the assistant is one of the five tabs instead. Same conversation, same tools,
same confirmation cards, and [Research](/docs/mobile-terminal#research) behind the
telescope at the top.

## Choosing a model

The assistant runs on an AI you bring, and Pairlens charges nothing for it. Use
your ChatGPT plan in the desktop app, sign in with OpenRouter, paste an API key
from OpenAI, Anthropic, Google Gemini, xAI, Groq or DeepSeek, or point it at a
local model. You can ask first: a question
typed with no AI connected waits in the thread and sends itself once one is.

The chip at the top of the assistant shows which AI is answering, its model and
its effort, which is how hard it thinks before it answers. Click it to change any
of the three. The change counts from your next question, in this conversation and in
new ones. See
[Choose the AI, its model and its effort](/docs/ai-providers#choose-the-ai-its-model-and-its-effort).

The reasoning loop runs on your machine, and requests go straight from it to
your provider. No Pairlens server relays them. See
[Connect your AI](/docs/ai-providers), and
[Use your AI subscription](/docs/use-your-ai-subscription) for what a ChatGPT,
Claude or Grok plan can and cannot do.

## Related

- [Assistant tool reference](/docs/copilot-tools) for all 117 tools
- [Research](/docs/research-reports) for reports with sources that say how long they hold
- [AI providers](/docs/ai-providers) for keys, plans and local models
- [Use Pairlens from your own agent](/docs/use-pairlens-from-your-agent) to connect
  Claude Code or Codex to the terminal
- [Risk guardrails](/docs/risk-guardrails) for the limits the AI cannot move
