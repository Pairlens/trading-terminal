---
title: Agent interfaces
searchTitle: 'AI agents: chart MCP tools, CLI and bots'
description: 'Every way an AI agent can work with Pairlens: the CLI for an agent of your own, the in-app assistant, the chart tools for developers, and Python bots. What each can do, and where the trading boundary sits.'
group: builders
order: 2
eyebrow: For builders
updated: 28 DEC 2026
readTime: 6 min read
---

There are four ways an agent can operate Pairlens, and they differ in one
important respect: how close to an order they get, and who confirms it.

| Surface                              | Runs where          | Can place orders                                     |
| ------------------------------------ | ------------------- | ---------------------------------------------------- |
| [The assistant](/docs/copilot-tools) | Inside the terminal | As proposals you confirm                             |
| [Chart MCP tools](/docs/chart-mcp)   | In an app you write | No. Chart control only                               |
| [CLI](/docs/cli-reference)           | Your shell or CI    | Paper at once. Live once you allow it, up to a limit |
| [Bots](/docs/bots)                   | Your machine        | Yes, once you arm them                               |

Only the CLI is open to an agent you already use, such as Claude Code or Codex.
The assistant and the bots live in the terminal, and the chart tools are for
developers.

## The assistant

One in-app agent, docked in the terminal chrome rather than in a pane and
mounted above the routed content, so it is the same assistant on a chart, on
the bots page and in the script workbench. Its threads are kept in the client's
own storage, and reach the App Server only for a user who has turned the
`assistant` sync domain on, which ships off.
The agentic loop runs client-side over 117 tools: market data, research, chart
control, portfolio reads, watchlists and alerts, Python scripts and backtests,
bots, workflows, navigation, and two trading tools. One turn runs up to 28
tool-calling steps. The App Server, when you use one, is nothing but an
OpenAI-compatible inference proxy. It does not run the loop and it never sees
your credentials.

It replaced four separate chats: a co-pilot pane scoped to one pair, a research
pane, and a builder rail on each of the four builder pages. Merging them removed
the question nobody should have had to answer, which was which chat can do the
thing I want.

Two mechanisms make it context-aware rather than merely global. Mounted surfaces
publish what they are showing, so "this" has a referent. And a surface can
publish **actions** that only it can perform: the workspace board publishes
`add_pane` and `remove_pane`, and they withdraw the moment you leave the board.
Its abilities grow with what is on screen.

Trading tools are **proposals**. `place_order` and `cancel_order` do not execute;
they render a confirm card that you approve, and the approved order then goes
through the same guarded order path as one you typed by hand, risk limits
included. An AI cannot raise its own limit, and it cannot route around the
ticket.

The rest of its write surface is fenced the same way, structurally rather than
by prompt. A bot it creates is always paper mode and switched off, and no tool
it has can enable, arm or retarget one; the ARM LIVE gate stays yours. Once a bot
is live, its size, inputs, guards and strategy code are refused to it. Workflow
graphs and alert flows land in the open builder as pending changes, and it has
no tool that commits. Simple price and percent-move alerts are the exception and
arm on creation, because an alert nobody armed is not an alert.

One tool is conversational rather than mechanical. `ask_user` has no
implementation at all: the model's turn ends on the call, the terminal renders
the options, and the answer you tap becomes the tool result that resumes the
run, which is how a decision that is yours stays yours.

Full list in the [assistant tool reference](/docs/copilot-tools).

## Chart MCP tools

`@pairlens/fast-financial-charts` ships 53 deterministic tools in the format of
MCP, with a machine-readable schema and an executor, so a model can add
indicators, draw, navigate, read data back, and take screenshots without you
writing a per-action bridge.

**They are tools and not a server.** You hand them to the agent in your own app,
or write the MCP server around them. There is nothing to connect Claude or
ChatGPT to out of the box, and they do not reach the chart in your Pairlens
window.

**This is chart control, not trading.** There is no order tool in it, because the
charting library has no venue connection and no credentials. It is the right
surface for "look at this and tell me what you see", and the wrong one for
"trade this". See [the MCP tool surface](/docs/chart-mcp).

The library is MIT and lives in its own repo, so an MCP server you write around
it does not need Pairlens at all.

## The CLI

The CLI is how an agent of your own reaches a market through Pairlens. Any agent
that can run a command can use it: 22 exchanges, JSON answers, JSON errors with a
reason, and an exit code. It uses the same connector plugins and the same
strategy engine as the terminal.

```bash
pairlens candles --pair BTC-USDT --timeframe 4h --limit 500
pairlens signals --pair SOL-USDT --timeframe 4h
pairlens order --pair BTC-USDT --side buy --size 0.001
```

[How to get it](/docs/cli-reference#get-it) takes four commands. Then tell your
agent that `pairlens` exists and that `pairlens help` explains it.

Prices need no account, except on Alpaca. Balances and orders need an API key,
which the CLI reads from the environment.

Four things to be clear about before you point an agent at it.

**Live orders are off.** `pairlens setup` asks you, at a keyboard, whether live
orders may leave this machine, the most for one order, and the most for a day.
Until you say yes, an agent can trade on paper and nothing else.

**Within the limits, nobody asks you again.** The press-and-hold of the terminal
and its [risk guardrails](/docs/risk-guardrails) are features of the terminal.
They do not reach the CLI, so its own two limits are what holds.

**The limits stop mistakes, not a program with free run of your computer.** An
agent that may run any command can also edit a file. Give it an API key without
withdrawal rights, on a subaccount with only the money you are ready to lose.

**It never reads the vault or the keychain.** Keys come from the environment. A
headless tool that could unseal your vault would undo the point of having one. It
also means the secrets are in the agent's environment, so treat that environment
accordingly.

## Bots

A [bot](/docs/bots) is a Python strategy deployed to a market, evaluating on
closed candles and acting on its own. It is not an LLM, and that is the point:
what executes is deterministic, inspectable logic that you backtested. The AI
can help you write one. It is not what runs it.

Bots are the right shape for unattended trading. An LLM in the order path is
not, which is why the assistant's trading tools stop at a confirm card.

## Is there an MCP server for trading?

Not today. If you want an agent placing orders, the supported paths are the CLI
(your own agent, within the limits you set) or the assistant (in the terminal,
every order confirmed).

If you want to build one, everything you need is already public: the
[MarketAdapter API](/docs/marketadapter-api) is the venue interface, the
[Plugin SDK](/docs/plugin-sdk) is how you ship it, and the CLI is a working
example of driving connectors outside the terminal.

## Where the boundary is, in one paragraph

Pairlens will let an agent read anything and draw anything. It will let an agent
propose an order. What it will not do is let a model's output become a live
execution without either a human confirming it or you explicitly allowing an
unattended path with your own hands. In the terminal, your
[risk guardrails](/docs/risk-guardrails) are enforced in the order path itself, so
they hold for the assistant and for bots too. The CLI runs outside the terminal
and does not know them. It has two limits of its own, for one order and for a
day.

## Point an agent at these docs

Every page here also exists as plain Markdown. Add `.md` to its address:
[/docs/cli-reference.md](https://pairlens.finance/docs/cli-reference.md) is the
CLI reference without the page around it. Two more files cover the whole site:

- [/llms.txt](https://pairlens.finance/llms.txt) is the map, one line per page
- [/llms-full.txt](https://pairlens.finance/llms-full.txt) is every docs page in
  one file

## Where to next

- [Assistant tool reference](/docs/copilot-tools) for all 117 tools
- [CLI reference](/docs/cli-reference) for every command and its limits
- [The MCP tool surface](/docs/chart-mcp) for chart control
- [Plugin SDK](/docs/plugin-sdk) to add a surface of your own
