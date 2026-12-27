---
title: Plugin SDK
searchTitle: Plugin SDK for a trading terminal
description: Extend Pairlens with capability-based plugins for connectors, AI providers, panels, indicators, and themes, running sandboxed and signed.
group: builders
order: 1
eyebrow: For builders
updated: 27 DEC 2026
readTime: 5 min read
---

Everything pluggable in Pairlens goes through the same capability-based plugin
system. A plugin declares the capabilities it provides, and the resolver picks
the best plugin for each requested capability at runtime.

## Capabilities

| Capability                     | What it provides                                                  |
| ------------------------------ | ----------------------------------------------------------------- |
| `market-data:candles`          | Streaming candles                                                 |
| `market-data:ticker`           | Streaming tickers                                                 |
| `market-data:ticker-snapshot`  | Point-in-time ticker reads                                        |
| `market-data:orderbook`        | Streaming order books                                             |
| `market-data:trades`           | Streaming public trades                                           |
| `market-data:history`          | Historical candle backfill                                        |
| `market-data:discovery`        | Instrument listing                                                |
| `market-data:discovery:search` | Instrument search                                                 |
| `market-data:symbol-logo`      | Asset logos                                                       |
| `market-data:events`           | Prediction-market event browsing                                  |
| `market-data:pool-stats`       | AMM pool state, its swaps, and a chain's ranked pools             |
| `market-data:session`          | Trading-day clock and calendar, holidays and half days included   |
| `market-data:funding`          | Perpetual funding rates, mark and index prices, and open interest |
| `market-data:liquidations`     | Aggregated liquidation history for perpetual futures pairs        |
| `market-data:options`          | What options expect of a coin: a move per expiry, puts per call   |
| `market-data:bridge`           | Cross-chain route quotes and transfer status tracking             |
| `trading:orders`               | Order placement and cancellation                                  |
| `trading:balances`             | Account balances                                                  |
| `trading:positions`            | Open positions and contracts                                      |
| `trading:bridge`               | Executes cross-chain transfers with the connected wallet          |
| `rpc:solana`                   | JSON-RPC access to the Solana network for reads and sends         |
| `ai:inference`                 | A language model                                                  |
| `ai:web-search`                | Web search for research                                           |
| `workflow:step-types`          | New workflow canvas steps                                         |
| `notification:channel`         | New alert delivery channels                                       |
| `chart:indicator`              | Custom chart indicators                                           |
| `theme:override`               | A terminal theme                                                  |
| `workspace-store:catalog`      | A source of workspace templates                                   |

Plugins also contribute **panels** through the manifest's `contributes` block,
which is how a plugin adds a tile to the workspace grid (a React panel needs
full trust; a sandboxed or community plugin declares `"render": "remote"` and
builds it with `@pairlens/plugin-ui`, see
[build a plugin pane](/docs/build-a-plugin-pane)), and **workspaces**,
which is how a plugin ships whole ready-made layouts. A contributed workspace
appears in the Workspace Store, and if it declares `routeMenu` it also appears
in the Workspaces menu of the pair or Discovery route it targets. Both leave
with the plugin: disable it and its layouts stop being offered, without a
reload. That is how each asset class ships its own default pair layout. Beside
its `layout`, a workspace can carry a `wide` one of the same shape, which opens
on ultrawide windows, from about 3,000 pixels.

Chat and research are not separate capabilities. Both use `ai:inference` with a
runtime `purpose` selector.

An `ai:inference` plugin returns its model from
`getLanguageModel(purpose, choice)`. `choice.model` is the model id the user
picked, and it wins over the plugin's own setting. To give the user something to
pick from, add `listModels()`: it resolves to an array of `{ id, name }`, with
optional `shortName`, `efforts` (the thinking levels the model takes, such as
`['low', 'medium', 'high']`), `defaultEffort`, `older` and `price`. A plugin
without it still works, and the picker shows the one model it is set to. Reject
with an error that carries the HTTP `status`, so a refused key can be told from a
server that is down.

If the vendor can search the web on the same key, add `searchWeb(request, options)`.
It takes and answers what an `ai:web-search` plugin does. The host calls it only on
the AI that is answering, and only when no search provider is connected.

If you know what a request cost, add `costOf(usage)`. It gets the tokens of one
request and the vendor's own usage object in `usage.raw`, and answers
`{ usd, estimated }`. Set `estimated` when you worked it out from a price list, and
return `null` when you do not know: the terminal then shows tokens instead of an
amount.

## What the host provides

Mark these as build externals. The host supplies its own instances at runtime,
so your bundle stays small and the WebGL chart engine is never duplicated:

- React
- `@pairlens/plugin-sdk` (hooks)
- `@pairlens/ui` (the design system, imported from the package root)
- `@pairlens/fast-financial-charts` and `@pairlens/fast-financial-charts-react`, version 3.
  A plugin built for 2.x, which imports `@pairlens/fast-financial-charts/react`, keeps working

## Two ways to ship

**The community tier.** Open a pull request that adds your source to the
Pairlens repo. The registry builds it, signs it and lists it in every
terminal's Plugin Store. No key to manage, no upload. Community plugins always
run in the sandbox, can bring panes, and can never trade. Start at
[submit a community plugin](/docs/submit-a-community-plugin).

**Self-published.** Sign packages with your own key and serve them from your own
registry. This is the path for trading connectors, React panels and private
distribution. See [publish to the registry](/docs/publish-to-registry).

## In this section

- **[Create a plugin](/docs/create-a-plugin).** Scaffold and run one locally.
- **[MarketAdapter API](/docs/marketadapter-api).** The interface every
  connector implements.
- **[Publish to the registry](/docs/publish-to-registry).** Sign and ship with
  your own key.
- **[Build a plugin pane](/docs/build-a-plugin-pane).** Give a sandboxed plugin
  a pane of its own, drawn by the terminal.
- **[Submit a community plugin](/docs/submit-a-community-plugin).** The folder,
  the checks and the pull request, from fork to Plugin Store.
- **[Community plugin security](/docs/community-plugin-security).** The seven
  checks between a pull request and a pane, and what they mean for your code.
- **[How plugin panes are sandboxed](/docs/plugin-pane-security).** The Remote
  DOM design from a security point of view: what crosses the worker boundary
  and how the terminal checks it.
- **[Agent interfaces](/docs/agent-interfaces).** Every way an AI agent can
  drive the terminal, and where the trading boundary sits.

## Sandboxed by default

Non-bootstrap plugins run in a Worker sandbox with a network allowlist derived
from the hosts they declare. Packages are Ed25519-signed against pinned keys,
and full trust is an explicit grant a user makes per plugin, never the default.
Community-signed packages never get that grant at all. See the
[security model](/docs/security-model), and
[community plugin security](/docs/community-plugin-security) for the community
tier step by step.
