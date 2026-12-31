<picture>
  <source media="(prefers-color-scheme: dark)" srcset="packages/design-system/logo/logo-on-dark.svg" />
  <img src="packages/design-system/logo/logo-on-light.svg" alt="Pairlens" width="300" />
</picture>

# Pairlens is a free trading terminal you can talk to

Crypto, perpetual futures, US stocks, prediction markets, on-chain tokens, memecoins and NFTs in one window, with professional charts and an AI assistant that can drive all of it. A desk like this usually costs thousands of dollars a year. This one costs nothing, your keys stay on your machine, and every line of it is public.

<a href="https://terminal.pairlens.finance"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/launch-dark.svg" /><img src="docs/assets/launch-light.svg" alt="Launch in browser" height="40" /></picture></a>&nbsp;
<a href="https://pairlens.finance/install"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/download-dark.svg" /><img src="docs/assets/download-light.svg" alt="Download for desktop" height="40" /></picture></a>

<a href="https://terminal.pairlens.finance"><img src="docs/assets/ask.svg" alt="What can I ask it? Go on, ask." width="100%" align="top" /></a><a href="https://terminal.pairlens.finance"><img src="docs/assets/demo.gif" alt="Pairlens in motion: Discover, the search opening a live BTC-USDT chart, the AI assistant asked to mark the important indicators and drawing them, and a market order placed on a paper account" width="100%" align="top" /></a><a href="https://terminal.pairlens.finance"><img src="docs/assets/ask-foot.svg" alt="" width="100%" align="top" /></a>

[Website](https://pairlens.finance) · [Docs](https://pairlens.finance/docs) · [Releases](https://github.com/Pairlens/trading-terminal/releases) · [Plugins](https://pairlens.finance/plugins) · [Charts engine](https://github.com/Pairlens/fast-financial-charts) · [X](https://x.com/pairlens)

[![CI](https://img.shields.io/github/actions/workflow/status/Pairlens/trading-terminal/ci.yml?branch=main&label=CI&style=flat-square&labelColor=14110d&color=ddb049)](https://github.com/Pairlens/trading-terminal/actions/workflows/ci.yml)
[![License: FSL-1.1-Apache-2.0](https://img.shields.io/badge/license-FSL--1.1--Apache--2.0-ddb049?style=flat-square&labelColor=14110d&color=ddb049)](LICENSE.md)
[![Runs on macOS, Windows, Linux and the web](https://img.shields.io/badge/runs%20on-macOS%20·%20Windows%20·%20Linux%20·%20Web-ddb049?style=flat-square&labelColor=14110d&color=ddb049)](https://pairlens.finance/install)
[![Desktop app built with Tauri 2](https://img.shields.io/badge/desktop-Tauri%202-ddb049?style=flat-square&labelColor=14110d&color=ddb049)](apps/desktop/)

> [!IMPORTANT]
> **Before you trade with real money, check that your Pairlens is the official one.** The only official repository is [github.com/Pairlens/trading-terminal](https://github.com/Pairlens/trading-terminal). The official web terminal runs at [terminal.pairlens.finance](https://terminal.pairlens.finance), and the official desktop app comes from [pairlens.finance/install](https://pairlens.finance/install) or our [Releases page](https://github.com/Pairlens/trading-terminal/releases).
>
> Forks and modifications are welcome, under a name of their own. We don't review them, so make sure you trust whoever made one before you connect an exchange account or a wallet to it.

## Why Pairlens

<a href="https://pairlens.finance/docs/workspaces"><img src="docs/assets/workspaces.webp" alt="Can I set it up my way? Move everything. A heatmap is dragged into a new column of an XRP board." width="58.3%" align="top" /></a><a href="https://pairlens.finance/docs/market-discovery"><img src="docs/assets/discovery.webp" alt="What is moving today? All of this. The Discover page, with the whole market, Fear and Greed and the biggest movers." width="41.6%" align="top" /></a>
<a href="https://pairlens.finance/docs/custom-python-indicators"><img src="docs/assets/indicators.webp" alt="Can I write indicators? In Python. SuperTrend in real Python beside a live chart, with a slider for each input." width="42.6%" align="top" /></a><a href="https://pairlens.finance/plugins"><img src="docs/assets/plugin-store.webp" alt="What if I only trade crypto? Mix and match. The Plugin Store, with exchanges, AI providers and themes to install." width="57.3%" align="top" /></a>

- **Bitcoin. Apple. One window.** Spot on OKX, Binance, Coinbase, Kraken and 10 more exchanges, perpetual futures on six, US stocks through Alpaca, event contracts on Kalshi and Polymarket, NFT collections on OpenSea, and on-chain tokens and memecoins across Solana, Ethereum, Base, Arbitrum, BNB Chain and Polygon.
- **Your keys never leave your machine.** Prices stream straight from the exchange to you, and your orders go straight back. API keys and wallet secrets live in your OS keychain on desktop, or in an encrypted vault in the browser. No Pairlens server sits in between.
- **One assistant for the whole terminal.** It opens from one button on every page, sees what you are looking at, and stays in the same conversation from the chart to the bots. It has 117 tools: read any market, drive the chart, write Python indicators and strategies, backtest them, deploy bots, build workflows and alerts.
- **Research that knows when it is wrong.** Ask about a company, a coin, an NFT collection or a whole sector. Your AI reads the terminal and the web for a few minutes and answers with charts, sources you can open and what speaks against it. Every report says how long it holds. The terminal checks the closes itself and tells you when it is out of date. Save it as PDF, Word or Excel, with charts you can still edit.
- **You are in charge.** A trade it prepares is a proposal until you confirm it. Your risk guardrails are enforced below the AI, not by it, and bots, alerts and workflows place their orders through the same guarded path.
- **It runs on the AI you already have.** Sign in with OpenRouter, use your ChatGPT plan in the desktop app, paste a key (OpenAI, Anthropic, Google Gemini, xAI, Groq, DeepSeek), or point it at a local model through Ollama or LM Studio. Requests go from your device straight to that provider. Pairlens sells no AI.
- **X, Reddit and YouTube next to your chart.** In the desktop app any website is a panel on your board. It moves to the next coin when your chart does, lists the coins a page talks about, and keeps a video playing in the corner while you trade.
- **Professional charts, no paywall.** They run on [Fast Financial Charts](https://github.com/Pairlens/fast-financial-charts), our own open source WebGL2 engine: 91 indicators, 42 drawing tools, 16 chart types. Write your own indicators in real Python, with pip packages, running on your machine.
- **Make it yours.** Panels, workspaces and 18 themes make whatever desk you want. Exchanges, AI providers, data sources and themes are plugins with a public SDK: install them from the Plugin Store, build your own, or run a private registry for your team. Only trade crypto? Switch off the rest, or leave it out of your build. What you can't change in the settings, you can change in the code.

## Get started

<a href="https://pairlens.finance/install"><img src="docs/assets/same-terminal.svg" alt="Browser or app? Same terminal." width="100%" /></a>

Three ways in, and none of them asks for an account:

- **In your browser, right now.** [terminal.pairlens.finance](https://terminal.pairlens.finance) runs the full terminal with nothing to install. On a phone, the same URL becomes a chart-centric mobile trading terminal. Six venues (KuCoin, MEXC, Bitfinex, Kalshi, KuCoin Futures, Kraken Futures) don't serve browsers and need the desktop app; the other seventeen plus DEXs work everywhere.
- **On your desktop.** The Tauri app for macOS, Windows, and Linux is the primary distribution: OS-keychain credential storage, background bots, and automatic updates. Builds are published on the [Releases page](https://github.com/Pairlens/trading-terminal/releases) as they ship.
- **From source, in about two minutes.** The only requirement is [Bun](https://bun.sh) ≥ 1.5 (plus the Rust toolchain for the desktop shell):

```bash
git clone https://github.com/Pairlens/trading-terminal.git
cd trading-terminal
bun install
bun run dev
```

That's it. No Docker, no `.env.local`. Open `http://localhost:3000`: market data streams directly from exchanges, everything persists locally, and optional cloud conveniences (sign-in, news, top coins, symbol logos) are served by the hosted Pairlens Cloud API, so a fresh checkout behaves exactly like the shipped app.

Prefer fully offline? `PAIRLENS_STANDALONE=1 bun run dev` turns off every cloud feature. The terminal is built to work without any Pairlens server.

## Explore the project

| Part                                                                       | What it is                                                                               |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [Terminal](apps/terminal/)                                                 | The trading terminal: TanStack Start SPA (React 19), modular panes, workspaces           |
| [Mobile terminal](apps/terminal/src/mobile/)                               | The phone shell: same codebase, same guarded order path, five-tab chart-first UI         |
| [Fast Financial Charts](https://github.com/Pairlens/fast-financial-charts) | WebGL2 charting engine built from scratch for financial data. Free, MIT, standalone repo |
| [Plugin SDK](packages/plugin-sdk/README.md)                                | Build connectors, themes, and AI providers; scaffold with `bun run create:plugin`        |
| [Plugin Registry](apps/registry/README.md)                                 | Self-hostable plugin distribution. Run a private registry for your company               |
| [CLI](apps/cli/README.md)                                                  | Markets and accounts from your shell, for scripts and AI agents: prices, signals, orders |
| [Desktop app](apps/desktop/)                                               | Tauri 2 shell with OS-keychain credential storage and strict network sandboxing          |
| [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)                  | Dev setup, pre-PR checklist, and how to report vulnerabilities                           |

## Connectors

Bundled on a fresh install. All 20 crypto exchanges, spot and futures, support both market data and trading:

| Type               | Connectors                                                                                                                        |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Crypto exchanges   | OKX, Binance, ByBit, Coinbase, Kraken, KuCoin, Gate, Bitget, MEXC, HTX, Crypto.com, Bitfinex, Upbit, Bitvavo                      |
| Perpetual futures  | Hyperliquid, Binance Futures, ByBit Futures, OKX Futures, KuCoin Futures (desktop app only), Kraken Futures (desktop app only)    |
| US equities broker | Alpaca                                                                                                                            |
| Prediction markets | Kalshi (desktop app only), Polymarket                                                                                             |
| NFT marketplaces   | OpenSea (reads on 6 chains, orders signed on Ethereum and Base; bring your own free key)                                          |
| DEX trading        | Jupiter (Solana), EVM DEX connector (Ethereum, Base, Arbitrum, BSC, Polygon)                                                      |
| DEX market data    | GeckoTerminal, DexPaprika                                                                                                         |
| NFT market data    | CoinGecko NFT (keyless fallback: floor, volume, supply, holders)                                                                  |
| AI inference       | OpenAI, Anthropic, Google Gemini, xAI, Groq, DeepSeek, OpenRouter (key or sign-in), ChatGPT plan (desktop), local or custom model |
| AI web search      | Tavily, Exa (bring your own key)                                                                                                  |
| Themes             | 18 bundled theme plugins                                                                                                          |

Anyone can build a connector by implementing `MarketAdapter` and publishing it to the plugin registry. See `packages/plugin-sdk/` and `bun run create:plugin`. Panes, indicators, themes and read-only data sources can also go straight into the official Plugin Store as [community plugins](apps/registry/community/README.md): one pull request, built and signed by the registry, always sandboxed.

## Architecture

```
DESKTOP APP (Tauri)
  Terminal SPA (webview)          ──direct WS/REST──►  Exchanges / DEXs / Brokers
  Market connector plugins
  Strategy engine (TS)
  Credentials in OS keychain

ALSO
  Web terminal (terminal.pairlens.finance)   Mobile terminal (same URL, < 768px)
  CLI (headless market interaction)          Plugin registry (self-hostable)
```

- **Terminal** (`apps/terminal/`): TanStack Start SPA (React 19). Market data streams directly from exchanges via market connector plugins; there is no intermediate market-data server. One codebase serves the desktop pane grid, the hosted web terminal, and the mobile shell.
- **Market connector plugins** (`packages/plugins/`): each connector implements the `MarketAdapter` interface and owns its exchange WebSocket/REST connections, candle buffers, and order routing.
- **Strategy engine** (`packages/strategy-engine/`): pure TypeScript signal math (EMA, ATR, breakout, pullback, mean reversion, regime detection), computed on demand by the terminal and CLI. No I/O.
- **AI assistant**: the agentic loop runs entirely client-side in the terminal, mounted above the routed content so one conversation spans every page (117 tools: market and chart control, portfolio reads, Python scripts and backtests, bots, workflows and alerts, research reports, confirm-gated trading). Mounted surfaces publish their own context and actions, so its abilities grow with what is on screen. Inference goes through provider plugins the user connects (a ChatGPT plan on desktop, an OpenRouter sign-in, an API key, or a local OpenAI-compatible server), straight from the device to that provider.
- **MCP server** (desktop, 0.14.0 or newer): Claude Code, Codex and other agents on your computer can use the terminal you have open: read markets, draw on the chart, read your accounts and place orders. It listens on 127.0.0.1 only and is off until you connect an agent under Settings, Agents. Every order asks you first, unless you let that agent go ahead for this session, for today or always. See the [docs](https://pairlens.finance/docs/use-pairlens-from-your-agent).
- **Charts**: [Fast Financial Charts](https://github.com/Pairlens/fast-financial-charts), a standalone MIT-licensed WebGL2 charting engine (own repo), consumed by the terminal as `@pairlens/fast-financial-charts` (the chart, without a framework) and `@pairlens/fast-financial-charts-react` (its React components). Svelte, Solid, Vue and Angular have a package each in the same repo.
- **CLI** (`apps/cli/`): headless access to the same connectors and strategy engine.
- **Plugin registry** (`apps/registry/`): distribution point for third-party plugins built with `packages/plugin-sdk/`.

Everything above runs without any Pairlens server. Optional cloud conveniences (sign-in, cross-device sync) are covered in [What's not in this repo](#whats-not-in-this-repo-yet).

## Development

| Command                    | What it does                                         |
| -------------------------- | ---------------------------------------------------- |
| `bun run dev`              | Terminal (Vite dev server)                           |
| `bun run dev:desktop`      | Tauri desktop app (requires Rust toolchain)          |
| `bun run dev:terminal`     | Terminal only                                        |
| `bun run dev:registry`     | Plugin registry only                                 |
| `bun run build`            | Build all workspaces (Turborepo)                     |
| `bun run typecheck`        | TypeScript strict check across all workspaces        |
| `bun run lint`             | ESLint across all workspaces                         |
| `bun run check-look`       | Colours and styles that are not in the design system |
| `bun run test`             | All TypeScript tests                                 |
| `bun run test:conformance` | Cross-connector market-data/order contract suite     |
| `bun run conformance`      | Same suite, live per-connector grid                  |
| `bun run format`           | Prettier format                                      |
| `bun run create:plugin`    | Scaffold a new plugin                                |

Run a single package's tests with `bun test packages/<name>`. Every git worktree gets its own derived dev ports, so multiple checkouts can run `bun run dev` in parallel.

### CLI

```bash
bun apps/cli/src/index.ts candles --pair BTC-USDT --timeframe 1h --limit 100
bun apps/cli/src/index.ts ticker --pair BTC-USDT --watch
bun apps/cli/src/index.ts signals --pair BTC-USDT --timeframe 4h
bun apps/cli/src/index.ts markets
```

See the [CLI README](apps/cli/README.md) for all commands and flags.

### Monorepo layout

Turborepo + Bun workspaces.

```
apps/
  terminal/                TanStack Start SPA (React 19)
  desktop/                 Tauri 2 desktop app, the primary distribution
  registry/                Plugin registry server (self-hostable)
  marketing/               Astro static site
  cli/                     Headless CLI
packages/
  plugins/                 Bundled plugins (connectors, inference, core, themes)
  plugin-system/           Plugin manager + capability resolver
  plugin-sdk/              SDK for third-party plugin authors
  create-pairlens-plugin/  Plugin scaffolding CLI
  market-engine/           MarketAdapter interface, CandleBuffer, WS utilities
  strategy-engine/         Deterministic signal engine
  workflow-engine/         User-defined automation workflows
  notification-engine/     Notification rules and delivery
  persistence/             Local/remote persistence adapters
  shared/                  Shared types (client/server API contract)
  ui/                      shadcn primitives in our look
  design-system/           The look: colours, components and rules, for the site and the terminal
examples/                  Example third-party plugins
```

## What's not in this repo (yet)

One piece of Pairlens is not in this repo: the **App Server**, a small backend that provides optional conveniences like sign-in, cross-device settings sync and market news. **It is not needed to run Pairlens.** Everything in this repo works fully standalone with local persistence, and we plan to publish the App Server's source in the future.

For development you don't need it either: `bun run dev` targets the hosted instance at `api.pairlens.finance` by default (falling back gracefully), auto-detects a locally-running App Server on `:4046`, and honors an explicit `VITE_APP_SERVER_URL`. `PAIRLENS_STANDALONE=1` opts out entirely.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for dev setup, the pre-PR checklist, and how licensing and the CLA work for contributions, and [SECURITY.md](SECURITY.md) for how to report vulnerabilities. Detailed architecture notes live in [CLAUDE.md](CLAUDE.md).

If Pairlens is useful to you, a star helps other traders find it.

## License

<a href="https://pairlens.finance/licensing"><img src="docs/assets/small-print.svg" alt="Where is the small print? We made it clear." width="100%" /></a>

Pairlens is source-available under the [Functional Source License](LICENSE.md) (FSL-1.1-Apache-2.0). In practice:

- **Free for you.** Use it, read it, modify it, and self-host it for yourself, your team, or your company, at no cost. The only thing you can't do is sell a competing commercial product or service built from it.
- **It becomes open source on a timer.** Each release converts to [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) two years after it ships. Whatever happens to us, the terminal you use stays free and forkable.
- **Charts are MIT.** The [Fast Financial Charts](https://github.com/Pairlens/fast-financial-charts) engine lives in its own repo under plain MIT, commercial use included.
- **The exchange library is MIT too.** [Fast Exchange Connectors](https://github.com/Pairlens/fast-exchange-connectors) talks to the exchanges, knows nothing about Pairlens and adds nothing to your orders. It lives in its own repo and on npm, so you can build on it as well. [See it run](https://pairlens.finance/connectors).

Why not plain MIT for everything? Because the point of Pairlens is to stay a free, transparent alternative to the big trading platforms, and the FSL stops one of them from taking the code and selling it back as a closed product. The reasoning is spelled out in [CONTRIBUTING.md](CONTRIBUTING.md) and on [pairlens.finance](https://pairlens.finance/licensing).

## Special thanks

[![As seen on Open Source Alternatives](https://www.opensourcealternatives.to/badge-osa.svg)](https://www.opensourcealternatives.to)
