---
title: Use Pairlens from your own agent
searchTitle: Connect Claude Code or Codex (MCP server)
description: 'Connect Claude Code, Codex or another AI agent to the terminal on your screen. It reads live markets, draws on your chart and asks you for orders. How to set it up, what it may do, and what it never can.'
group: traders
parent: ai-copilot
order: 4
eyebrow: For traders
updated: 28 DEC 2026
readTime: 5 min read
---

You may already have an AI agent open all day: Claude Code, Codex, or another
one that speaks MCP. Connect it, and it can use the Pairlens window on your
screen. Ask it to compare funding across exchanges, mark the levels on your
chart, or prepare the order you just talked about.

The agent keeps its own AI, its own sign-in and its own bill. Pairlens hands it
the tools. [See one at work](/agents), filmed in the app.

You need the desktop app, version 0.14.0 or newer, and an agent that runs on the
same computer. There is nothing to install next to it: the MCP server is part of
the app.

## Connect one

1. Open **Settings, Agents** and pick yours: Claude Code, Codex, Grok Build
   (which was called Cursor), or another agent.
2. Choose what it may do. A new agent can read the markets and work on your
   screen. Everything else is a switch you turn on.
3. Copy what Pairlens shows you and give it to the agent. For Claude Code that is
   one line in a terminal. For Codex and Grok Build it is a few lines in their
   settings file.

Start a new session in your agent and ask it something, for example "what am I
looking at in Pairlens?". Pairlens tells you when its first call arrives.

Any other agent works too when it can reach an MCP server over HTTP on your
computer and send a header. It needs the address and the token on that screen.

The Claude app, claude.ai and ChatGPT cannot use it. They reach MCP servers
through the internet, and this one only listens on your own computer.

## What it may do

Each agent has its own five switches. Change them whenever you want, and the next
call follows them.

| Switch                               | What the agent gets                                                                          | On at first |
| ------------------------------------ | -------------------------------------------------------------------------------------------- | ----------- |
| **Read the markets and your screen** | Prices, candles, order books, funding, news, fundamentals, and what you have open. Always on | Yes         |
| **Read your accounts**               | Balances, positions, open orders, your risk limits and your trade journal                    | No          |
| **Work on your screen**              | Open charts and pages, add indicators and drawings, arrange panels, change your watchlist    | Yes         |
| **Build for you**                    | Indicators, strategies and backtests, bots, workflows and alerts                             | No          |
| **Ask you for orders**               | Prepare an order or a cancellation, which waits for you                                      | No          |

They are the tools of the [assistant in the terminal](/docs/copilot-tools), minus
the few that only make sense there, such as its web search.

Bots an agent builds are on paper and switched off, and workflows are drafts you
apply yourself. Simple price alerts are the exception: they are on at once.

## Orders wait for you

An agent cannot send an order. When it wants to place or cancel one, a card
appears at the top of the Pairlens window with the name of the agent, the order
and the account it would use. You hold the button, or you say no.

- **There is no way to skip it.** "Don't ask again" is for the assistant in the
  terminal and never covers an agent from outside.
- **You choose the account** on the card, paper or live.
- **Your [risk limits](/docs/risk-guardrails) apply** exactly as they do to an
  order you type.
- **A card stays for five minutes.** After that it goes away and nothing is sent.
- If you are in another window and allowed system notifications, one tells you
  that an agent is asking.

The agent hears what you decided, and the reason when an exchange refuses.

Orders on an exchange or a broker work this way. Swaps, Polymarket and NFTs are
signed with a wallet, so an agent sends you to the ticket for those.

## What it never gets

- **Your keys.** There is no tool that reads an API key or a wallet secret.
- **Your risk limits**, other than to read them.
- **A live bot.** It cannot arm one or change one that is live.
- **The page in your Web panel.** You may be signed in there.
- **Anything while the terminal is locked.**

## Who can get in

The door is shut until you connect an agent. Then Pairlens listens on your own
computer only, and answers nobody without a token.

- **Every agent has its own token.** You see it once. Pairlens keeps a
  fingerprint of it, which lets nobody in.
- **Your agent keeps the token in its settings, as plain text.** That is how
  these programs store it. Leave it out of anything you share, such as a
  screenshot or a repository.
- **Websites are refused**, even ones open on the same computer.
- **Remove an agent** in Settings and its token stops working at once. Another
  switch keeps all of them out and leaves your list as it is.

One thing to know before you connect one: **what an agent reads here goes to the
company behind its AI**, like everything else you show it. Think about that
before you turn on **Read your accounts**.

## When it does not work

**The agent says it cannot connect.** Pairlens has to be open. If it is, look at
**Settings, Agents**: when another program uses the same port, it says so there
and offers another one. Every agent then needs the new address, with **Set it up
again**.

**It answers that Pairlens is locked.** Unlock the terminal.

**It lost the token, or somebody saw it.** Open the agent in the list and choose
**Set it up again**. You get a new token and the old one stops working.

**It looks at the wrong window.** With several windows open, an agent uses the one
you used last.

## Without the app open

The [command line tool](/docs/cli-reference) is the other way in. An agent runs it
like any other command, on a server too, with keys and limits of its own. It does
not see your screen, and within its limits it does not ask you again.
[Agent interfaces](/docs/agent-interfaces) compares them.
