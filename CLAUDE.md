# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What is Pairlens

AI-native trading terminal for crypto spot, perpetual futures, on-chain tokens, launchpad memecoins, prediction markets, NFT collections and US equities. **Desktop-first, but the browser is a shipped surface** — the primary distribution is a Tauri desktop app (`apps/desktop/`), and a hosted web terminal runs at `terminal.pairlens.finance` (the marketing site's main CTA). The browser build is a real product, not a dev harness; what it cannot do is bounded and explicit. Six connectors (KuCoin, MEXC, Bitfinex, Kalshi, KuCoin Futures, Kraken Futures) serve REST without CORS headers, so they declare `requiresDesktop` and refuse in a browser with a typed `PlatformRestrictedError` rather than presenting a dead chart. Desktop additionally gets the OS keychain, background bots, wake-blocking and native windows. Deterministic strategies generate signals, one AI assistant spans the whole terminal (see [The AI Assistant](#the-ai-assistant)), and user-configurable risk guardrails are enforced at the infrastructure level. The AI augments decisions but never overrides risk limits.

**Phones get the Mobile Trading Terminal.** Below 768px the same URL boots a chart-centric five-tab surface — Watchlist · Trade · Chart · Assistant · Discover — built from the same codebase, under `apps/terminal/src/mobile/`. It is a trading surface, not a shrunken dashboard: order entry with the same guarded order path, a full order book, drawings, the assistant, and the same connect-an-account flow. Architecture in [Mobile Terminal](#mobile-terminal).

**Credential storage is local-only.** Due to legal constraints, user wallets and exchange API keys must never be persisted on Pairlens servers. On desktop they are stored in the OS keychain (macOS Keychain, Windows Credential Manager, Linux Secret Service) via the `keychain_*` Tauri commands in `apps/desktop/src-tauri/src/credentials.rs`. On macOS that is the data protection keychain, which goes by the app's signature and never prompts: items still in the login keychain (0.10 and older) move on first use, and a build without the entitlements stays on the login keychain. Debug builds use a service name of their own. In a browser — the hosted web terminal and the phone — they live in the credential vault: AES-256-GCM ciphertext in localStorage under one data key, which every protector the user enrolls (a vault password, a passkey via PRF, Touch ID on macOS) wraps a copy of. Enrolling a protector is a precondition for the first credential, so a browser profile holds ciphertext or holds nothing, and a sealed vault throws rather than reporting a value as absent. That resists reading secrets off disk; it does not resist same-origin XSS, so desktop remains the strongest home for live-trading secrets. The frontend entry point is `apps/terminal/src/lib/keychain.ts` (vault internals in `src/lib/security/vault/`). The App Server database must not contain plaintext or encrypted user exchange credentials. AI provider keys follow the same device-only rule through the plugin secret store (see [The AI Assistant](#the-ai-assistant)).

**This repo is the public, source-available side of Pairlens — everything needed to run it.** It is licensed FSL-1.1-Apache-2.0 (each release converts to Apache 2.0 after two years; the external `@pairlens/fast-financial-charts` repo stays MIT). The one component whose source is not (yet) published is the App Server: a small optional backend for sign-in, cross-device sync, and a hosted AI proxy, developed in a separate private repo with plans to publish it. The terminal works fully standalone without it — auth is lean-in, persistence is local by default, and AI runs on the user's own provider (hosted AI is switched off in stock builds).

## Security incidents

If Pairlens is under attack (hostile traffic on the App Server, the plugin registry or the Vercel-hosted terminal and marketing site), open `SECURITY-PLAYBOOK.md` at the root of the private App Server repository first. It holds the rules of engagement (contain first, harden after), the attack switches, the standing approvals, the attack dashboard and the 15 minute watchdog. Incident details stay in that private repo, not here: this repository is public.

## Commands

```bash
bun install                    # Install all workspace dependencies (Bun 1.5; `packageManager` in package.json is what CI and Railway use)
bun run dev                    # Terminal (App Server: local :4046 if running, else Pairlens Cloud)
bun run dev:terminal           # Terminal only
bun run dev:marketing          # Marketing only
bun run dev:registry           # Plugin registry only
bun run dev:desktop            # Tauri desktop app (requires Rust toolchain)
bun run build                  # Build all workspaces
bun run build:terminal         # Build terminal only
bun run build:marketing        # Build marketing only
bun run typecheck              # TypeScript strict check across all workspaces
bun run lint                   # ESLint across all workspaces
bun run check-look             # Nothing of the look before December 2026 has come back
bun run test                   # Run all TS tests
bun run format                 # Prettier format
bun run release patch          # Bump desktop version + tag (triggers Release workflow)
```

### Running individual tests

```bash
bun run --cwd packages/plugins test          # Connector conformance + parser/order tests (largest suite, network off)
bun test packages/market-engine              # Market engine tests
bun run --cwd apps/terminal test             # Terminal unit tests (each file starts fresh: no leftovers of another)
bun test packages/strategy-engine            # Strategy engine tests
bun test packages/plugin-system              # Plugin system tests
bun test packages/persistence                # Persistence adapter tests
bun test packages/shared                     # Shared package tests
bun test packages/design-system              # Contrast in all 18 themes, asset colours, component markup
bun test apps/marketing                      # Plugin list, chart counts and docs search match the product
bun test apps/cli                            # CLI integration tests
```

### CLI — interact with markets from the command line

```bash
bun apps/cli/src/index.ts candles --pair BTC-USDT --timeframe 1h --limit 100
bun apps/cli/src/index.ts ticker --pair BTC-USDT --watch
bun apps/cli/src/index.ts orderbook --pair BTC-USDT --levels 20 --watch
bun apps/cli/src/index.ts signals --pair BTC-USDT --timeframe 4h
bun apps/cli/src/index.ts setup                # by hand, once, before any order
bun apps/cli/src/index.ts order --pair BTC-USDT --side buy --size 0.001 --mode paper
bun apps/cli/src/index.ts markets
```

## Architecture

### System Overview

```
DESKTOP APP (Tauri)                       OPTIONAL CLOUD (not in this repo)
  Terminal SPA (webview)                  App Server (port 4046) — auth, sync, AI proxy
  Market connector plugins (direct WS)
  Strategy engine (TS)
  Local credential store (OS keychain)

ALSO AVAILABLE
  Hosted web terminal (terminal.pairlens.finance, Vercel) — 17 of 23 venues
  Mobile terminal — the same URL below 768px (apps/terminal/src/mobile/)
  CLI (bun apps/cli/src/index.ts)
  pairlens.finance (marketing, Vercel)
```

**App Server** (optional; the backend whose source isn't published yet — see "What is Pairlens" above): the REST API the terminal talks to when signed in — auth (BetterAuth email OTP), remote persistence, AI proxy, and external-data endpoints (news, top coins, symbol logos, ...). Reached via `apps/terminal/src/lib/api.ts` (`VITE_APP_SERVER_URL`, default `http://localhost:4046`; production `https://api.pairlens.finance`). It never stores exchange credentials and never touches exchange market data or trading — AI routes receive market data from the Terminal (pushed in request body), and the App Server itself opens ZERO exchange connections. The capture jobs that used to be its two narrow exceptions live in a separate private **Market Data Collector** service (`github.com/juanignaciomolina/pairlens-market-collector`) writing to the same Postgres the App Server reads: the instruments-index sweeper fetches public **listings metadata** (which pairs each venue lists — spot pairs and, since snapshot schema v2, the futures venues' linear-perp contracts) via stock ccxt, compiled into the discovery snapshot the terminal downloads at idle — never prices, books, candles or trades, never with credentials, never on a user's behalf; and the liquidation collectors hold the public liquidation streams of Binance Futures and Bybit, with the App Server serving the prints back only aggregated into price and minute buckets (`/api/liquidations`, 72h retention, with a per-venue `completeness` flag because Binance samples one order per symbol per second and Bybit pushes everything) — they exist because no client can hold a three-day window of a venue-wide stream. The collector deploys once in the US and once in the EU, each owning the sources its region can reach (Binance/Bybit geo-block US datacenter IPs).

**Terminal** (`apps/terminal/`): TanStack Start SPA. Connects to App Server for REST. Market data streams directly from exchanges via **market connector plugins** (OKX, Binance, ByBit, Coinbase, Kraken, and 9 more CEXs, plus broker/DEX connectors) — no intermediate server. The `MarketDataProvider` wraps the plugin system for candle, ticker, and orderbook subscriptions. One codebase serves two shells: the desktop pane grid, and the mobile terminal below 768px.

**CLI** (`apps/cli/`): Bun-based CLI for headless market interaction. Uses the same connector plugins and strategy engine as the terminal.

### Mobile Terminal

Below 768px the terminal renders a different shell. `apps/terminal/src/routes/_terminal.tsx` branches on `useViewportMode()` and returns `<MobileTerminalRoot />` in place of the whole desktop subtree (rail, top bar, `<Outlet />`) — so on a phone no desktop chrome and no child route component ever mounts. The gate is a pre-hydration inline script (`lib/viewport-mode-script.ts`, put on the page by `__root.tsx`) that stamps `html[data-viewport]`, read back through `useSyncExternalStore`: correct on the first render, so a phone never paints a desktop frame. Every global provider sits above the branch, which is what lets a live resize swap shells without dropping plugins, sockets or the watchlist store.

Everything mobile lives under `apps/terminal/src/mobile/` — `stage/`, `primitives/`, `chart/`, `panels/`, `screens/`, `install/`, `boot/`, `lib/`, plus the shell files at the root of that directory. The rules that hold it together:

- **NFTs are desktop-only for now** (`mobile/lib/desktop-only-classes.ts`, read by the shell's seed AND the route sync): the phone could chart a floor, but the class is the ladder, the trait floors and the sweep ticket, and half of that on a 402px screen is a worse answer than an honest redirect. Delete the entry when mobile NFT panels ship.
- **Five destinations, one chart.** The tabs are local state, not routes — router-driven tabs would either unmount the chart or need a keep-alive hack, and local state is what ports to a native app. `/pair/$pair` stays canonical; `use-mobile-route-sync.ts` rewrites it on every focus change and redirects the desktop-only routes back with a single toast. Panels are sheets layered over a chart that never unmounts, and tapping the chart dismisses whichever one is open.
- **The stage moves things, React does not** (`mobile/stage/`). A tab change measures where everything was (`getSnapshotBeforeUpdate` in `stage-root.tsx`, the reason it is a class) and plays the move with plain DOM before the first paint; sheets follow the finger through `sheet-pull.ts`. There is no drawer library. Screens pushed over a tab go through `pushOverlay(entry, from)`: `from` is the element that was pressed, and the screen grows out of it. The two pickers are peers and swap instead of stacking (`lib/overlay-stack.ts`).
- **Separable.** Nothing outside `src/mobile/` imports from it, with three sanctioned exceptions: `routes/_terminal.tsx` (the branch), `components/onboarding/spotlight/onboarding-spotlight.tsx` (onboarding lives outside `_terminal` and reads the same viewport gate), and the `@import` in `styles.css`. `mobile/__tests__/separability.test.ts` fails loudly on a fourth. That one-way edge is what makes a native app or a browser extension a re-host rather than a rewrite.
- **Installing is a guide** (`mobile/install/`). `install-way.ts` reads which browser this is and names the button it really has: Apple moved Safari's in iOS 26 and again in 27, so check their guide when a new iOS ships. An app on an iPhone's Home Screen has storage of its own (nothing comes along but what sync brings) and Safari deletes a site's storage after seven days without a visit; on Android the app and the browser share everything. `install-banner.tsx` offers it from the first visit, in a strip at the top of all five tabs, until Pairlens runs as an app or somebody closes it. The strip takes its own room by raising `--pl-lid` on the stage, so anything that starts at the top edge must start from `--pl-safe-top` (or `--pl-lid`), never from 0.
- **A start shows the first screen before there is code** (`mobile/boot/`, `lib/boot-screen.ts`). From an iPhone's Home Screen every start used to be seconds of black. Now three things take over from one another in the same place: a picture iOS shows while it starts its web view (`scripts/launch-images.ts`, one per screen size), the outline of Discover or of a market's chart, which a build writes into the page (`scripts/fix-spa-shell.ts`) and an inline script fills with the words of the last visit, and the real screen, which calls `endBoot`. The outline wears the classes of the real screens, so a change to the tiles, the tab bar or the stage's ghost belongs in `boot-outline.tsx` too: `scripts/e2e/phone-start.smoke.ts` compares the places, and `head-of-the-page.test.ts` goes red until the pictures are drawn again (`scripts/draw-launch-images.ts`). It never shows a price, an account or anything else that can be out of date.
- **What a start downloads is decided in `scripts/client-chunks.ts`.** Libraries, the terminal and the phone's shell are a file each, so a phone needs nine files where it needed 486. A page of the desktop is a `desktopPage(...)` (`lib/desktop-page.ts`), which a phone never fetches; what can wait until the terminal stands goes behind `useSettled()`; and `scripts/ask-ahead.ts` has the page ask for the first files before any code runs. Do not give a page a group of its own when it shares modules with others: whoever needs one small module of it then fetches all of it. `PAIRLENS_CHUNK_REPORT=1` makes a build write down what is where.
- **No `await` outside a function**, in the terminal or in a package it uses. Safari's engine hands over a file before it has run when two that share it are asked for at once and an `await` at the top of a module came before them: phones opened on "This screen hit an error". Chromium and Playwright's WebKit do not show it, so the build reads its own files and refuses (`scripts/no-top-level-await.ts`). The language is `languageReady` in `lib/i18n.ts`, and `getRouter` waits for it; tests wait in `src/test-utils/words.ts`.
- **No `stateScope`.** The mobile `ChartTerminalProvider` is mounted without one, so timeframe and drawings persist to the desktop's own keys — a level drawn on the phone is there on the laptop.
- **Credentials take the identical path.** The mobile connect flow mounts the same wizard, the same vault gate and the same keychain writes as the desktop Accounts page; both drive one shared hook, `hooks/use-connect-wizard-state.ts`. Orders go through the same guarded `placeOrder`.
- **A long list draws what is in view.** Rows of one height go through the virtualizer. Cards that differ in height wear `.pl-far` (`mobile.css`: `content-visibility`, with `--far` as a guess at their height), which took Predictions from 30 to 60 frames a second in WebKit. They come onto the page a few at a time, after the screen has grown (`useFillingIn`): a hundred at once stop the transition for a quarter of a second. Check a list there and not only in Chromium, which hides this.
- **No per-tick renders in chrome.** Only the leaves that draw a live number may subscribe to the streaming contexts: the price readout, the chart, the order-book strip and screen, and the live cell of a market row. Everything else reads chart config or refs. `__root.tsx` carries a dev-only render counter for checking it.

The marketing site sends phones there too: "Launch in browser" is the same link at every width, so the shell is the terminal's own decision, and the phone section of the home page (`apps/marketing/src/components/home/PhoneTour.tsx`) carries a QR code of the terminal's address for whoever reads it on a computer.

### Signal Pipeline

Exchange WS → Market connector plugin → CandleBuffer → consumers compute signals **on demand** with `@pairlens/strategy-engine` (pure functions over the candle buffer). Consumers: the chart pane's Signals strip (`scanSignals` in `apps/terminal/src/hooks/use-candle-stream.ts` — historical scan on snapshot + bar close), the assistant's market tools (`apps/terminal/src/lib/copilot/market-tools.ts`), its `deep_research` tool, and the CLI `signals` command. Connectors do NOT push signals on candle close.

### Market Connector Plugins

Market connectors are standard plugins that implement the `MarketAdapter` interface from `@pairlens/market-engine`. Each connector connects directly to exchange WebSocket and REST APIs from the client process (terminal or CLI). No intermediate server.

**Bundled plugins** (available on fresh install):

- **CEX** (14, all read + trade, all on [our own library](#our-own-exchange-library): `packages/plugins/src/exchange-connector/` makes the plugin of it, with the `cex-connector` shell in `packages/plugins/src/cex-connector/`, which is no plugin itself): OKX (regional routing US/EU/global + per-credential account entity), Binance, ByBit (blocked in the US, ByBit EU for the EEA), Bitvavo (accounts in the EEA; browser accounts too; no paper of any kind), MEXC (no trigger orders), KuCoin (blocked in the US, KuCoin EU for the EEA), Gate, Coinbase, Bitget, Kraken, HTX, Crypto.com, Bitfinex, Upbit (no trigger orders; an exchange of its own in Singapore, Indonesia and Thailand).
- **Broker**: Alpaca (US equities, requires API keys; standalone connector, not the CEX factory)
- **DEX**: Jupiter (Solana; also serves Orca/Raydium CLMM LP position reads), EVM DEX connector — one factory that emits 5 chain plugins (Ethereum, Base, Arbitrum, BSC, Polygon) with swaps via KyberSwap routing plus Uniswap/Pancake v3 LP reads AND writes (collect/decrease/increase against pinned NFPM deployments), `lifi-bridge-connector` (EVM-to-EVM bridging via LI.FI: `market-data:bridge` quotes/status + `trading:bridge` guarded execution), and `helius-rpc-provider` (`rpc:solana`, BYOK Helius key with public-RPC fallback; its endpoint is wired into the Jupiter connector at runtime)
- **Futures** (6, linear perpetual swaps, all on [our own library](#our-own-exchange-library)): Binance Futures (`exchange-connector/binance.ts`, next to Binance spot and with its key; its prices reach a browser; `maxLeverage: 125`), ByBit Futures (`exchange-connector/bybit.ts`, next to ByBit spot and with its key; browser-capable; US refused; prices and paper only for the EEA, because ByBit EU has no futures (`accountGeoCheck`); `maxLeverage: 100`), OKX Futures (`exchange-connector/okx.ts`, next to OKX spot and with its key, its three companies and its demo accounts; deliberately NO geoCheck, because every company serves the public swap feed and says at order time who may trade; `BTC-USDT-USDT`, and `BTC-USD-USD` for the X-Perps, which are all a European account may trade; `maxLeverage: 100`), KuCoin Futures (`exchange-connector/kucoin.ts`, next to KuCoin spot and with its key; `requiresDesktop`; US refused; integer contract counts with a per-market `contractSize`; on paper KuCoin only looks an order over; `leverageOnOrder`; `maxLeverage: 125`) and Kraken Futures (`exchange-connector/kraken.ts`, next to Kraken spot and with its key; `requiresDesktop`; `BTC-USD-USD`; on paper Kraken only looks an order over; `maxLeverage: 100`). A perpetual has a 3-segment `BASE-QUOTE-SETTLE` pair key, sizes are contract counts, and its markets table is kept as `${exchangeId}:swap:v1`, never colliding with spot's `:v2` (which is what lets OKX Futures share its spot venue's id). The manifest, the listings and that table are still in `packages/plugins/src/ccxt-futures-connector/`, next to the factory for ccxt that only the nightly comparison uses now. Binance, ByBit, OKX, KuCoin and Kraken futures declare `metadata.credentialAlias` naming their spot venue, so one API key provisions both connectors. The old keys of Kraken Futures open nothing any more: `takenOverBy` in `CREDENTIAL_SCHEMAS` keeps such an account on the Accounts page, with the way to the new one. **Hyperliquid** (`exchange-connector/hyperliquid.ts`, browser-capable, `BTC-USDC-USDC`, one contract is one coin, `maxLeverage: 40`) connects with an account's address (`apiKey`) and the private key of an API wallet (`apiSecret`, 180 days at most, cannot withdraw); paper is its test network, whose prices are its own; with the US as country it opens nothing and still closes (`tradeGeoCheck`).
- **Predictions** (2, event contracts): Kalshi (`exchange-connector/kalshi.ts`, on [our own library](#our-own-exchange-library); `requiresDesktop` because its API 403s any foreign `Origin`; API Key ID + PEM, Ed25519 or RSA; paper is its demo site, with keys of its own; limit-only; 1m/1h/1d) and Polymarket (`exchange-connector/polymarket.ts`, on the same library; browser-capable, signed with the user's Ethereum wallet for the account that wallet has at Polymarket, live-only, market + limit, 1m/5m/1h/1d, refuses US at trade time). The manifest and the words both share are in `packages/plugins/src/prediction-connector/`, next to the runtime for ccxt that only the nightly comparison uses now. Instruments are outcomes priced 0..1 (UI shows cents); each outcome is its own instrument, so `OrderParams` is unchanged and sizes are contract counts.
- **NFTs** (2, collections as books): `opensea-nft-connector` is the primary and the only connector serving BOTH halves of its class, because OpenSea is the one NFT venue that answers market data AND takes a signed order over an API a browser can call (key rides in `x-api-key`, allowed on the preflight; the response reflects the origin, so no proxy anywhere). Its `apiKey` is plugin CONFIG and `required` (there is no keyless OpenSea tier to degrade to); the WALLET is provisioned separately through `initialize` exactly as for the DEX connectors (`metadata.walletChain: 'ethereum'`). Reads span 6 chains (`NFT_CHAINS`), signing spans `TRADABLE_CHAINS` = Ethereum + Base only, and Solana is refused BY NAME at order time (OpenSea indexes it, but its Solana orders are not Seaport). `trading:orders` declares `sideEffect: true` so a failed placement is never retried against a fallback. `coingecko-nft-provider` is the keyless fallback at priority 6: collection state only (floor, volume, supply, holders) on every chain, and it THROWS on every other action rather than returning null, because null would be an answer. Seaport 1.6/1.5 deployments, the OpenSea conduit key and its conduit are pinned in `seaport.ts`, all confirmed by `eth_call` on both chains, and the conduit is re-read at run time before any approval.
- **DEX data providers** (read-only, keyless): GeckoTerminal (primary, priority 5), DexPaprika (priority 6, desktop-only: no CORS header), DexScreener (priority 7, `market-data:pool-stats` only). DexScreener exists for one reason: it publishes both-side pool reserves over open CORS, so the browser gets them. The resolver picks one provider per capability and GeckoTerminal answers stats without per-side reserves, so `apps/terminal/src/hooks/use-pool-stats.ts` fetches DexScreener DIRECTLY for the primary's own pool address and merges only the null fields (`lib/dex/pool-stats-merge.ts`: fill never overwrites, identity and `source` stay the primary's, and a supplement about a different pool is refused). It refuses `trades`/`pools`/`networks` rather than answering null, and serves no candles: DexScreener has no OHLCV.
- **Options data** (read-only, keyless): `deribit-options-provider` answers `market-data:options` for BTC, ETH, SOL, XRP, HYPE, TRX and AVAX, stamped `cex-futures`. Any other coin is `available: false`, which is an answer and not an error. Deribit is not a venue here: nothing trades on it.
- **AI inference** (the user's own AI, the only AI path in a stock build): Groq, OpenAI, DeepSeek, Anthropic, OpenRouter (key, or its OAuth PKCE sign-in), xAI, Google Gemini, `chatgpt-inference` (the user's own ChatGPT plan, desktop only, see [The AI Assistant](#the-ai-assistant)), and `local-inference` (Ollama, LM Studio, any OpenAI-compatible server; an address and no key). xAI, Gemini and local ride one factory, `packages/plugins/src/lib/openai-compatible-provider.ts`
- **AI web search** (bring-your-own-key): Tavily, Exa
- **Core**: `pairlens-core` (instrument discovery, panels, workflow step types), `pairlens-intelligence` (shown as "Pairlens Cloud": discovery, search, symbol logos, news and liquidation data. It declares NO AI capability unless the build sets `VITE_PAIRLENS_HOSTED_AI`, see [The AI Assistant](#the-ai-assistant)), and the six asset-class families, each shipping its own panes plus its own workspace presets so a deployment that drops the family drops both: `pairlens-predictions` (the event board, outcome ladder, basket ticket, `events` browser and `prediction-positions`, plus the prediction desk, the race board and the `template:prediction-discovery` home board), `pairlens-cex-futures` (funding matrix, basis, open interest, funding belt, liquidation map, margin health, risk controls, `expected-move` and `futures-positions`, plus the perps desk, carry and risk boards), `pairlens-dex` (pool and route panes, LP panes, the cross-chain ladder, plus the on-chain boards), `pairlens-memecoins` (the four launchpad columns `meme-new`/`meme-graduating`/`meme-graduated`/`meme-legendary` plus token stats, flow and safety, and the `template:memecoin-discovery` home board), `pairlens-equities` (session clock, Level 1, company, your-position and the calendars, plus the stock boards) and `pairlens-nfts` (15 panes: the chain rail, rankings, market strip, movers, mints and the whale tape on Discovery; the collection header, two-sided ladder, listings, offers, sales, items, trait floors, ticket and holdings on the board, plus the NFT desk, the Collector board and the two Discovery layouts). There is deliberately no `nft-chart` pane: a floor over time is a candle series, so the connectors serve `market-data:candles` and the boards mount the ordinary `chart` pane. Every family is zero-capability except `pairlens-memecoins`, which has a data sibling in `memecoin-data-provider` (see Memecoins below). Panes owned by a family are keyed bare in saved layouts, so all six ids are in `FIRST_PARTY_PLUGIN_IDS` (`lib/layout/pane-registry.ts`). `basic-symbols` is deprecated (absorbed into pairlens-core, kept for registry back-compat).
- **Themes**: 18 `theme:override` plugins

**Plugins ship their own workspace presets.** `PluginManifest.contributes.workspaces` (`ContributedWorkspace` in `packages/shared/src/plugin-types.ts`) carries store templates and route-menu presets: an id, store copy, browse facets, an optional `context`/`routeMenu`/`menuLabel`, a `pairDefault`, and a structural layout. Each asset class's pair default lives with its family plugin, so disabling the family removes its layouts from the Workspace Store, the workspaces menu and Discovery live. Terminal side: `lib/workspace-store/workspace-template-registry.ts` (a `DynamicPaneRegistry` twin, registered in `pairlens-provider.tsx` onActivated / unregistered on deactivate + uninstall; bootstrap contributions verbatim, third-party sanitized with the community-mapping caps), merged into the store by `use-workspace-templates.ts` and into route menus by `lib/layout/use-route-presets.ts` + `mergeRoutePresets` in `catalog.ts`. One thing is NOT reactive and must not become so: `lib/layout/workspaces/pair-workspace.ts` imports each class's raw geometry statically from the plugin package's leaf `workspaces.ts` module, because `defaultPreset` seeds the layout reducer on first paint, before any plugin activates.

**Plugin families.** Every official manifest stamps `metadata.family` with a `PluginFamilyId` from `packages/shared/src/plugin-families.ts` (`core`, `intelligence`, `themes`, `ai-byok`, `cex-spot`, `cex-futures`, `dex`, `equities`, `predictions`, `nfts`). A family is presentation plus policy only: plugin ids, capabilities and persisted state are unaffected. It buys two things. A deployment can drop a whole asset class with `VITE_PAIRLENS_DISABLED_FAMILIES` (excluded families are never seeded into the ledger, never installed at boot even with a stale ledger row, never listed in the Plugin Store, and refused by `reinstallBundledPlugin`; `core` and `intelligence` are `required` and refuse exclusion). And the Plugin Store's Installed tab groups by family with an enable/disable-all switch per non-required family, which just drives the existing per-plugin ledger toggle. The filter only ever touches plugins whose ledger source is `bootstrap`, so a user's own plugins are never family-filtered. `pluginFamilyOf(manifest)` resolves the explicit stamp first, then falls back to capability shape; null means unfamilied, which is never filtered.

**Bundled plugins are real install units, and that is the USER-level asset-class control** (the env var above is the DEPLOYMENT-level one). Uninstalling a bundled plugin goes through one shared helper, `apps/terminal/src/lib/plugins/uninstall-plugin.ts` (manager → ledger tombstone → module-cache evict → network-grant revoke → App Server state → capability pins), used by the Installed tab, the Store and the product page; `pairlens-core` is refused inside the helper, not just hidden in the UI. Installing one again goes through `bootstrap-reinstall.ts`, which installs the factory straight from `BOOTSTRAP_PLUGINS` and calls `reviveBootstrapEntry` to lift the tombstone, so a bundled plugin never gets rewritten as a `registry` source. The Store lists tombstoned bundled plugins alongside registry ones (offline too) so they always have a way back. Compliance recipe: dropping predictions is uninstalling `pairlens-predictions` + `kalshi-market-connector` + `polymarket-market-connector`, and dropping NFTs is `pairlens-nfts` + `opensea-nft-connector` + `coingecko-nft-provider`; same shape for any class.

**A new version of a plugin is on trial until it has started on this device** (`lib/plugins/first-starts.ts`, storage in `module-cache.ts`). What the loader brings in is written down only once it runs (`keep()`), and a downloaded update keeps the version before it beside it until its first start has gone well: one that does not load or does not activate puts that version back. When that one does not start either, the cause is something else (a missing key, no connection), so nobody is blamed. Never write a plugin's code over the copy that works before the new one has run, and go through `manager.installAndActivate`, which brings the old one back. Built-in plugins are never updated from a registry (`plugin-updates.ts`).

**Third-party connectors** can be installed from the Plugin Store at runtime. Any developer can build a connector by implementing `MarketAdapter` and publishing to the registry.

**Community plugins** (`apps/registry/community/`) are published by PR: source lives in the repo, CI validates it (schema, capability policy — no `trading:*` — namespace ownership, build + size cap), and the registry builds + signs it at startup with a separate community key (`REGISTRY_COMMUNITY_SIGNING_KEY`, dev fallback committed at `apps/registry/keys/dev-community.key`). Terminals pin community keys as a distinct tier (`publisherKeyTier` in `packages/shared/src/publisher-keys.ts`) and clamp anything community-signed to the sandbox — the full-trust grant is never offered. See `apps/registry/community/README.md`.

**The registry build is an attack surface.** `bun build` runs `with { type: 'macro' }` imports at build time (`--no-macros` works since Bun 1.5; before it, it was ignored), and file-loader imports and `import.meta.glob` can copy any readable path into the output. So `apps/registry/src/community-policy.ts` parses submission source with the TypeScript compiler BEFORE building (no import attributes, `require`, `module`, `import.meta`, dynamic `import()`, or value imports from outside the folder except `@pairlens/plugin-ui`; no symlinks, `package.json`, nested tsconfig, dotfiles), the build runs in a child process with an empty env and `--no-macros` into a temp dir, and the output is scanned with es-module-lexer for any leftover import. Do not loosen those checks without replacing them.

**Community plugins bring panes as remote panels.** A manifest panel with `render: 'remote'` renders in the sandbox worker with `@pairlens/plugin-ui` (`packages/plugin-ui/`: Preact + Remote DOM, bundled INTO the plugin, about 23 KB brotli) and streams a mutation tree to the terminal. The host never imports Remote DOM: `lib/plugins/remote-ui/remote-tree.ts` validates every record against the closed element schema in `packages/plugin-ui/src/schema.ts` (25 `pl-*` elements, props rebuilt by `checkProp`), `remote-session.ts` enforces the budgets (commit rate, bytes, nodes, depth, heartbeat, gesture-gated intents), and `components/remote-ui/` draws it with `@pairlens/ui`. A plugin whose panels are ALL remote stays sandboxed (`pluginRequiresFullTrust`); statusBarItems, settings and React panels still need full trust. Community modules load hardened (`sandbox/code-lock.ts`: eval, Function constructors, string timers and blob URLs locked, verified before import), and only the hosts/panes/context the user approved at install (`ledger.consent`, `plugin-consent.ts`) are honored, so an update asking for more runs inside the old grant until reviewed in the Installed tab. Reference submission: `apps/registry/community/pairlens-example-panel/`.

### Fetching, and what is asked ahead of time

- **Discovery asks for the asset classes nobody has opened yet.** `components/discovery/discovery-warmer.tsx` decides when (`lib/warm-rounds.ts`: one class at a time, slowest first, never in a hidden window, plus the tab under the pointer) and `discovery-warmers.tsx` decides what: `PANEL_READS` maps a panel type to a component that runs the panel's OWN hooks and draws nothing. The query cache knows an answer by its key, so a warmer that asks with one different argument is a second request and a panel that still waits. Keep the arguments in the shared hook or module (`hooks/use-dex-board.ts`, `news/news-wire.ts`, `futures/interest-targets.ts`), never in both places. A new panel on a Discovery board needs a line in `PANEL_READS`, or in `NOT_AHEAD` in `discovery-warmers.test.ts` with the reason: the test fails until it has one.
- **Never key a query on `pluginStateVersion`.** It moves on every install, activation and setting, so a start fetched the same list up to seven times. Key it on who answers (`hooks/use-answering.ts`).
- **One request, many readers.** Panels that want parts of the same answer share it below them: `useBulkTickers` (one query per venue), `packages/plugins/src/lib/shared-reads.ts` (a venue's open interest, the App Server's list of pairs), `lib/session-token.ts` (who is signed in).
- **GeckoTerminal's budget has a front of the line** (`geckoterminal-data-provider/rate-limiter.ts`): the chart and the pool on screen are `high` and cut the waiting short, a list is `normal`, and the chains nobody is looking at are `low`, which never takes a place of the burst.
- **An App Server GET carries no `Content-Type`**: it bought every read a CORS preflight. And pictures in lists go through `components/panes/near-image.tsx`, which waits until they come near the view. Where the source only has originals (Polymarket's event pictures go up to 3277 by 4096 pixels) use `small-picture.tsx` next to it: it draws a copy of the size on screen once and lets the original go. A hundred originals in one list were 440 MB, and Safari unpacked them again while it scrolled. A story's picture goes through `components/news/story-image.tsx`, never through its `bannerImage` directly: the App Server makes two small copies (320 and 960 pixels wide), and the publisher's original, up to three megabytes, is what is tried when a copy does not come.

### Memecoins

A sixth `InstrumentClass`, `memecoin`, venue-bound exactly like `dex` (identity is chain + mint, id grammar `address-QUOTE`). It is a separate class from `dex` because the DESK differs, not the plumbing: a pool is read in reserves, fee tier and price impact, a memecoin in market cap, curve progress, buys against sells and whether the deployer can still mint. Routing, connectors and the guarded order path are the DEX ones unchanged — `IMPLIED_CLASSES` in `market-ref.ts` says a venue serving `dex` serves `memecoin`, so no connector manifest restates it.

**The board is four columns** (`template:memecoin-discovery`): New / Graduating / Graduated / Legendary, 25% each, one pane type per column so a trader who only works graduations can put that pane on a board of their own.

**No backend, by design.** `market-data:launchpad` (`packages/plugins/src/memecoin-data-provider/`) reads keyless public APIs straight from the client, so every user spends their own per-IP budget:

- **New / Graduating / Graduated** — `datapi.jup.ag/v1/pools/gems` (primary, `gems-client.ts`) publishes `bondingCurve` completion computed by the venue running the curve. It is **undocumented**, so `lite-api.jup.ag/tokens/v2/*` (`jupiter-client.ts`) is the fallback and every column falls through to it on any failure. Both are already covered by the `*.jup.ag` CSP baseline and Tauri HTTP scope.
- **Legendary** — CoinGecko `coins/markets?category=meme-token`. Cross-chain, and the only trustworthy market cap: a DEX reported BONK at over $1T. Its 429 carries **no CORS header**, so a bare `TypeError` from that host is classified as a throttle via `providerThrottleFromNetworkError`.
- **Legendary rows are resolved to a real contract** (`legendary-links.ts`) so they open like any other row. CoinGecko's `coins/list?include_platform=true` is the coin-id → contract map (~1.1 MB gzipped, cached 7 days; never match on ticker, GIGACHAD is three tokens). Most coins list several chains and all but one is a bridged wrapper, so the chain is chosen by **measured liquidity** via one DexScreener batch, cached 24 h. No fixed chain order works: BONK is Solana-native and SPX6900 is Ethereum-native. Liquidity is keyed `chain:address`, never address alone (PEPE's ETH contract also resolves on PulseChain), and DexScreener is batched PER CHAIN because a Solana mint sent alongside EVM addresses returns no pairs at all. Every candidate measuring zero → no link, rather than a guess.
- **The chart is mint-keyed, not pool-keyed.** `datapi.jup.ag/v2/charts/{mint}` (`jupiter-dex-connector/chart-client.ts`) serves `market-data:candles` for the `jupiter` venue at priority 4, outranking GeckoTerminal's wildcard 5 there and nowhere else. This is a correctness fix before it is a speed one: a token still on its curve has NO AMM pool, so `resolvePool` returns nothing and the chart is blank for exactly the tokens the New and Graduating columns surface (measured 2026-08-26: GeckoTerminal answered 0 pools for three mints under an hour old, this endpoint answered candles for all three). It also costs one request where the pool path costs two serialized ones against the same 30/min budget. `from`/`to` are MILLISECONDS (seconds answer `200 {"candles":[]}`, a silent empty chart) and `candles` is required (missing answers 400); `time` on a bar is SECONDS. Intervals run `1_SECOND`..`1_WEEK` but `5_SECOND` is refused; `2h`/`3d`/`1M` have no counterpart and fall through rather than being approximated. Undocumented, same standing as gems, so a failure throws and GeckoTerminal answers.
- **One gems POST per cycle, not three.** The endpoint takes all three buckets in one body; asking per column cost a board nine requests a minute instead of three, against the budget the swap ticket shares. `ALL_BUCKETS` plus a 10s TTL and in-flight collapse in `memecoin-data-provider/index.ts`, pinned by `__tests__/column-batching.test.ts` because un-batching is invisible: every column still fills. The SOL price behind every curve reconstruction is cached for 60s for the same reason.
- **pump.fun is browser-dead.** `frontend-api-v3.pump.fun` 403s any origin but its own. Not a bot block, an origin allowlist. Do not re-propose it without accepting `requiresDesktop`.
- **BullX, Nova, Photon and Axiom are browser-dead too, and are not venues.** Probed 2026-08-26: `api-neo.bullx.io` 403s, `photon-sol.tinyastro.io/api` 403s, `api.nova.trade` does not resolve, `api.axiom.trade` 502s, and none publishes developer docs for market data or execution. They are also not venues in the CEX sense: none holds funds or matches orders, each builds a Solana transaction against the same pools Jupiter routes. The selectable axis for a memecoin is therefore the ROUTER and the transaction SENDER, not the venue. Do not re-propose them as connectors.

**Curve reconstruction** (`graduation.ts`) is the fallback's interesting part. The curve is constant-product, so market cap grows superlinearly and `mcap / target` is wrong by twenty points at the low end. Invert the real curve instead: `x = (Y - (Y - T) / sqrt(mcap / target)) / T` with `Y = 1_073_000_000`, `T = 793_100_000`. Fitted against 55 live samples it lands within a median 0.25 points. The target is **SOL-denominated** (413 SOL for pump.fun) because a curve completes at a fixed SOL amount, so a hardcoded dollar threshold rots as SOL moves — and it is NOT the market cap of a token that just graduated, which prints 25% lower because the price dumps between the last curve buy and the migration. `__tests__/graduation.test.ts` pins both the shape and the constant.

A reconstructed percentage renders with a tilde (`~96%`); `token.source` is what the pane reads to decide. Swapping in a paid feed (SolanaTracker, Birdeye) means one plugin declaring `market-data:launchpad` at a priority below 5 — no pane changes.

### Tests in `packages/plugins`

The package's `test` script runs **all of `src/`**, per-module `__tests__`
directories included, behind a preload: `bun test --preload
./src/test-utils/offline.ts src`. Two things that were true before and must not
come back:

- It used to run `src/__tests__` alone, so every per-module suite (the
  `ccxt-connector` ones, `geo-parity.test.ts` among them) was excluded from CI.
  Two had already rotted unnoticed.
- The suites leaked live venue calls. A connector built in a test schedules a
  markets refresh; the test ends, its fetch stub is restored, and ccxt's
  `loadMarkets` lands on the real exchange afterwards. Thirty requests to seven
  venues per run, from async continuations with no test frame to blame, and one
  of them corrupted an unrelated file's call count.

`src/test-utils/offline.ts` is what closes that: an unstubbed `fetch` throws
`OfflineTestError` instead of reaching a venue, so a leak degrades to a no-op
and a test that forgot to stub fails loudly. It stands down when any
`PAIRLENS_LIVE_*` variable is set, which is how the opt-in suites under
`src/__tests__/live/` still work.

**Sockets are the other half, and they fail worse.** `fetch` was guarded first;
a leaked WebSocket went unguarded until it broke CI. `platform-restriction.test.ts`
subscribed and never tore down, which was invisible because half its cases are
SUPPOSED to succeed (OKX is deliberately not gated, and nothing is gated outside
a browser), and a `subscribe` that does not throw has started a stream hub that
dials the venue. Seven live sockets per run. What makes it worse than a stray
fetch is ccxt's ordering: `createConnection` arms a ten-second connection
timeout BEFORE constructing the socket, and the callback dereferences
`this.connection` unconditionally, so a socket that never came up throws a bare
`TypeError` on a timer with no test frame on the stack. It lands in whichever
file is running ten seconds later and fails THAT one. Locally the whole suite
finishes in twelve seconds, so it never fired; in CI it took
`geckoterminal-data-provider` down, which has nothing to do with exchanges.

So the guard covers sockets too, via `installOfflineSocketGuard`. It patches
ccxt's `createConnection` rather than the WebSocket constructor, and that choice
is the whole point: refusing from inside the constructor would leave the timeout
already armed and reproduce the bug. It reports through `client.onError`, which
is how ccxt itself reports a connection failure, so no promise is left unsettled.

Two rules follow. A test that builds a connector must tear it down (
`CcxtMarketsProvider.dispose()` runs from `CcxtVenueRuntime.destroy`, sets its
flag synchronously and then drains the in-flight load, bounded at 2s); if it
also subscribed, it must call the unsubscribe AND await `destroy()`. And a
test that COUNTS requests must filter the stub to its own host, or a foreign
continuation lands in its window and inflates the count.

**What an order looks like is tested on the wire, not at the ccxt call.**
`src/test-utils/order-wire.ts` runs a venue's real ccxt class and hands back the
message it was about to send; `src/__tests__/order-wire.test.ts` reads it for
every venue (paper mark, stop loss, take profit) and fails when a venue has no
entry. A fake exchange that records `createOrder` calls cannot see ccxt drop a
param, which is how a stop loss on Kraken went out as a market sell and a paper
order as a real one. Two rules came out of it: never pick a param name from
`exchange.has` (a param the class does not read is a plain order, not an error),
and orders that carry a paper flag or a trigger go by REST, never over the
trading socket.

**An order says everything, and nobody fills in the rest.** Market, account,
`mode`, `tgtCcy` (coins, money or contracts) and size are stated by whoever
places it: in the terminal through the builders in
`apps/terminal/src/lib/orders/terminal-order.ts`, never an object literal, and
from there through `createGuardedOrder`. Every connector reads it with
`readOrder` (`packages/market-engine/src/order-request.ts`), which refuses a
missing or unknown field instead of guessing. The guesses are what went wrong in
December 2026: a paper order without a mode was live, 1000 DOGE without a unit
was 1000 contracts.

**A key that sends an order presses the ticket's button** (`lib/orders/order-keys.ts`,
heard in `components/terminal/order-keys/`). It never carries an order of its own: the
side aside, what leaves is what the ticket on screen says, through the same
`handleSubmit`. Off until somebody says yes once on this device (`order-keys`, never
synced), silent in a field that would take the letter, and refused with a message when
no ticket is in sight or several are. ⇧X cancels limit orders only
(`waiting-orders.ts`): a connector marks what goes with a stop loss `pairedWithStop`,
and `followSent` knows an order before the exchange tells of it. A new ticket joins
with `useOrderTicket`.

**Silence is not "nothing happened".** `lib/orders/account-orders.ts` follows one
connected account from connect to disconnect: it asks for its orders, listens,
and is told in band (`OrderFeedState` in `packages/market-engine/src/types.ts`)
when the feed is refused, cut off, back, or not there at all (Kalshi and
wallets send no updates, Polymarket does). While nobody tells it anything it asks every 30
seconds, and what filled in a gap reaches the position ledger and the loss limit
once. Two traps in ccxt. It never signs in twice on one instance, so a retry after
a refusal needs a new one, and the balances wait there until the orders are
listening (`ccxt-connector/private-stream.ts`). And two connectors on one key
can both hear every order of the account (`ccxt-connector/shared-key.ts`): such
a pair sets `ownsOrder` in both venue configs. On our own library an order goes
by its market's kind, and none of that is needed.

A stop loss and a take profit on the same coins are one order where the venue
sets the coins aside for the first exit: `bracket` on the order, `placeBracket`
in the venue config (`takesPairs` in a file of our own library), `brackets` in
the manifest (Binance, Coinbase, OKX). Refused,
the stop goes out alone. The ticket's executor pairs them
(`lib/workflows/ticket-executor.ts`), and only the coins asked for twice.

The path is tested whole, from each place an order starts (ticket, assistant,
bot, plan, command line) to the request that leaves:
`apps/terminal/src/lib/orders/__tests__/*-at-the-exit.test.ts` and
`apps/cli/src/__tests__/orders-at-the-exit.test.ts`. A new ccxt venue file is
picked up on its own and fails until `test-utils/order-reader.ts` can read its
orders. A new place that sends orders adds its line to `SPOT_ASKS` and
`PERP_ASKS`; a new chain or prediction venue answers in
`test-utils/fake-internet.ts`. Everything runs in one app with a paper and a live
account at each exchange, so an order that loses its account is caught too.

**And from the button.** `apps/terminal/scripts/e2e/orders.smoke.ts` runs in
CI on the built app, in Chromium and WebKit: it connects a first OKX account,
fills in the ticket, holds the button (slides it on a phone), on a wide screen
and on a phone, and reads what arrives at a pretend OKX (`fake-okx.ts`). A
change to the ticket or to the connect flow that breaks either fails there.

### The nightly run

`.github/workflows/nightly.yml` is the half CI cannot be: every exchange, on-chain
source and prediction venue asked live, a chart of each exchange opened in the real
desktop app on a Windows runner, and the published release installed and opened on
Windows and macOS. What fails is asked again five minutes later; what fails twice
is one push to a phone (`ALERT_PUSH_URL` secret) and one rolling issue (label
`nightly`). It never gates a merge. On a PR that touches its own files, or updates ccxt,
it is a rehearsal: red only when a part did not finish.

- **A new connector or data source must be in it.** `__tests__/live/every-exchange.test.ts`
  runs in CI and fails until the plugin is in `drivers.ts`, in `sources.ts`, or in
  `NOT_CHECKED` with the reason.
- **Try a part locally:** `PAIRLENS_LIVE_FROM_US=1 bun scripts/nightly/live.ts exchanges out`
  (leave the variable out from a non-US address: it reads Binance where Americans
  can and skips ByBit). `PAIRLENS_LIVE_MARKETS=okx,kalshi` narrows it.
- The desktop part reads `data-phase` (`pane-transition.tsx`, and the order book's
  loading state): a panel that waits for market data without it is invisible there.
- It places no order and holds no key.

### Our own exchange library

`packages/exchange-connectors` (`@pairlens/fast-exchange-connectors`, MIT, a repository of its own later) replaced ccxt for every exchange, Kalshi and Polymarket, one at a time: Juani decided so on 29 December 2026, after ccxt turned out to put its own broker code on our orders. How to add an exchange is in its `docs/adding-an-exchange.md`.

- **One core, written once** (`src/core/`): connections, books, candles, budgets, what happens after a cut. An exchange is one file in `src/exchanges/` that says how its messages are spelled (`src/format.ts` is all it can say). Accounts and orders are in a second file next to it. Neither opens a connection, starts a timer or remembers anything. When one needs something the format cannot say, the format grows for all of them.
- **It imports nothing of Pairlens** (`eslint.config.js` holds that). The network is handed in, and keys, countries, risk limits and plugins stay on our side. `market-engine` re-exports the four parts that came from there (`ws-session`, `request-limiter`, `wake-monitor`, `candle-buffer`), so change them in the library.
- **TypeScript 7 in there, 6 everywhere else.** The code has to pass both, because `market-engine` and the linter read it with 6.
- **Written from the exchange's own documentation**, never from ccxt's code, and tested on frames recorded from the exchange.
- **An order leaves as it was asked for or not at all.** The library rounds nothing and fills nothing in; `accounts.ts` asks `objection` before it changes the leverage, so an order that could not leave changes nothing. An answer is `accepted`, `refused` or `unknown`, and `unknown` only after the exchange was asked for the order by our id.
- **`packages/plugins/src/exchange-connector/`** makes a connector of it: `connector.ts` for market data and the manifest's half, `accounts.ts` for keys, orders and what a key trades for. An exchange there is one small object (`hyperliquid.ts`), or two on one key (`okx.ts`, `binance.ts`, `bybit.ts`, `kraken.ts` and `kucoin.ts`, spot and futures; `coinbase.ts`, `gate.ts`, `mexc.ts`, `bitget.ts`, `htx.ts`, `cryptocom.ts`, `bitfinex.ts`, `upbit.ts` and `bitvavo.ts` have coins only; `kalshi.ts` has questions, and `predictions.ts` next to it turns them into events). `__tests__/*same-as-ccxt.test.ts` holds each kind of order next to the one ccxt would send. A key that is wrong or has run out is an `AccountKeyError`, whose sentence reaches the screen.
- **Nothing is sent for ourselves either.** No `builder`, `approveBuilderFee` or `setReferrer` at Hyperliquid, and no such field at the next one.

- **OKX is three companies** (`companyOf` in `exchanges/okx-account.ts`): prices come from whichever answers here, an order goes to the one the account is with, and only the global one lets a web page into an account. In a browser a European, US or Australian account gets a sentence that says so. An order over its socket would get around that and is not built.
- **A European OKX account trades X-Perps**: perpetuals settled in dollars that OKX files as `FUTURES` ending in five years, `BTC-USD_UM_XPERP-310404`. ccxt takes them for dated futures, so the App Server's list has none of them, and `ttl-fill.ts` asks OKX itself. What a dollar is (USD, USDC, USDG) is a setting of the account: the balance it goes by carries `settles: 'USD'`, and both tickets read "Available" through `marginMoney`.
- **A contract is what the exchange itself calls one, on paper too.** One of BTC-USD-USD is 0.0001 bitcoin at OKX and a whole one on its demo, and the terminal knows the real list only. `accounts.ts` counts both ways (`learnSizes`, `shown`), so never hand a contract count of a test network to the terminal or the other way round.
- **Binance lets no web page into an account**, so its orders are for the desktop app and its charts for everybody. Paper is its Demo Mode (`demo-api.binance.com`, `demo-fapi.binance.com`): one key from demo.binance.com for coins and futures, which is where our docs send people. A key of the old spot testnet does not work there.
- **ByBit is a company of its own in Europe.** Its Dutch one (bybit.nl) closed in September 2025, and ByBit EU (`api.bybit.eu`) takes keys since September 2026, for coins only. So a live key from the EEA reaches the spot connector, and the futures one answers every question about an account with a `GeoRestrictedError` (`accountGeoCheck`; `hasLiveAccounts` in `venue-access.ts` keeps it out of the list of futures accounts). Everybody practises on one test network, `api-testnet.bybit.com`.
- **Kraken's futures are on its Unified WebSocket** (`uws.kraken.com`), orders included, with a normal Kraken key and a token. The old futures connection, the one ccxt uses, ends on 1 March 2027, and its keys with it. Coins stay on `ws.kraken.com/v2` until the new one takes them (planned for early 2027), in the same messages. No web page gets into an account, and only the prices of coins.
- **Kraken has no practice site.** On paper it is handed the order with `validate` and says whether it would take it (`tryOut` in the format, `checked` as the answer, `onlyLookedAt` on our `OrderResult`). Nothing is placed, so paper there has no orders and no positions, the balance is the real one, and the leverage of the account is left alone.
- **A key that Kraken does not know is not tried twice.** After a few it shuts out every key of that address, the good ones too (`LET_BE_MS` in `kraken-refusal.ts`).
- **KuCoin has two kinds of account**, classic and unified, with other addresses for everything. A key does not say which, so the library asks before the first thing somebody wants (`otherKind` in the format, `core/later.ts`), and the app sees one account. A unified one has one lot of money for coins and futures (`isShared`), which counts once.
- **KuCoin has no practice site either, and looks over less than Kraken**: no order with a trigger on coins, and nothing for a unified account. Both are refused with a sentence (`tryOut`).
- **At KuCoin the leverage is on the order** when a position has margin of its own (`leverageOnOrder` in the format). Whether it does is a setting of the contract at KuCoin, which every order has to repeat. We never change it.
- **KuCoin's own figures count a trade twice** in some places: the volume over 24 hours is maker plus taker, and so are the candles of its new API. So candles come from the old one. `kucoin-shared.ts` says which address is right for what.
- **Coinbase has two doors to the same books**: Coinbase Exchange (`api.exchange.coinbase.com`), whose prices a web page may read, and Advanced Trade (`api.coinbase.com`), the only one with the accounts of people, which no page may read. So prices come from the first and orders go to the second, and Coinbase works in a browser since. A pair in USDC is the book in USD under another name (`alias`).
- **A Coinbase key signs a token of its own for each question**, with either kind of secret it hands out (Ed25519 or ECDSA). On paper it looks an order over like Kraken does, and it has no stop that goes at market: ours need a limit price (`triggersAreLimits`).
- **Gate EU and Gate US are exchanges of their own**, with other pairs, other books and other keys. `gate.ts` is the one at gate.com for everybody, and says so to somebody whose key it does not know. Its prices reach a browser, its accounts do not. Its practice site takes a key made for it ("Testnet" in the form for an API v4 key).
- **An order that waits at Gate has no id of ours and an end.** So an answer that got lost on the way is `unknown` at once (`triggersAreNameless`), and it is asked to wait 30 days, then 7, then 1 (`orElse` in the format: what to ask when an exchange says no in a way that has another question behind it). When its trigger goes off, another order with another number takes its place (`nowId`).
- **Gate has a classic and a unified account, like KuCoin**, and only a key with the permission for it can say which. One that may not is taken for classic. It buys at market for money only, so a number of coins goes as a limit order that takes what is there, at most 5% above the market.
- **MEXC's stream is packed** (Protocol Buffers). `core/protobuf.ts` reads it by the numbers of its fields and needs no schema file; `mexc-shared.ts` has the numbers. Its answers to a subscription are JSON on the same connection.
- **MEXC gives no tape and takes no stop.** Which side a trade was on is wrong about half of the time there, so `market-data:trades` is not offered (a file without `watchTrades` says so by itself), and neither is a trigger (`noTriggers`). A market order that buys so many coins, and every one on the pairs that take none, goes as a limit order that takes what is there. How far from the last price such a limit may be is a figure of the pair (`band`), on some half a percent. On paper it looks an order over, like Kraken.
- **Bitget has two generations of its API next to each other** (`v2` and `v3`), and neither does it all: the faster book is in the newer one, and long candles, the past and the trades of everything are in the older one. An account belongs to one of them: a classic account answers to `v2` only, a unified one to `v3` only (`otherKind`, as at KuCoin and Gate). Its prices reach a browser, its accounts do not. Paper is its demo mode: the same address with one header, and a Demo API key.
- **Five of six pairs at Bitget are shares of companies as coins** (RAAPL is Apple, RAY is still Raydium: only the list knows, `isReality`). They have fewer candles, which `foldsOf` in the format makes up for, one level of book, and nobody writes their quiet minutes. Days there begin at 16:00 UTC (`daysBegin`).
- **A stop on a classic Bitget account is told a price and no more** (`triggersByPrice`). Bitget looks where the market is and decides which way it waits, so one that the market has passed already would turn into its opposite. It is refused here.
- **HTX has three generations of its API next to each other.** Prices are streamed from the newest (`/api/v6`, `/ws/v6`), which numbers its books and packs each frame (`core/inflate.ts` unpacks them). Real accounts answer to the two older ones (`/v1`, `/v2`). Its Demo Trading, which is our paper there, answers to the newest and to nothing else, prices too: `atPractice` in the format says what a practice site is asked instead, and `htx-unified.ts` is its account.
- **A web page gets into a real HTX account, all but its stops** (`/v2/algo-orders`). So one question may be closed to a page and not the whole file (`needsApp` on an `Ask`), and the manifest says `triggerOrders: 'desktop'`, which a browser build reads as no.
- **An order that waits at HTX has no number.** It goes by our id until its price comes, and is told a price and no side, as at Bitget. HTX tells of a trade first and of its fee a moment later.
- **Crypto.com takes an order over its socket and answers only that it arrived.** What became of it comes on `user.order`. So orders, stops and cancels are a `Say`, and everything that is asked goes by signed REST. Its stops live at `private/advanced/*` since December 2025, with numbers of their own (`advanced-<id>` for us), and go by the last price because we ask for it: left out, Crypto.com takes an average over other exchanges.
- **A web page gets into a Crypto.com account, and cannot read a refusal there** (no CORS header on it). `hidesNo` in the format makes that one sentence which says both, instead of "could not be reached". A key that trades needs the IP address of the computer on its list, and the sandbox is for companies by invitation, so nobody here can rehearse it.
- **Bitfinex answers in lists without names**, so what a number means is where it stands, and `bitfinex-shared.ts` says how a no looks in one. A price has five figures before the point too (`wholeToo` on `figures`): above 100,000 bitcoin moves in steps of 10. On its socket a topic goes by a number, which `join` and `leave` read from `line.notes`. An amount below zero sells.
- **Bitfinex has no order that takes a profit.** A target goes as a limit order that waits in the book there. Market orders count coins only, so a purchase for so much money is refused, as it was before.
- **Paper at Bitfinex is a sub-account of a kind of its own**, at the same address. Its pairs begin with `TEST` (`TESTBTC:TESTUSD`) and have prices of their own, so `atPractice` has another list. The key says which kind it is from, and `checkKey` keeps the two apart.
- **Upbit is three exchanges here** (`upbit-hosts.ts`): Singapore, Thailand, and Indonesia for everybody else, because its books in BTC and USDT are the ones Korea trades in too. Until 30 December 2026 it was Singapore, where bitcoin for USDT changed hands once in days. The Korean one is a fourth, and the App Server's list of pairs is of that one: `placesOf` in `local-index.ts` leaves out what is priced in won.
- **Each frame on Upbit's socket takes the place of all before it** (`replaces` in the format). Its account talks only to a program that puts a key in the header of the connection, which no web page can, so the open orders are asked for every three seconds (`asksEveryMs`). On paper it looks an order over, like Kraken, and it takes no stop. The step of a price grows with the price (`ladder`).
- **Bitvavo lets a web page sign in on its connection and nowhere else.** Its addresses answer a page and refuse the question a browser asks before one with a key in it (405 on `OPTIONS`). So everything about an account is a `Say`, balances and lists included, and Bitvavo accounts work in the web terminal, which they never did with ccxt. Nothing there says what a key may do, so `checkKey` cancels an order that never existed: `MAY_NOT` (310) is a key without the permission, and "no such order" is one with it.
- **Bitvavo has nowhere to practise and looks no order over**, so there is no paper account: `connector.ts` refuses one with a sentence before anything opens a connection. Every order there carries an `operatorId`, which is ours to choose and is always 1.
- **A prediction market has no list of markets** (`outcomes` in place of `markets`, `kind: 'outcome'`): there are too many. A key names one side of one question, and a question is looked up when somebody opens it. Prices stay below 1.
- **Kalshi's addresses for reading and for orders are not the same since December 2026**, and its production one for orders stops answering reads on 14 January 2027. ccxt 4.5.99 reads there, so the versions of the desktop app up to 0.15.0 lose Kalshi that day, and paper there is gone since 28 December.
- **Kalshi signs a stream in its handshake, which no web view can**, so prices and books are asked for on a timer (`asksEveryMs`). What it lets an address ask is shared by everybody behind it. A read it turns away for a moment is asked again by itself, up to three times (`core/asker.ts`); an order never is.
- **At Kalshi only Yes has a book.** Buying No at 0.40 is selling Yes at 0.60, and the library turns it around both ways. A cancel has to name the question (`market_ticker`), or Kalshi looks in the wrong place for crypto, sports and combos. Its lists show an order late (`tellsLate`), so a lost answer is `unknown` and never "it did not arrive". Its search counts both sides of a trade.
- **A wallet at Polymarket trades for an account and not for itself.** The money and the contracts are in a smart wallet that only this one can move, and which address that is follows from the kind of account (`polymarket-wallet.ts` works out all of them; the public profile and the relayer say which one there is). ccxt signs for the wallet itself, so up to 0.15.0 nobody with an ordinary account there saw their money, let alone got an order through. A wallet without an account there has nothing (`no-account`), and an order says where to get one.
- **Polymarket has two generations of questions** next to each other, with other contracts to sign for, other names for an answer (`positionIds` and `clobTokenIds`) and `version` to tell them apart. Which one a question is decides `polymarket-account.ts` for each order. The signing was held next to orders that are on the chain.
- **An answer at Polymarket has a number of 77 digits**, and the terminal goes by the words ccxt made of its address (`outcome-names.ts`), because boards and watchlists are saved under them. A key this device has never seen is searched for once and kept (`pairlens:prediction-names:polymarket`).
- **A market order at Polymarket needs a worst price** (`walksBook`): a tenth of the best one, at least a cent and at most five. What is not there at that price is cancelled.
- **Polymarket's lists have games on them that are over** and wait for one last answer (`ended`), and the end of a game is often the moment it begins. The first are left out, and a game that is being played has no end (`endOf`).
- **KuCoin EU** (`api.kucoin.eu`) takes the orders of the EEA, for coins only and with keys of its own. Prices come from the big one for everybody.
- **A name is not the same coin everywhere.** Kraken's LUNA is what everybody calls LUNC, and its LUNA2 is LUNA (`coinOf` in `kraken-shared.ts`). Gate's BIFI is BitcoinFile and not Beefy (`gate-shared.ts`), and Upbit's MEME2 is Memecoin (`upbit-shared.ts`). Hold a new exchange's list next to ccxt's before it moves: the pairs that only one of them has are the ones to look at.
- **The desktop app lets nothing out that is not on its two lists** (`csp.rs` and `capabilities/default.json`). `exchange-connector/__tests__/desktop-reach.test.ts` reads every address our files name and looks it up there: a new connector goes in its `CONNECTORS`.
- **No exchange moves before real orders have gone through.** `bun run rehearse okx --country ES` sends every kind of order once to its test network, with a demo key from `.env.local` (`rehearsal.ts` in `__tests__/live/`; there is no switch for a real account). A new exchange is a row in `scripts/rehearse-orders.ts`. Where there is no practice site (`onlyLooksOver`: Kraken, KuCoin, Coinbase, MEXC and Upbit) it takes an ordinary key and has every kind of order looked over. Three moved without: OKX Futures, because a demo key of a European account cannot have futures, and Binance and ByBit, because Juani decided so on 30 December 2026. Gate, MEXC, Bitget, HTX, Bitfinex, Upbit and Kalshi (`bun run rehearse kalshi --country US`, a key from demo.kalshi.co) are merged without as well: rehearse them before the release that brings them to the desktop app. Crypto.com, Bitvavo and Polymarket are too, and they cannot be rehearsed: only invited companies get a key for Crypto.com's sandbox, and the other two have none.
- **ccxt stays for one release after an exchange has moved.** Its venue files are still there and tested (`okx.ts`, `binance.ts`, `bybit.ts`, `kraken.ts`, `kucoin.ts`, `coinbase.ts`, `gate.ts`, `mexc.ts`, `bitget.ts`, `htx.ts`, `cryptocom.ts`, `bitfinex.ts`, `upbit.ts` and `bitvavo.ts` in `ccxt-connector/venues/`, and the first five with `-futures` in `ccxt-futures-connector/venues/`), and nothing loads them but the nightly run, which asks the exchange through both and compares (`__tests__/live/same-as-ccxt.test.ts`: a row per exchange, gone together with ccxt's file). Polymarket's is in `prediction-connector/__tests__/live-smoke.test.ts`, and going back there is for prices only. Kalshi has none and no way back: ccxt cannot read it after 14 January 2027. To go back with another one, export those in `packages/plugins/src/index.ts` and raise `MARKETS_SCHEMA_VERSION`, because both keep their lists under the same names.

### CCXT bridge

Nothing in the app rides on it any more. It is here for one more release, for the nightly comparison and as the way back, on **ccxt@4.5.99, pinned in `packages/plugins` only** (Polymarket has a **separate runtime** on the same ccxt, `prediction-connector/` — the spot bridge assumes symbols, base/quote and spot markets throughout, so do not try to host a `PredictionExchange` on it) and patched via bun's patch mechanism (`patches/ccxt@4.5.99.patch`). The patch is one item: an `onMessage` fix normalizing browser `ArrayBuffer` frames to `Uint8Array` (ccxt assumes Node Buffers; without it HTX is completely dead in a browser and Upbit's frames parse wrong). Upstream normalizes only the plain-binary branch, so the gzip (HTX) and decompressBinary (Upbit) branches still need it. Up to 4.5.97 it also added the subpath exports and `fflate`; 4.5.99 ships both (`fflate` as an optional dependency, so an install with `--omit=optional` kills HTX in a browser). Rules that keep it working:

- **Never import the ccxt barrel.** Venues load their exchange class with a dynamic deep import (`ccxt/pro/<id>.js`, `ccxt/prediction/<id>.js`, `ccxt/<id>.js` for the base class) so each ~1 MB class is its own chunk. Only `packages/plugins` may import ccxt at all.
- **The one browser shim** lives in the terminal: `vite.config.ts` aliases `ws` to the native WebSocket. ccxt reaches for its other Node modules at run time, and only under Node. Since 4.5.99 ccxt decodes MEXC's protobuf frames itself (`base/functions/mexcProto.js`), so `protobufjs` is gone.
- **The bridge owns liveness.** ccxt's own per-URL redial backoff (new in 4.5.97) is switched off in `exchange-host.ts` (`options.ws.backoff.max = 0`) so it never stacks on the bridge's, and its stall detector cannot fire in a browser; `watch-driver.ts` does reconnect pacing, inbound-silence watchdogs and wake recovery, and `exchange-host.ts` rebuilds instances on region/entity change (`exchange.close()` raced against a 3 s timeout, then discarded). Inbound frames are counted by wrapping ccxt's `routeMessage` (4.5.97's per-client entry point; `wrapInboundEntry` in `exchange-host.ts` falls back to `handleMessage`), because string, array and binary frames no longer pass through `handleMessage` at all: wrapping it there starves the silence watchdog on Bitfinex, OKX/Bitget pongs and MEXC.
- **On every ccxt bump**: re-apply/verify the patch, re-check the venue-local ccxt bug workarounds flagged in `ccxt-connector/venues/*.ts`, `ccxt-futures-connector/venues/*.ts` and `prediction-connector/venues/*.ts` comments (any that rescale or flip a value INVERTS once upstream fixes it: 4.5.97 fixed KuCoin Futures' 24h change and Coinbase's trade side, so those came off; it also stopped passing Upbit's fraction through but now derives the change from the day's open, so `patchUpbit` puts Upbit's own previous-close figure back; 4.5.99 fixed Crypto.com's percentage and Kraken Futures' WS ticker, and those two came off), **read what ccxt changed in every method a venue file overrides** (a param upstream stopped reading is silent: MEXC's `unWatchTicker` subscribed a second time), test an override on ccxt's real class from `venue.loadExchangeClass()` rather than on a fake, and **browser-verify the binary-frame venues (HTX, Upbit, MEXC)** — bun delivers Node-style Buffers, so bun-side tests prove nothing about the browser there.
- **Nothing we send names ccxt.** ccxt puts its own broker code on every order and earns a share of the trading fee with it. `ccxt-connector/no-marks.ts` takes it off in both hosts, and says how it travels (a header, a socket frame, the start of an order id, a field of the order). An order always gets an id of ours, because ccxt makes one with its code when there is none. An empty string in ccxt's options does not switch it off. `__tests__/no-marks.test.ts` reads what each venue is sent and picks up a new venue file on its own.
- **Geo/regional behavior is pinned** by `ccxt-connector/__tests__/geo-parity.test.ts` (refusals venue×country, host routing public/authed/paper, OKX account-entity override, reactive 451/403 classification). Extend it whenever routing logic changes.

### Monorepo Layout (Turborepo + Bun workspaces)

```
apps/
  terminal/           TanStack Start SPA (React 19, TanStack Router/Query)
    src/mobile/       Mobile terminal shell (< 768px) — separable, see Mobile Terminal
  marketing/          Astro static site
  desktop/            Tauri 2 desktop app — PRIMARY distribution (wraps terminal SPA + OS keychain credentials)
  registry/           Plugin registry server (third-party plugin distribution)
  cli/                Bun CLI for headless market interaction
packages/
  ui/                 shadcn primitives in our look (menus, dialogs, tables, inputs)
  design-system/      The look: tokens, components and written rules, sized for the site or the terminal
  shared/             Shared types — the client/server API contract (mirrored into the App Server repo)
  strategy-engine/    Deterministic signal engine (EMA, ATR, breakout, pullback, mean reversion, regime)
  exchange-connectors/ Our own exchange library, MIT: every exchange runs on it
  market-engine/      MarketAdapter interface, CandleBuffer, StreamThrottle, HMAC signer, WS adapter
  plugin-system/      Plugin manager, capability resolver, types
  plugin-sdk/         SDK for third-party plugin authors (bundled to apps/terminal/public/_sdk/)
  plugin-ui/          Remote UI runtime + element schema for sandboxed plugin panes (bundled into plugins)
  plugins/            Bundled plugin implementations (connectors, inference, core, themes)
  create-pairlens-plugin/  Scaffolding CLI for new plugins
  notification-engine/     Notification rules and delivery
  workflow-engine/    User-defined automation workflows
  persistence/        Adapter pattern: local (localStorage + cross-tab sync) and remote (App Server HTTP)
examples/
  dev-starter-plugin/ Example third-party plugin (starter template)
  dev-sync-plugin/    Example plugin exercising the dev sync flow
scripts/
  dev.ts              Starts the Terminal (or Tauri desktop with --desktop)
  env/                Worktree-safe env file loading + derived dev ports
  setup-claude-preview.ts  Generates per-worktree .claude/launch.json (runs on postinstall)
  setup-git-hooks.ts       Wires .githooks (pre-push format/lint) on postinstall
  fetch-plugin-posters.ts  Fetches store poster assets
```

**Two packages for the look, one look.** `packages/design-system` (`@pairlens/design-system`, classes prefixed `pds-`) holds the tokens, the site's and the loud screens' components, the logo and the written rules. `packages/ui` holds the shadcn primitives (menus, dialogs, tables, inputs), restyled in place: the shadcn names point at our colours, so `bg-muted` IS the well and `text-muted-foreground` IS the quiet text, and a pasted component is in the look already. New code writes `bg-well`, `bg-raised` and `text-quiet`. The site imports `@pairlens/design-system/site.css` and no longer depends on `@pairlens/ui`; the terminal imports both, plus `terminal.css` and `tailwind.css` from the design system (`apps/terminal/src/styles.css`). Every app icon, favicon and installer picture is generated from the drawings in `packages/design-system/logo/`: run `bun scripts/generate-brand-icons.ts` and `bun scripts/generate-desktop-icons.ts` after changing one. `bun run gallery` in the package shows every component in both scenarios and all 18 themes. Two traps: `@layer components` loses to a Tailwind utility, and a portal (popover, menu, dialog) hangs outside the page, so it has to be given `--section` again.

**Charting library is external.** `@pairlens/fast-financial-charts` (Fast Financial Charts, the WebGL2 chart in plain TypeScript: `createChart`) and `@pairlens/fast-financial-charts-react` (its React components and hooks) live in one repo of their own, https://github.com/Pairlens/fast-financial-charts (local checkout: `/Users/juan/GitRepositories/pairlens-charts`), together with a package each for Svelte, Solid, Vue and Angular. All six have the same version and come out together. The terminal and the marketing site take the first two from NPM (semver-ranged). Their tests and typecheck run in that repo. To pick up charts changes here: release a new version from that repo (its `docs/RELEASING.md`), then `bun update @pairlens/fast-financial-charts @pairlens/fast-financial-charts-react`. A need of ours goes into the library as an option, never into a patch here. Both are also plugin runtime modules (import-map entries backed by `public/_sdk/fast-financial-charts*.js` shims). Plugins built for 2.x import `@pairlens/fast-financial-charts/react`, and `lib/plugin-charts-2x.ts` still answers that address: keep it until no plugin asks for it.

### Key Architectural Boundaries

- **Market connector plugins** are the only code that connects to exchange WebSockets and REST APIs. They run in the terminal process (or CLI). Each connector owns its WS connections, candle buffers, and order execution for its exchange.
- **App Server** (the private backend) is the only service that talks to PostgreSQL. It owns auth (BetterAuth), persistence, and AI features. It never touches exchange market data or trading — the Terminal pushes market data in AI request bodies; the instruments-index sweeper and the liquidation collectors run in the separate private Market Data Collector service, which writes the same Postgres the App Server serves from (see the App Server overview above). The Terminal reaches it via REST (`apps/terminal/src/lib/api.ts`, `VITE_APP_SERVER_URL`, default `http://localhost:4046`).
- **`packages/shared`** holds the client/server API contract types (`persistence-types`, `instrument-types`, `registry-types`, `affiliates`, ...). The App Server repo carries a mirrored copy — changes to REST payload shapes must be applied in both repos. The Drizzle DB schema lives only in the App Server repo.
- **Credentials are local-only.** Exchange API keys and wallet secrets must never be sent to or stored on the App Server. The Tauri desktop app stores them in the OS keychain (macOS Keychain / Windows Credential Manager / Linux Secret Service) via the `keychain_*` commands in `apps/desktop/src-tauri`; browsers store them as vault ciphertext in localStorage (see `apps/terminal/src/lib/keychain.ts`). Connector plugins receive credentials at runtime for order routing.
- **In a browser the page runs the code of its own build and nothing else.** `apps/terminal/scripts/script-policy.ts` writes a Content-Security-Policy into `_shell.html` at the end of a build, with a hash for each inline script, so nothing may change a script after it. The dev server has none: something that works there and not in the build is often this. No code from another address, no `eval`, no iframe but Cloudflare's. A library that would fetch a part of itself brings it in the bundle or goes without. It says nothing about hosts on purpose, because plugins and local AI servers name their own. The desktop shell sends its own policy (`csp.rs`), so `prepare-dist.ts` takes ours out of its copy. `frame-ancestors` does not work inside a page and is in both `vercel.json` files (`scripts/__tests__/site-headers.test.ts`). `scripts/e2e/script-policy.smoke.ts` asks the built app both ways: ours runs, text does not.
- **Explore first, trade after "Before you trade".** Nothing redirects to onboarding: every read-only surface works on a fresh profile, and `/onboarding` is an optional Welcome tour. A profile is Trading-ready only with a DECLARED country (an ISO code; empty or missing is not enough, because venue geo rules read empty as "no restriction") plus the acknowledgments at the current `LEGAL_VERSION` (`packages/shared/src/legal-acknowledgments.ts`, shared with the CLI). `apps/terminal/src/lib/trading-readiness.ts` enforces it like the vault gate: `addCredential`/`addWallet` assert it before the vault check, and every trading write asserts again (`placeOrderGuarded`, `placeOrder`, LP increase, bridge execute, plugin-host `executeCapability`). Cancels, reduce-only orders, LP collect/decrease are never gated. A new write path must assert it too; `lib/__tests__/trading-gate-coverage.test.ts` reads the source for each one. The CLI mirrors it: `order` refuses until `setup` has been run.
- **No connector is ever left out for a country** (Juani, 30 December 2026: "our traders can be from anywhere in the world"). Where a venue may not be used in the country somebody declared, it is closed there and says why: no new account, no order that opens anything, on paper either. Prices stay, and selling, closing and cancelling are never refused, or somebody would be locked inside a position. The list, the reasons and their sources are `packages/plugins/src/venue-countries.ts`, the only place that names countries for this; a change there also needs `bun run facts` in `apps/marketing`. The terminal reads it through `lib/venues/closed-here.ts`: a new way to place an order asserts `assertMayOrder`, a new way to connect asserts `assertMayConnect`, a screen asks `useClosedToOrder` or `useClosedHere`. A country counts only when all of it is left out. In a test `openCountryFor(market)` gives a country where the venue is open; no single country opens them all.
- **The CLI has guard rails of its own**, because the terminal's risk limits live in a running terminal. Live orders are off until a person allows them in `setup`, with a limit in US dollars per order and per 24 hours. `order-worth.ts` works out what an order comes to and refuses what it cannot price, `live-tally.ts` counts the day, and `setup` takes no piped answers. There is no flag that lifts any of it: whoever can pass one may be the agent it holds back. Keys come from variables named after the exchange (`keys.ts`), answers and errors are JSON, and an unknown flag is refused. A new command is a row in `COMMANDS` (`apps/cli/src/index.ts`), which reads its flags and writes its help.
- **The terminal has layers, and `eslint.config.js` holds them.** Routes and `src/mobile/` use components, components use hooks, stores and lib, never the other way round. A plain `.ts` file in `lib/` or `stores/` may not need a hook either (`usePersistedState` excepted). Types and `import()` are let through. When a hook or a component has a constant or a function that something below it needs, move that part to `lib/`. Five providers in `lib/` draw something and are listed there: do not add a sixth.
- **Tests are type checked like everything else**, so TypeScript knows `Bun` in every file. Code for the browser that uses `Bun`, `Buffer`, `process` or `node:*` is refused by the same lint file.
- **Mobile is a one-way dependency.** `src/mobile/` imports into the app freely; the app does not import from `src/mobile/` except at the three seams listed in [Mobile Terminal](#mobile-terminal). A shared helper both shells need belongs outside `src/mobile/` (`src/hooks/`, `src/lib/`), never inside it.
- **Strategy engine** (`packages/strategy-engine/`) is pure TypeScript math — no I/O, no exchange connections. Indicators: EMA, ATR, extremes, volume-MA. Strategies: breakout, EMA pullback, mean reversion. Regime detection in `src/regime.ts`. Consumed on demand by the terminal (the assistant's tools, the research pipeline) and the CLI — not by connectors.

### Data Ownership

| Data                               | Lives in                                                  | Reason                                             |
| ---------------------------------- | --------------------------------------------------------- | -------------------------------------------------- |
| Candle history (500-candle buffer) | CandleBuffer (in connector plugin)                        | Fast access for signal computation + streaming     |
| Recent signals                     | Computed on candle close (in plugin)                      | Ephemeral, computed by strategy-engine             |
| Order book state                   | Local book maps (in connector plugin)                     | Maintained from incremental WS updates             |
| User state, trades                 | Local persistence by default; PostgreSQL via App Server when signed in | Durable remote persistence is opt-in |
| Assistant conversations            | localStorage (`stores/assistant-conversations-store.ts`); the App Server too, but only once the user opts in | Privacy: uploading a transcript is a decision, not a default |
| Exchange API credentials           | OS keychain (desktop); vault-encrypted localStorage (browser) | Legal: must never be persisted on Pairlens servers |
| AI provider keys (plugin secrets)  | OS keychain (desktop); vault (browser); plain localStorage only in a browser with no vault yet | The user's own account with a third party: device-only, never in the ledger, never synced |
| Auth sessions                      | App Server (BetterAuth)                                   | Session tokens, accounts, verifications            |

**What somebody made is compared with the account, never just sent** (`lib/sync/account-copy.ts`): boards and workspaces, drawings and indicators, workflows, alerts and watchlists, each an `AccountCopy` in `COPIES` of the coordinator. `settle` reads the account's copy, merges it one thing at a time (`two-sides.ts`), writes here and only then there. It runs at sign-in, two seconds after a change and when somebody comes back after five minutes. What both sides held the last time is remembered (`pairlens:sync-seen:*`), which is how a deletion is told from something new: never drop a thing from `readHere` that this device still has, or it is deleted everywhere. Up to 0.12 these were only ever sent, and a new device wrote its defaults over the account. Three rules follow. A default board is not news, so a save says something only when the arrangement changed (`layout/persistence.ts`). An open screen has to take over what arrives (`onHydrate` with source `account`), or its next save puts the old one back. And what a version cannot read goes back to the account untouched (`foreign`). Workflows and alerts go to addresses that 0.12 writes its whole set to, so there a missing thing counts as deleted only when the row `automation-deleted` says so (`automation.ts`). Python scripts and bots do not sync: they are code and orders, so sending them to another device is a decision of its own. What does not get through is done again by itself (`try-again.ts`: after five seconds, then up to every five minutes; a refusal is not repeated), and what the account has not taken yet is noted per setting and per plugin (`unsent.ts`), so closing the app loses nothing: a new thing that sends itself notes itself there too. `two-devices.test.ts` and `lists-and-automation.test.ts` run two devices against a server like ours, `scripts/e2e/sync.smoke.ts` does it with the built app.

**Windows put together what they know, they never save over each other.** Every open window sends orders and hears of the same fills, often in the same instant, so state that decides whether an order goes out may not be a document the last writer wins. The risk limits are a state that merges (`lib/risk/risk-state.ts`: `together` gives the same answer in either order and however often it runs; the newest setting wins, a closed trade counts once by its name, each window counts its own orders, locks carry the time they were set and lifted). A change to it goes through one of the functions there, never `setState`. Every change starts with `atTime`, or it lands in a reset window that is already over. What was bought and at what price is shared by `lib/risk/shared-ledger.ts`: a window that opens asks the others for their notes. No order may wait for another window to answer, because that one can be asleep. Bots follow the same rule: every window may change one and `bots-store.ts` puts the changes together bot by bot, with on or off apart from the rest. How they are doing (`bot-runs-store.ts`) is said by one window alone, the one that runs them; the others ask it.

### Authentication (BetterAuth)

The App Server runs BetterAuth at `/api/auth` with email OTP login. The Terminal uses the `better-auth` client-side SDK (`apps/terminal/src/lib/auth-client.ts`). Sessions ride on **bearer tokens** (BetterAuth `bearer()` plugin), not cookies: sign-in responses carry a `set-auth-token` header the client persists (`pairlens:auth-token` in localStorage) and replays as `Authorization: Bearer`. This is what makes cross-origin sign-in work — the Tauri desktop webview (`tauri://localhost`) against `api.pairlens.finance`, the hosted web terminal, and localhost dev against any remote App Server — where third-party cookies would be blocked. **No App Server request may ask for cookies:** every call sends `APP_SERVER_CREDENTIALS` (`'same-origin'`, exported from `auth-client.ts`), because a credentialed cross-origin request is spec-refused against a wildcard `Access-Control-Allow-Origin` and surfaces as a bare "fetch failed". This has broken sign-in twice — desktop in July, the web terminal in August. Auth is always optional — with an empty `VITE_APP_SERVER_URL`, the terminal runs standalone with local persistence.

When an App Server runs locally on :4046 (maintainers run it from its repo), OTP codes are printed to its console (no SMTP setup required). Look for `[auth] OTP for <email> (sign-in): <code>`. Against Pairlens Cloud (the dev default when no local server runs), OTP codes are emailed — sign in with your real email.

**Every App Server request goes through `appServerFetch`** (`apps/terminal/src/lib/app-server-fetch.ts`). It says which terminal is asking (`X-Pairlens-Client: desktop/0.10.0`; left off public GETs, which would otherwise need a preflight) and reads the 426 `UPDATE_REQUIRED` that the server answers when its `MIN_APP_VERSION` is newer. That is a mandatory update: it pauses account features only, never charts, exchanges or orders. Every other release is a recommended update. What both say, and how often, is `lib/update-prompt.ts`; the version rules shared with the App Server are `packages/shared/src/client-version.ts` (mirrored there).

#### Signing in during development

1. `bun run dev` — by default the terminal targets Pairlens Cloud (sign in with your real email; the OTP is emailed), or a local App Server on :4046 when one runs (maintainers; use `ai.agent@pairlens.finance` — the OTP prints to the **App Server console**)
2. Enter the 6-digit code in the terminal UI

```bash
# Programmatic access
curl -X POST http://localhost:4046/api/auth/email-otp/send-verification-otp \
  -H 'Content-Type: application/json' \
  -d '{"email":"ai.agent@pairlens.finance","type":"sign-in"}'

# Read OTP from App Server console, then sign in and capture the bearer token
# (sessions are bearer-token, not cookies — the token arrives in the set-auth-token response header):
TOKEN=$(curl -si -X POST http://localhost:4046/api/auth/sign-in/email-otp \
  -H 'Content-Type: application/json' \
  -d '{"email":"ai.agent@pairlens.finance","otp":"123456"}' \
  | awk 'tolower($1)=="set-auth-token:" {print $2}' | tr -d '\r')

curl http://localhost:4046/api/auth/get-session -H "Authorization: Bearer $TOKEN"
```

## Distribution & Auto-Update

Desktop releases are built by `.github/workflows/release.yml` (triggered by `v*` tags — cut them with `bun run release`) and published as draft releases on this repo; publishing the draft ships the update. Release builds bake `VITE_APP_SERVER_URL=https://api.pairlens.finance` (repo variable `APP_SERVER_URL` overrides) so shipped apps have cloud features. Installed apps auto-update via the Tauri updater plugin: they poll `latest.json` on the latest published release (requires the repo to be public — it will be), verify the minisign signature against the pubkey pinned in `apps/desktop/src-tauri/tauri.conf.json`, download, and relaunch. Frontend update UX lives in `apps/terminal/src/lib/updater.ts`; the update manifest is rebuilt deterministically by `scripts/release/updater-manifest.ts`. Full pipeline, one-time setup (secrets, signing keys) and troubleshooting: `docs/RELEASING.md`.

### Vercel previews are built on request

Vercel builds `main` and nothing else, unless a pull request carries the label **`preview`** (`gh api repos/Pairlens/trading-terminal/issues/<n>/labels -f 'labels[]=preview'`). While the label is on, every push to it is built; take it off when nobody needs to look any more. Ask for one when somebody has to see the change in a browser before it is merged: a new screen, a change of look, a phone layout, a page of the site. A fix that tests prove does not need one. The links are the "View deployment" buttons on the pull request; `gh api "repos/Pairlens/trading-terminal/deployments?sha=<commit>"` has them too.

How: `git.deploymentEnabled` in `apps/terminal/vercel.json` and `apps/marketing/vercel.json` switches every branch off except `main` and `preview/**`, and `.github/workflows/preview.yml` points `preview/<number>` at the last commit of the labelled pull request. Pull requests from forks get no preview, on purpose.

## Local Development

### Starting the environment

```bash
bun run dev                    # Starts the Terminal (Vite)
```

No Docker and no `.env.local` required. Default local URLs:

| Service    | URL                             |
| ---------- | ------------------------------- |
| Terminal   | `http://localhost:3000`         |
| App Server | resolved automatically (below)  |

Terminal/marketing/registry port offsets are derived per worktree (see `scripts/env/with-worktree-env.ts`).

**App Server resolution** (`scripts/env/resolve-app-server.ts`, shared by `bun run dev`, `bun run dev:terminal`, and the Claude preview servers):

1. `VITE_APP_SERVER_URL` — explicit override (shell or `.env.local`); an explicitly empty value means standalone
2. `http://localhost:4046` — a locally-running App Server, auto-detected
3. `https://api.pairlens.finance` — Pairlens Cloud, so a fresh checkout gets sign-in, news, top coins, and symbol logos with zero setup

`PAIRLENS_STANDALONE=1` opts out entirely (auth off, cloud panels hidden, local persistence only).

### Signing in locally

With the Pairlens Cloud default, sign in with a real email — the OTP is emailed. With a local App Server (maintainers, auto-detected on :4046), OTP codes print to its console — use `ai.agent@pairlens.finance` for dev/testing. See the [Authentication](#authentication-betterauth) section for programmatic access via curl.

### Validating changes in the browser

When validating UI changes, use the available browser tooling (Claude Code preview tools via `.claude/launch.json`, or browser automation like Claude-in-Chrome) to:

1. Start/open the terminal at `http://localhost:3000` (or the worktree-derived port; the preview config uses the `terminal-preview` entry)
2. Visually verify the terminal loads, charts render, and plugin connections are active
3. Read page text/accessibility snapshots to verify content
4. Inspect DOM state or run assertions via the tool's JS evaluation
5. Capture screenshots for visual verification

The **mobile shell needs headless Chrome over CDP**, not the preview pane: the pane keeps the document hidden, so `requestAnimationFrame` never runs and anything animated reads as frozen, and its visibility flips trip the terminal lock shield. Launch `--headless=new`, drive the page over the CDP websocket, and set the viewport with `Emulation.setDeviceMetricsOverride` (402×874, `mobile: true`) so the `html[data-viewport]` stamp lands on `mobile`.

### Testing changes

```bash
bun run test                   # All TypeScript tests
bun test packages/<name>       # Individual package tests
bun test apps/cli              # CLI integration tests
```

### Before finalizing any work

Always run this checklist before considering work complete:

```bash
bun run typecheck              # Zero TypeScript errors across all workspaces
bun run lint                   # Zero ESLint warnings
bun run check-look             # One look: names each file, line and what to use instead
bun run format                 # Prettier formatting (auto-fixes)
bun run test                   # All TS tests pass
```

If any of these fail, fix the issues before committing.

### Docs ship with the change

The user-facing documentation is a shipped surface, not a follow-up. It lives in `apps/marketing/src/content/docs/` (~50 pages; nav, search, and `llms.txt` are all derived from each page's frontmatter) and is served at `/docs` on the marketing site.

**Every change that alters what a user sees or does must update the docs in the same change.** A new surface, a renamed control, a moved default, a behaviour a page now describes wrongly. A page that documents the old way is worse than no page: it is a confident wrong answer.

Before considering any user-visible work complete:

1. Find the pages that describe what you touched. Read them, don't guess:
   ```bash
   grep -rln "<feature or control name>" apps/marketing/src/content/docs/
   ```
2. Update the prose, and bump `updated:` (plus `readTime:` when a page gains or loses a section).
3. A new page needs full frontmatter — `title`, `description`, `group`, `parent`, `order`, `eyebrow`, `updated`, `readTime` — because nothing else registers it with the nav or the search index.
4. Check the README and `docs/API.md` too when the change alters the pitch, the feature list, or a public API.
5. Follow the [Voice and tone](#voice-and-tone-all-copy-and-ui-text) rules below. They are enforced by review, not by a linter.

If a change genuinely has no user-visible surface (an internal refactor, a type-only change, a test), say so in the commit body rather than skipping this silently.

### Product metrics ship with the change (PostHog)

When you build a new feature or make a significant UI change, decide whether it needs product metrics before considering the work complete. If we cannot tell whether anyone uses the new surface, we cannot decide whether to invest in it or cut it.

Every product event lives in the typed taxonomy in `apps/terminal/src/lib/analytics-events.ts`: an event and its exact allowed properties are declared there, and call sites emit through `track()` — never `captureEvent()` directly — so an event cannot grow an undeclared property without touching that file. That file is also where the privacy review happens, so read its header rules before adding anything (no PII, no financial exposure, no instrument symbols on trade events; identifiers that name our product surface are fine).

The checklist:

1. Ask what question the new surface raises: "do people find it", "do they finish the flow", "which variant do they pick". If there is a question worth answering, there is an event worth adding. Not every change needs one — a metric nobody will look at is noise; say so in the commit body when you deliberately skip it.
2. Check whether an existing event already covers it before declaring a new one: `grep -n "track(" <files you touched>` and scan `AnalyticsEvents` for a matching name. Extending an existing event's properties beats a near-duplicate event.
3. Declare the event and its property type in `analytics-events.ts` with a doc comment saying what it measures, then call `track()` from the feature code. Follow the existing naming style (`snake_case`, funnel stages as `<thing>_<verb>`).
4. Remember analytics is opt-in and consent-gated — `track()` already no-ops without consent, so never add your own consent check or a second capture path around it.

These rules apply to every string a user reads, not just docs: terminal UI text (translation keys, toasts, dialogs, tooltips, empty states, error messages, onboarding), docs pages, marketing copy, READMEs, release notes, plugin store listings, CLI output. If a user sees it, it follows these rules.

**Never write an em dash (—) or en dash (–). No exceptions.** This is the single most reliable tell of AI-written prose and it undermines credibility with the developers we are courting. Restructure with commas, colons, parentheses, or separate sentences instead. Before committing, grep everything you touched:

```bash
grep -rn "—\|–" <files you changed>
```

Hyphens in compound words are fine. Arrows (→, ↔) and Δ in technical text are fine.

The rest of the voice:

- **No `**Word** — description` bullets.** Use `**Word.** Description` or a plain sentence.
- **Write like a developer who markets, not a model that summarizes.** Lead with what the thing does and why the reader cares. Sell with concrete specifics: counts, guarantees, real numbers, named behaviors. Skip filler adjectives.
- **Vary sentence length.** Keep some short. Uniform medium-length sentences read as generated.
- The approved reference for tone and structure is the pairlens-charts README (`Pairlens/fast-financial-charts`).

New terminal UI strings land in `apps/terminal/src/locales/en/translation.json` first: get the English right there, because the other sixteen locales are translated from it. Internal-only text (code comments, commit messages, this file) is exempt, but do not let internal habits leak into shipped strings.

## Code Style

- **Prettier**: no semicolons, single quotes, trailing commas
- **ESLint**: TanStack config (`@tanstack/eslint-config`)
- **TypeScript**: strict mode, ES2022 target, no unused locals/parameters
- **Package manager**: Bun (not npm/yarn) — `bun add`, `bunx`, `bun test`

## Environment

No `.env.local` is required for development. `bun run dev` works out of the box with `scripts/dev.ts` injecting all required env vars.

For self-hosted production, create a root `.env.local`. Env precedence (later wins):

1. Git root `.env.shared` (committed defaults)
2. Git root `.env.local` (local secrets)
3. Current checkout `.env.shared`
4. Current checkout `.env.local`
5. Shell/CI environment variables

### Key Environment Variables

| Variable              | Used by  | Purpose                                                                                                                    |
| --------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------- |
| `VITE_APP_SERVER_URL` | Terminal | App Server URL. Dev resolution when unset: local `:4046` if running, else Pairlens Cloud (`https://api.pairlens.finance`). Explicitly empty = standalone (auth off) |
| `PAIRLENS_STANDALONE` | Terminal | `1` = fully offline dev: no App Server, auth off, cloud panels hidden, local persistence only |
| `VITE_REGISTRY_URL`   | Terminal | Plugin registry URL (auto-derived for local dev)                                                                             |
| `VITE_PAIRLENS_DISABLED_FAMILIES` | Terminal | Build-time, comma-separated `PluginFamilyId` list this deployment does not ship (e.g. `predictions,cex-futures,equities`). Unknown ids and the `required` families (`core`, `intelligence`) are warned about and ignored. Unset = every family enabled |
| `VITE_PAIRLENS_HOSTED_AI` | Terminal | Build-time, `1`/`true` = bring back hosted AI through the App Server proxy, with its sign-in gate, plan screens and billing section. Unset (the default) = the user's own AI is the only AI path |
| `TERMINAL_PORT`       | Terminal | Dev server port override (worktree-derived by default)                                                                      |

Production **desktop release builds** must set `VITE_APP_SERVER_URL=https://api.pairlens.finance` in the environment of `tauri build` (the dev-time cloud fallback lives in dev scripts only — a bare production build defaults to standalone).

Server-side variables (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `AI_GATEWAY_API_KEY`, `CMC_API_KEY`, ...) belong to the App Server and are not used in this repo.

## Key Patterns

### Plugin System

Capability-based plugin resolution in `packages/plugin-system/`. Plugins declare capabilities (market-data:candles, market-data:ticker, market-data:orderbook, market-data:trades, market-data:history, trading:orders, ai:inference, theme:override, etc.) via manifests. The `PluginResolver` finds the best plugin for a requested capability.

**What a call is about travels with the call.** The last argument of `execute` and `subscribe` says it, and it is required: `aboutPair(market, pair, timeframe)` from `lib/pairs.ts` (which adds the kind of market), `{ market }` when there is no pair, `{ market: null }` when the question is about no market in particular, which only plugins that serve `'*'` answer. The manager remembers nothing. It used to, and what one panel had asked was there for the next: a chart of a token on a chain hid every exchange account, and the NFT tape asked OpenSea for the sales of BTC-USDT. When a plugin is asked directly, `contextFor(...)` makes its `context`. The country is read at every call, because an exchange takes an empty one for "nothing is restricted here".

The terminal integrates via `PairlensProvider` (`src/lib/pairlens-provider.tsx`) for plugin lifecycle, and `MarketDataProvider` (`src/lib/market-data-provider.tsx`) for market data streaming. Market connector plugins connect directly to exchange WebSockets — no intermediate server. Candle streaming uses `pluginManager.subscribe('market-data:candles', ...)`.

**Capability IDs** (source of truth: `packages/shared/src/plugin-types.ts`): `market-data:discovery`, `market-data:discovery:search`, `market-data:candles`, `market-data:ticker`, `market-data:ticker-snapshot`, `market-data:orderbook`, `market-data:trades`, `market-data:history`, `market-data:symbol-logo`, `market-data:events`, `market-data:pool-stats`, `market-data:launchpad`, `market-data:session`, `market-data:funding`, `market-data:liquidations`, `market-data:options`, `market-data:bridge`, `ai:inference`, `ai:web-search`, `rpc:solana`, `trading:orders`, `trading:balances`, `trading:positions`, `trading:bridge`, `workflow:step-types`, `theme:override`, `chart:indicator` (plus `notification:channel`, defined in the type but with no bundled provider yet; `workspace-store:catalog` is served by the bundled `pairlens-community` store plugin). Note: there is no `ai:context` or `ai:search` — AI capabilities are exactly `ai:inference` and `ai:web-search`; chat vs research is a runtime `purpose` selector on `ai:inference`, not a capability. The community tier denies `trading:*` (bridge execution included) and `rpc:solana` — the denylist lives in `apps/registry/src/community.ts`.

Every official manifest also carries a `metadata.family` stamp; see "Plugin families" under Bundled plugins for what a family does and does not affect.

### Custom Python Indicators

Users write chart indicators in **Python** (Pine-Script-like, but real Python with pip dependencies), authored in the `/indicators` workbench (left-nav entry; CodeMirror editor + live preview). Execution is local-only: **Pyodide (CPython→WASM) in a dedicated Web Worker** (`apps/terminal/src/lib/python/` — runtime host, worker, RPC protocol, and the `pairlens` Python SDK in `pairlens_sdk.py`). Pyodide core assets are self-hosted from `public/_pyodide/` (staged from node_modules by a Vite plugin, gitignored); compiled wheels (numpy…) come from jsDelivr and pure-Python wheels from PyPI via micropip (hosts in the desktop CSP baseline). Candles cross the worker boundary as transferable Float64Arrays.

A script exports `meta = indicator(title=..., pane='overlay'|'sub', inputs=[...], series=[...])` plus `compute(ctx)` returning per-series arrays; the extracted `CustomIndicatorMeta` (`packages/shared/src/plugin-types.ts`) drives the chart picker entry, params/settings UI, and the generic multi-series presenter in `@pairlens/fast-financial-charts`. Distribution rides the plugin system via the **`chart:indicator`** capability: the user's own scripts are served by the bootstrap `user-indicators` plugin (backed by the `pairlens:indicator-scripts` store), any script exports from the workbench as a standalone sandbox-safe plugin zip, and installed plugins contribute indicators through the same capability (collected in `apps/terminal/src/lib/indicators/custom-indicator-registry.ts`). In the chart engine, `custom:*` indicator types compute asynchronously on the main thread via registered `IndicatorDefinition`s; Python runs on bar close / param change (1s-throttled forming-bar refresh, cached otherwise).

**Run is where the eyes are.** The Run in the top bar was missed, so the chart carries one whenever there is a reason to press it (`components/indicators/run-buttons.tsx`): big before the first run, small once the code is not the code that drew the picture (`edited` in `use-script-run.ts`). Pressed, it flies up into the bar (`lib/motion/fly-into.ts`), and what the script draws comes in from left to right over the candles that were already there (`lib/motion/draw-across.ts`). A template nobody touched runs by itself (`isExampleScript`). What somebody wrote or imported always waits for a press.

### The AI Assistant

**One assistant for the whole terminal, and the terminal owns the agentic loop — every bit of it is client-side.** It replaced four separate chats (the `copilot` pane, the `research` pane, and the builder rails on indicators/bots/workflows/notifications), which is why those panes and `lib/copilot-brain.ts`, `lib/plugin-chat-transport.ts` and `lib/assistant/*-brain.ts` no longer exist.

- **Where it lives.** `components/assistant-dock/` (the bubble in the rail, chat window, conversation, research + approval cards) and `lib/assistant-core/` (registry, brain, transport, tools). Mounted in `routes/_terminal.tsx` as a sibling of the mobile/desktop branch, so it survives every navigation and the shell swap. The window is **always mounted** and only animates visibility: minimizing must not kill a run in flight. Toggle is `Mod+/` or `Mod+J` (Ctrl+J is the downloads list in Chrome and Firefox). In the assistant everything the AI says or lights up is `bg-field-iris text-ink`. Phones render no dock (no room); their Assistant tab mounts the same `AssistantConversation`.
- **The surface registry is the spine** (`lib/assistant-core/surface-registry.ts`). Chart, layout and workbench state live BELOW `<Outlet />`; the dock lives above it. Mounted surfaces register live closures via `useAssistantSurface` (`getContext`, `getSuggestion`, `getActions`, `getPriority`) and the assistant reads the union each turn. That is what makes the bubble's line contextual, and it is the only way a pane can publish an action that cannot be global: see `lib/layout/layout-assistant-surface.tsx` (`add_pane` / `remove_pane`). Everything is read through live closures, so the registry version only moves on mount/unmount: a surface that changes what it publishes while staying mounted must bump `revision`.
- **Handles cross the Outlet through the ServiceRegistry**, not the surface registry: `chart-actions` (`lib/assistant-core/chart-service.ts`, registered by both `components/terminal/chart-pane.tsx` and `mobile/chart/mobile-chart-service.tsx`) and `indicator-workbench`. A registered handle must be a `useMemo(..., [])` of getters over a ref, or it re-registers and notifies every listener on each render.
- **Tools** (`lib/assistant-core/tools.ts`) are the union of the four old sets plus `navigate_to`, `get_screen` and the two for research (`deep_research` hands over, `read_research` reads). Everything is declared up front (AI SDK's `prepareStep` can narrow `activeTools` but not swap the tool map) and `activeToolsFor` hides the 27 chart tools when no chart is mounted. Which of them the MODEL is told about is a second, separate cut: `tool-sets.ts` files the special jobs in sets, and a set comes in with the screen, with `open_tools`, or because the model called one of its tools. File a new tool there unless most questions need it (`tool-sets.test.ts` caps the everyday ones). A read that fits a tool we have is a parameter, not a tool: `get_candles` takes `indicators` and computes them without a chart (`lib/indicators/read-indicator.ts`: built-in ones with the chart's own engine, the user's scripts through Python). Reads run in the transport; trades return proposals that render as confirm cards; `ask_user` and `needsApproval` actions ship without an `execute` so the run parks until the user answers.
- **A request begins with the whole request before it, byte for byte**, because that is all a provider caches: tools, a system prompt that never changes, then the conversation. So nothing that changes goes in `buildAssistantSystemPrompt`. The date, the venues, the screen and the guides travel in a `<terminal_state>` block in front of the question they were true for, and `conversation-prefix.ts` remembers it so the next turn repeats it unchanged (in memory, never saved). `assistant-transport.test.ts` compares consecutive requests. Claude has to be asked to cache: the marks are in the Anthropic and OpenRouter plugins, pinned by `inference-effort-wire.test.ts`.
- **An AI places orders without a tap where a person allowed it, and only there** (`lib/orders/standing-ok.ts`). A `StandingOk` names paper or one live exchange and lasts a session, a day or for good; the assistant's list is `stores/trade-consent-store.ts`, each outside agent has its own in `lib/agents/connected.ts`, and neither covers the other. It is given on the order card or in Settings (`order-lasts.tsx`, `orders-alone.tsx`), always through `giveOk`, which asks "Before you trade" and the password first, and `standingOk` answers nothing while that checklist is not accepted at its current version. That is the one thing Juani never wants skipped, in the terminal, the CLI or MCP. "Session" means this run of the app (`lib/app-run.ts`), not this window. No tool may give, extend or widen one: `lib/agents/__tests__/trade-alone.test.ts` reads the source for who can.
- **What the assistant was allowed is paused once a conversation has read the web** (`lib/copilot/outside-text.ts`). A page can be written to steer a model, so from the first `web_search`, `deep_research`, `read_research` or `get_news` that brought text in, an order waits for a tap: `place_order` stamps `readOutside` on its proposal, `unattendedOrderMode` counts only what was allowed on a card that said so (`evenAfterWeb`), and each later answer carries the mark in its metadata so trimming old messages cannot lift it. Not knowing counts as yes. A new tool that returns prose written by strangers goes in `OUTSIDE_TEXT_TOOLS`.
- **Conversations are many, local-first, and synced only on request.** Threads live in `stores/assistant-conversations-store.ts`: a small index key plus one key per thread, holding whole `UIMessage`s so tool parts, research cards and order proposals survive a reload. Every thread keeps its own AI SDK `Chat` in `lib/assistant-core/chat-sessions.ts` (`AssistantChatSessions`), and the hook is handed the instance (`useChat({ chat })`), so clicking another History row only changes which Chat is on screen: the previous run keeps streaming and persisting in the background, the bubble reports the busiest live run, and deleting a conversation is the one thing that aborts its run (`prune`). What a page, the search or the Web panel asks (`askAssistant`) always starts a conversation of its own, and a `schedule_check` comes back to the one that set it, so nothing lands in a thread about something else. Titles come from `lib/assistant-core/conversation-title.ts`: the first message names the row instantly, the model is asked in the background for a better one.
- **What the user says about themselves is two notes** (`lib/ai/trader-notes.ts`, `components/settings/trader-notes-block.tsx`): how they trade and how to answer them. They go last in the system prompt, so changing one keeps what a provider caches before it, and the writer of a research report gets the first. A note is text for the model and nothing else: no code that checks, sizes or approves an order may read one. The fields ask about style and rules only, never income, savings or a risk score (that is the start of personal investment advice). They travel with the tier-1 preferences but belong to the `assistant` sync domain, so they stay on the device until that switch is on.
- **What it remembers is a list the user agreed to, line by line** (`lib/assistant-memory/`, `lib/assistant-core/memory-tools.ts`, `stores/assistant-memory-store.ts`). Three kinds: a rule, how to answer, and an idea in play (one instrument, a price that proves it wrong). `remember` keeps nothing, it puts a question on a card. Its `quote` is looked up in the messages that carry `metadata.typed` (`own-words.ts`): starters, planned checks and panels also send messages in the user's name, and only typed ones count, so nothing a web page said can become a memory. Like a note it is text for the model, and no code that checks, sizes or approves an order may read it. The list travels in the question's `<terminal_state>` and only again when it changed; an idea comes along only over its own instrument. `idea-watch.ts` judges ideas on closed candles of their own venue (`probeVenueHistory`, never the fallback chain), one window for all. Same sync domain as the notes, but merged line by line (`mergeMemory`). The screens are `components/assistant-memory/`: the card is drawn from the tool's saved output and finds its answer back by the call's id (`ask`), so a reload shows what was said. A rule that names a daily loss or a number of trades may set the real limit (`rule-limits.ts`), only through a tap and never looser than what is there. `<IdeaWatcher />` runs in `_terminal.tsx`; what it finds is told by the bubble on a computer and by a message on a phone, never as an order. `lib/assistant-memory/__tests__/no-orders.test.ts` lists who may import any of it.
- **There is one research system, whoever asks** (`lib/research/`, `stores/research-store.ts`, `components/research-page/`, route `/research`). `desk.ts` is the only place that starts a report: the page, the chat's `deep_research` tool and a report that looks again all go through `startResearch`, land in the same list and run in `<ResearchHost />` (`_terminal.tsx`), so no page has to stay open. Four rules Juani set, each with a test. **Nothing that costs the user starts by itself**: a report looks again on its own only with its `again` switch on, and that is off. **No second report while one holds**: `existingFor(ask)` answers by `askKey` (the subject, the question, their words), and a new one takes an explicit "write a new one anyway" (`anew` in the tool). **Every report ends**: `good-until.ts` settles the day and the price, `expiry.ts` checks both with a calendar and closed candles of the report's own venue, never with AI. **The AI and the effort are said before it starts**: `ai-word.tsx` opens the chat's own picker, and `depth.ts` turns the effort into searches, pages and minutes, so change a number there and look at the sentence on the page.
- **A report is blocks, and the model never writes a price.** `ask.ts` holds what can be asked per kind of thing (`RECIPES`: its parts, how many days it holds), `write-prompt.ts` shows the writer only the blocks that fit, `draft.ts` reads its JSON generously, and `build-report.ts` with `figures.ts` makes the report: levels move to where the chart turned, a link needs a page that was read, a quote has to be on it, a figure needs a source. What does not hold is left out and the rest stays. What is counted from candles (months, falls, what came after a day) is in `price-figures.ts`, the sums over figures of a page (the rest of a bridge, the tiles) in `page-figures.ts`. A new block is a type in `report.ts`, a schema in `draft.ts`, an example in `write-prompt.ts` (`HOW`), its place per question in `shapes.ts`, a line in `report-text.ts`, its sketch in `work/ghost.tsx` and a view in `components/research-page/blocks/`, with its readout in `reading.tsx` (pointer, finger and arrow keys) and its colours from `--rs-1` to `--rs-5`. `examples.test.ts` fails when an example is not a block the terminal would keep, because a model copies what it is shown. A new question is a line in `RECIPES`, its place in `QUESTIONS`, searches in `searches.ts` and its words under `researchPage` (`title`, `pick`, `note`, `gets`).
- **A report at work is the report, not a waiting room** (`components/research-page/work/`, `lib/research/live.ts`). `ReportScreen` is one instance from the first search to the last block, so finishing moves nothing. `run-research.ts` says everything as an event (a search and its answer, a page, a chart, a note, a thought, the draft) and `after` in `live.ts` folds them into `ResearchLive`: a new step of the work needs an event, never a timer that pretends. The writer's JSON is read while it arrives (`follow-draft.ts`), and a block is shown only when it is whole and `build-report.ts` has let it through, in the place it keeps. What is not whole yet is a sketch of its kind (`ghost.tsx`, bars unless the kind is listed there). The follow-up tells what it found with the `note` tool, and a note about a page no search returned is refused. Whoever reads along is never pushed: nothing comes in above their line, and one turn of the wheel ends it.
- **What a report names can be pressed, and is never guessed** (`lib/research/names.ts`, `components/research-page/names/`). The writer sends a list (`named`: symbol, name, what it is). A report without one is read by rule: a symbol in brackets counts when the name in front of it is the company we know by it (`companies.ts`), so Airbus (AIR) stays a word instead of opening AAR. `useReportNames` finds where each one opens, and what nobody here lists stays a word too. Text of a report goes through `<Say>`, a row that has a symbol through `<RowName>`: a new block uses them, a quote never does. Resting on a name opens the hover card of Movers beside it (`data-peek-word`, placed by `standByWord`), on a phone a tap opens it as a sheet (`mobile/screens/research/name-sheet.tsx`). On paper there is no provider around it, so a name is a word.
- **What is asked fits what it is, not where it trades.** `kinds.ts` says what a coin is by its letters (money, network, project, stablecoin, metal, memecoin, currency or commodity), which ticker is a fund, and which stock is behind a share sold as a coin (TSLAX, OIL(USOON)). `kindOf` in `ask.ts` turns that into the questions and the parts on offer, `searches.ts` and `write-prompt.ts` into what is looked for and written. On a chain a name proves nothing, so a DEX token is always `token`. `kinds.test.ts` holds down that nobody asks how bitcoin earns money.
- **A question about a report is answered in the report** (`follow-up.ts`, `components/research-page/follow-ups.tsx`), never in the assistant's window: Juani found that distracting. `desk.askFollowUp` puts it in `report.asked` and writes the answer there, words with blocks between them, under the rules of the report. One answer at a time per report, it goes on when they leave the page, and one that was cut off waits to be asked again. While it is written the page belongs to whoever reads: `follow-end.ts` goes along until the question is at the top and lets go at the first wheel or finger, `keep-place.ts` holds the line being read in engines without scroll anchoring. The elements of a text that is still arriving are never made while rendering (`ELEMENTS` in `research-markdown.tsx`): a new function is a new component, so every word took the whole answer off the page, and a finger lost what it was moving. `scripts/e2e/report-answer.smoke.ts` asks and scrolls in the built app. It is not about the report's subject only, Juani asked for that: `question-reads.ts` gives it every read of the terminal under any report, tells it to look there before the web, and keeps out what is about the user. A new read of the assistant is filed there, in `QUESTION_READS` or in `NOT_FOR_QUESTIONS` with the reason, or `question-reads.test.ts` fails. A drawing says whose it is with `of`, and `answer-blocks.ts` reads that one's own candles and stamps the block with its name and exchange (`Whose`).
- **A read that names no exchange goes where the thing trades** (`lib/copilot/read-target.ts`, `lib/market-ref/where-it-trades.ts`): on the exchange in use when it lists it, on a connected one that does when not, never a stock broker for a coin nor one that turns the user's country away. For reads only. An order keeps `resolveTarget`, which stays where the user is.
- **A report leaves as PDF, Word, Excel or CSV, made on the device** (`components/research-page/export/`, `lib/office/`). `tables.ts` turns each kind of block into tables with an optional chart, and everything else is built on that: the CSV, the workbook, the charts in Word and "See the numbers" on the page. `document.ts` puts the report in order once, for Word and for paper. `lib/office/` writes the office files itself (`fflate` for the zip) and knows nothing about research; it loads on first use. The PDF is the browser's own print (`paper.tsx`: the real blocks on white, in a `.rs-paper` sheet), which in the desktop app needs `core:webview:allow-print`. `foot.ts` is what stands under a page (logo, title, day, number); only Chromium can write in the margin of a page, so Safari, Firefox and the Mac and Linux apps get it once, at the end (`data-plain`). While a page is laid out for paper the viewport stamp stands still, or a phone would print the desktop. A new block needs a case in `tables.ts`; `export.test.ts` goes through every kind. Two rules: text of a page or a model never becomes a formula, and no office file names the person who made it.
- **Research has a colour of its own** (`--section-research`, cyan). It wore the assistant's iris in 0.11.0, and the assistant's window opens on top of it, so the two ran into one. On the Research page iris is only the AI that does the work.
- **Research reads strangers in one step, and that step has nothing to lose** (`run-research.ts`). `gather.ts` and `evidence.ts` read what the terminal has (through the assistant's own read tools, none required) while `searches.ts` asks the web; `look-further.ts` lets a model follow up; the writer has no tools. The follow-up sees web pages, so it never gets the user's notes, an account or an order tool, and `open_page` takes only an address a search returned: `run-research.test.ts` holds that down. A run that stops keeps its pages (`KeptMaterial`) and goes on from them. A search plugin may offer `readPages` (Tavily, Exa). Reports stay on the device: there is no sync domain for them yet.
- **An answer loads nothing from the web by itself.** Pictures in chat and report markdown render as their words: the address is the model's, and it would be fetched without a press.
- **`assistant` is the one opt-in sync domain.** `SyncDomain.defaultEnabled` is absent (= true) everywhere else and `false` here, which gives the switch a third state: no entry at all means "not asked", and that is the only state the conversation list's `AssistantSyncBanner` renders in. Either answer writes an explicit boolean and retires the banner for good; Settings → Cloud Sync owns it afterwards. The old lossy path is gone for good (`api.getAiMessages`/`saveAiMessage`/`clearAiMessages`, the `copilot` domain, the adapter's `getAIMessages`/`appendAIMessage`): the replacement is a bulk collection at `GET`/`PUT /api/assistant/conversations` carrying whole messages, typed as `SyncedConversation` in `packages/shared/src/persistence-types.ts` and **mirrored into the App Server repo**. The store publishes ONE aggregate key (`assistant.conversations`); the coordinator assembles index + threads at flush time under size caps (25 threads, 250k chars each, 4 MB total) and merges per conversation with `mergeCollections`, never deleting a local thread the server has not seen.
- **The AI is the user's own, and hosted AI is off.** Pairlens does not sell inference. Every AI call resolves a provider plugin the user connected (`resolveAiProvider` in `lib/ai/preferred-provider.ts`; the choice of which connected provider answers is local, `pairlens:ai.provider`, because capability pins are server-only and venue-keyed) and goes from the device straight to that provider. The hosted path still exists in code but is dormant: `lib/hosted-ai.ts` is the ONLY reader of `VITE_PAIRLENS_HOSTED_AI`, and with it unset `pairlens-intelligence` declares no `ai:*` capability, the sign-in and plan gates never render, and Settings has no billing section (`lib/__tests__/hosted-ai.test.ts` reads the source for every module that renders a plan or upgrade component). Do not add an AI surface that leads with sign-in or a plan.
- **Provider, model and effort are one choice, and every AI call resolves it.** `resolveAiChoice(manager, conversation)` in `lib/ai/ai-choice.ts` answers `{ provider, model, effort }` in this order: what the conversation was given, the last pick, the provider's own setting. The chip (`components/ai/ai-provider-chip.tsx`), the transport, the titles and research all go through it, so what is on screen is what is sent. Picks live in `stores/ai-choice-store.ts` (`pairlens:ai.choices`, device only, never synced). The picker (`components/ai/ai-switch.tsx`, opened by `useAiSwitcher`) draws what each plugin answers from `listModels()`; the shared shape and `effortFor` are in `packages/shared/src/ai-models.ts`, and the per-vendor readers in `packages/plugins/src/lib/ai-models.ts`. `unlisted: true` means only the id is known: claim nothing about it. A list that fails or a key that is refused never takes the AI in use away. Effort goes out through the AI SDK's common `reasoning` option. Each answer carries who gave it in `metadata.ai` (`lib/ai/answered-by.ts`).
- **Ask first, connect second.** There is no gate in front of the chat. With no provider connected, `handleSend` in `assistant-conversation.tsx` keeps the question as the thread's one queued turn and renders `components/ai/ai-connect-card.tsx` under it; the flush effect sends it the moment `useCapabilityAccess('ai:inference')` reads `granted`. The connect flow is one dialog, `components/ai/ai-connect-dialog.tsx` (mounted once by `AiSetupDialogHost` in `_terminal.tsx`, opened through `stores/ai-setup-store.ts`): ChatGPT (desktop), OpenRouter sign-in (`lib/ai/openrouter-oauth.ts`, callback route `/connect/openrouter`, paste-the-code on desktop), a pasted key, or a local server. A key is checked against the provider before it is saved (`lib/ai/verify-provider.ts`), and a failed run names the cause (`lib/ai/provider-error.ts`). Every way in ends on the same screen, `components/ai/ai-connected.tsx`, and it starts from the assistant the provider has just jumped into (`lib/motion/courier.ts`): a new one hands `signedIn` or `showConnected` to its last step instead of closing with a toast. A message typed after a failed run is sent, never queued behind it.
- **ChatGPT plan usage is desktop only and has its own rules.** "Continue with ChatGPT" is OpenAI's public-client flow: the Rust side (`apps/desktop/src-tauri/src/oauth_loopback.rs`) listens on 127.0.0.1, `lib/ai/chatgpt-oauth.ts` is the protocol, `chatgpt-session.ts` the stored session, `chatgpt-sign-in.ts` the one attempt in flight. The plugin is spread into `BOOTSTRAP_INFERENCE_PLUGINS` only when `isStandalone`, so a browser build never lists it. The refresh token is single-use and shared by every window: take it only through `chatGptAccessToken()`, which refreshes under a Web Lock and re-reads the keychain inside it. The plugin receives that function and never the session (`buildActivationConfig`). Plan requests leave through `restFetch` (the Rust side): OpenAI sends no `Access-Control-Allow-Origin` for the packaged app's origin, so its webview cannot read the answers, and a dev build does not show that. They are a narrower Responses API (`store: false`, always streamed, no sampling or length settings, tools in a namespace); `packages/plugins/src/__tests__/chatgpt-inference.test.ts` pins what leaves. OpenAI's terms shape the UI: never behind a paid tier, the plan notice every sign-in ends on, "Using ChatGPT plan" and "Manage usage". A manifest config field with `managed: true` (the `session`) is written by the terminal and skipped by every settings form (`editableConfigFields`).
- **Web search comes with the AI.** `resolveWebSearch` (`lib/ai/web-search.ts`) answers with a connected `ai:web-search` plugin (Tavily, Exa) first, then with the AI that is answering when its plugin has `searchWeb`, and never with another connected AI. `searchWeb` (`packages/plugins/src/lib/vendor-web-search.ts`) is a request of its own to the vendor's small model with the vendor's search tool and nothing else: page text can be written to steer a model, so the one that reads it has no tools and no conversation. It is deliberately not a declared `ai:web-search` capability, which would let any connected AI win every search. Google is left out because its terms ask for a search widget next to every grounded answer.
- **Every answer says what it took, and never a made-up amount.** The transport adds up the requests of a run (`lib/ai/answer-usage.ts`, in `metadata.usage`; the Research page shows no costs, Juani decided that) and a provider plugin turns tokens into money with `costOf`: OpenRouter and xAI put the bill in the answer, OpenAI and Anthropic go by the price lists in `packages/plugins/src/lib/ai-prices.ts`. Add a row there when a model comes out. A model without one shows tokens, and one unpriced request takes the amount off the whole answer.
- **Plugin secrets are not plugin config.** A manifest field of `type: 'secret'` (an AI key) never enters the plugin ledger and never syncs. `lib/plugins/plugin-secrets.ts` stores it in the OS keychain on desktop, in the vault in a browser, or, in a browser profile with no vault yet, in plain localStorage (`pairlens:plugin-secrets`) with the dialog saying so and offering the vault. Legacy keys found in the ledger or in synced plugin state are moved out on boot. A new plugin setting that holds a credential must be `type: 'secret'`.
- **Unchanged:** the agentic loop is client-side, and AI provider plugins expose `getLanguageModel()`. The App Server's OpenAI-compatible proxy (`/api/ai/v1/chat/completions`) is only reached by a build with hosted AI switched on.

### Agents from Outside (the MCP server)

Claude Code, Codex and whatever else speaks MCP on the same computer can use the desktop app. Off until somebody connects an agent under Settings, Agents.

- **Three parts.** `apps/desktop/src-tauri/src/agent_door.rs` listens on 127.0.0.1, checks `Host`, `Origin` and the token, and passes the message on. It knows nothing about MCP. `lib/agents/` in the terminal answers it: `mcp.ts` the protocol (2026-07-28 and the older ones with `initialize`), `tools.ts` the tools, `door.ts` the wire between the two, `connected.ts` who may come in. `components/agents/agent-host.tsx` starts it, in one window at a time, desktop only.
- **They are the assistant's own tools**, from `buildAssistantToolSet`, filed by what somebody has to allow in `permits.ts`: look, accounts, screen, build, orders. A new tool of the assistant fails `tools.test.ts` until it is filed there or listed in `NOT_OFFERED` with the reason. An action a screen publishes reaches them through `use_screen_action`, and only when it is on `SCREEN_ACTIONS` there.
- **An agent's order asks first, unless a person said it need not.** `place_order` and `cancel_order` put a card on the screen (`agent-orders.tsx`) and a hold sends it. With a `StandingOk` for that agent (see [The AI Assistant](#the-ai-assistant)) it leaves at once, a message says so, and its button takes everything back. Either way it goes through the same guarded path as everything else, with `source: 'agent'`. The order has to say `account: 'paper' | 'live'` to go without a card: with one allowed and one not, a guess would be ours. The call waits 40 seconds (Codex gives a tool 60), then hands over a number for `check_order`.
- **Never offered:** keys and secrets, permission to trade without asking, changing a risk limit, arming a bot, committing a workflow, and anything that costs the user's AI money.
- **The token is shown once.** Pairlens keeps its SHA-256 on the device (`pairlens:agents`, never synced). The agent keeps the token in its own settings as plain text, and the page says so.
- **Try a change with a real client**, in the built app: `claude mcp add` with the line the page gives, then `claude mcp get pairlens`. The dev server in a browser has no door.

### Drawing live prices

A board holds dozens of streams, so what one price costs is paid sixty times a second. On a computer without a graphics card Discovery drew 36 frames a second in 0.12 and 60 since. These rules made the difference:

- **One clock** (`packages/market-engine/src/beat.ts`). Everything that waits its turn goes out on the shared `beat`, eight times a second: queued frames of `StreamThrottle`, the trades tape, the end of a price flash. React takes all state set in one task as one render, so forty prices cost eight renders instead of forty. Never give a stream or a row a timer of its own.
- **What a tick changes is a component of its own.** The row, the logo and the drag handles around a price do not subscribe (`WatchlistQuote` in `watchlist-pane.tsx`). `useTickerStream` keeps quiet about a frame that reads the same; only the chart asks for `everyFrame`.
- **Only `transform` and `opacity` may move on something live.** The graphics card does those alone. A fading colour, background or width is worked out and painted again for every frame, and it took four fifths of the time Discovery had. `components/terminal/__tests__/live-cells.test.ts` reads the source for it; bars go through `depth-bar.tsx`.
- **`TerminalLayout` reads nothing that changes while somebody trades.** Everything hangs under it. The address, the account and the open windows are read by the leaves that show them (`components/chrome/`, `stores/shell-store.ts`), and `useLocation()` without a `select` renders for every address. `chrome/__tests__/shell-renders.test.ts` lists what the shell may call.
- **A press answers before the page is built.** Navigating renders inside the event, so a press that builds a whole board goes through `afterPaint` (`lib/after-paint.ts`).
- **The start waits for nobody.** `pairlens-provider.tsx` activates plugins from the ledger on the device; what the account says comes later and restarts only what it changed (`lib/plugins/account-plugin-states.ts`). No `await` on the App Server may come back into it.

### Board and page chrome

The rules for the look are in `packages/design-system/docs/` (`look.md`, `words.md`, `motion.md`, `terminal.md`). Read `terminal.md` before restyling anything: it says which of three volumes a screen speaks at, which tokens survive all 18 themes, and that green and red mean money and nothing else. What follows is how the terminal is put together.

**The board is flat** (`components/layout/board/`). Every column, title row, seam and panel stands side by side in one element, placed in pixels by `geometry.ts` (no React, no DOM, tested as arithmetic). A panel (`pane-box.tsx`) is the same element from the moment it is added until it is closed, so rearranging never remounts it: a chart keeps its zoom, a list its scroll, a Web panel its session. Never nest panels in their cells again, that is what used to take them down. While a panel is in your hand (`hand.ts`: plain DOM, one frame loop, two springs) the board is drawn as it would be after letting go, with a gap of the move's own colour (`gap.tsx`) where it lands; React hears about it only when the PLACE changes. `find-place.ts` always reads the board as it was at pick-up.

**The old look stays gone.** `scripts/check-look.ts` runs in CI and before every push and refuses it by name: Tailwind's own colours (`text-amber-500`), a colour written by hand outside the token files, gradients, glass, glows, `bg-muted/40`, small spaced capitals, tokens that no longer exist (`--sidebar-*`, `--orb-*`, `font-serif`), a component in `packages/ui` nothing uses, and a plugin bundle (`public/_sdk/pairlens-ui.js`) older than its components. A line with a good reason says so right above it: `look-ok: the fade at the edge of the list`. Fix the line rather than loosen a rule.

**Surfaces.** The ground is `--background`, a column is one `--card` surface with no border (`rounded-board`, 12px padding), and the third step is a well (`bg-well`, no border), for inputs, tickets and quoted blocks. Panes draw NO card of their own. The only line is the hairline between two stacked panels: `--pane-rule`, drawn by the seam that resizes them (`seams.tsx`) or by `PaneRule`. Columns are separated by ground, never by a rule. The ghost of the board (`layout/board-ghost.tsx`) stands on the same geometry while connectors start.

**A board holds as many charts as somebody puts there** (`lib/layout/several-charts.ts`). The board has one pair of its own (the address on a page, the pair variable on a workspace), and the book, the ticket and every panel without a pair follow it. A panel with a pair of its own keeps it as a pin (`overrides['active-pair']`), and picking there never moves the ticket. A page has one stream, with one timeframe and one set of drawings in it, so every chart but the first gets a timeframe pin and with it a stream of its own. Whether a panel fits twice is `isOnePerBoard` (`reducer.ts`): a `singleton` that needs a pair is one per page and free on a workspace, so do not make a panel about one pair a singleton to protect the page. What the assistant does with the board on screen is `lib/layout/board-actions.ts`, and `board-panes.ts` in `lib/assistant-core/` turns "PEPE" into a pair on an exchange that lists it. The chart tools work on the chart in use (`use_chart`); an order never goes by it (`severalOpen` in `trading-tools.ts`).

**The title row belongs to the place, not to the pane** (`cell-frame.tsx`): 20px for one name, 28px for tabs, nothing for a `compact` pane or one in `OWN_TITLE`. A pane puts one trailing metric beside it with `<PaneHeaderMetric>` (`pane-header-slot.tsx`). Close and grip are laid out at rest and shown by CSS (`data-over` on the frame), never by board state. What that costs a pane author: no horizontal padding (the column's 12px is the inset), no rule under a column header or above a footer, no `bg-background` on a sticky thead, and no in-pane title repeating the pane's own name. A row that lights up reaches 8px into that inset (`-mx-2 px-2` on the row and on the list that scrolls), and the board cuts a panel that much further out (`--pane-bleed` in `board.css`), so the root of such a pane may not have an `overflow-hidden` of its own: it takes the rounded corners off. `layout/__tests__/board-chrome.test.ts` reads the source for that and for the sticky-thead trap. The shared voice is `components/panes/`: `pane-primitives.tsx` (`Th`, `PaneColumnHeader`, `PaneFootnote`), `figures.tsx` for big numbers, `pane-skeletons.tsx`, and `pane-notice.tsx`, the one thing a panel says when it cannot show itself (locked keys, no account, not listed, desktop only). It measures its own panel, so one notice fills a chart and folds to a row in an 80px strip.

**Panels that lead with an answer** (`components/market-read/`, the sums in `lib/market-read/`, plain functions with tests): `timeframes`, `big-trades`, `seasonality`, `correlation`, `price-alerts`, `notes`, `position-size` and `expected-move`. `kit.tsx` holds what they share. Three rules: say where a number comes from when it is not the pair on screen (Seasonality names the exchange it borrows months from), tell "no answer" from "not enough history", and no panel places an order: Position size hands an amount to the ticket through `stores/ticket-draft-store.ts`. `big-trades` opens up to eight live streams, so it must close them when it unmounts.

**A redesigned panel must not lose data the old one showed.** That holds for every later change of look too.

**The rail and the top bar say where you are, in colour** (`components/chrome/rail-chrome.ts`, `header-chrome.ts`). The current section is a solid block of its own `--section-*` hue with an ink icon, and the same block opens the top bar. Charts has no hue of its own: it takes the asset class being traded (`sectionFill`, `assetClassVisual`). Nothing else up there gets a colour. Chips are `--card` with no border, and grouping is space.

**Pages are boards** (`components/chrome/page-chrome.ts`): `PAGE_GROUND`, `PAGE_COLUMN`, `PAGE_COLUMN_FLUSH` and `PAGE_RULE` carry the board's own numbers, and `chrome/__tests__/page-chrome.test.ts` fails when the two drift. There is no inset card, no radius and no shadow around a page.

**One kit per kind of screen.** Look here before drawing a new one:

| For                                                              | Use                                                                 |
| ---------------------------------------------------------------- | ------------------------------------------------------------------- |
| A page that cannot be shown, a crash, "not found"                | `chrome/page-message.tsx`                                           |
| A small window that interrupts and says one thing                | `chrome/moment.tsx`                                                 |
| A tab another site sends you back to (`/connect/*`, checkout)    | `chrome/landing-page.tsx`                                           |
| Sign-in, lock, vault, first visit                                | `components/entry/`                                                 |
| A sentence with words you can change (stores, alerts, new bot)   | `chrome/ask-word.tsx`, `ask-number.tsx`, `ask-finder.tsx`           |
| A number you drag                                                | `chrome/use-scrub.ts`; typed numbers go through `lib/read-number.ts`, which reads "46.000" the way the language does |
| Settings, dialog and phone alike                                 | `settings/settings-kit.tsx` (measures its container, not the window) |
| Workflows and notification flows                                 | `components/flow/`: one editor, one canvas, undo for every change whoever made it |
| Toasts                                                           | `components/messages/` over `lib/messages`: never `sonner`. A refused order goes through `orderTrouble`, which reads the venue's JSON into a sentence (`refusal-reason.ts`) |
| A first-time hint on a page                                      | `components/onboarding/section-tours.ts`, placed by `tip-place.ts`  |
| A big line that has to fit                                        | `lib/fit-title.ts`; line heights per writing system are in `lib/writing-systems.css` |

The canvas in `components/flow/` is the one well at page scale, and its steps are the one place that keeps an outline: a step is a real object. Its dot grid goes through `canvas-dot-grid.tsx`, because xyflow scales the dot with the zoom and it vanished below 0.8.

**The store shows boards with their real panels** (`components/workspace-store/live-desk.tsx`, on the card that grows and on the board's own page). It is a board of a realistic size, placed by the same `geometry.ts` and scaled down as a whole, over the drawing of it. Every panel is mounted as it is, so a panel that measures itself uses `offsetWidth`, never its rectangle on screen. Around them stands `BoardPictureProvider`: `useInPicture()` is how a hook knows that nobody uses this board. A hook that writes a choice, listens on the window or tells the rest of the app what is on screen has to ask it, and a ticket shows its form there without an account. What a board is looked at with is in `lib/workspace-store/desk-picture.ts`. A panel stays drawn while its own markup says that it waits (`data-phase`, a shimmer, a spinner) or has nothing to show (`.pane-notice`, `PaneEmpty`), read in `picture-pane.tsx`: build a new panel's waiting and empty states out of those.

**Saved boards.** A user's layout is theirs. When a shipped preset changes, add the old one to `lib/layout/retired-defaults.ts` so an untouched copy of it moves to the new one and an edited copy stays.

**Drawing on the chart is the library's, everything around it is ours.** The charts library draws the tools, places their points, keeps their order and says where there is room beside one. The terminal has the toolbar, the bar, the list and the words (`components/terminal/drawings/`, sums in `lib/drawings/`), and the phone has its own hands on the same drawings (`mobile/chart/drawing-desk.tsx`). A new tool is a line in `lib/drawings/tools.ts`, which both read. Three rules: every tool is placed the same way (a click for each point, or pull), one bar serves them all, and green and red are for a target and a stop only. What the assistant adds is on the chart from the start, and `lib/motion/drawing-hand.ts` only lets the picture wait for its pen. "Fill the ticket" (`use-fill-ticket.ts`) fills fields and never sends. How a stop and a target then travel is `exitsWay` in `lib/orders/ticket-exits.ts`: with the order where the manifest says `exitsOnOrder` (OKX, ByBit; `limit` or `limit-or-money` where only some orders take them), placed by Pairlens after a market order elsewhere, and not at all where there is no such thing. Try it with a mouse in `scripts/e2e/drawings.smoke.ts`.

**The chart is part of the surface it sits on.** `usePairlensChartTheme(surface)` (`hooks/use-chart-theme.ts`) resolves the plot and axis background from the live token, `card` on a board and `background` on the phone, so a WebGL plot never reads as a rectangle inset into its column.

### The Web panel

A browser inside the board, desktop only: `components/web-panel/` (what you see), `lib/web-panel/` (what it does, no React), `apps/desktop/src-tauri/src/web_panel.rs` (the webviews). Users read about it in `docs/web-panel.md`.

- **A page is a system webview laid over the board, not part of it.** `lib/web-panel/pages.ts` owns them: it keeps each one on the `data-web-stage` element of its panel, takes a picture and hides the page when a menu, a dialog or a panel in somebody's hand covers it (`covered.ts`), keeps it alive behind a tab, and puts it to sleep after ten minutes unseen. Nothing drawn in React can lie on top of a live page.
- **A page can never call the app.** No file in `capabilities/` may have a `remote` entry, and no script put in a page may talk back: the shell evaluates one of the fixed scripts next to `web_panel.rs` (`read.js`, `text.js`, `corner.js`) and gets one string. That string is a stranger's text: `reading.ts` checks every field.
- **`tauri-plugin-shell` stays out.** It puts a script in every webview that swallows links to a new tab, which broke them in the panel. Links leave through `tauri-plugin-opener` with `open_js_links_on_click(false)`, and the terminal handles its own (`openLinksInBrowser` in `lib/platform.ts`).
- **With a page open a terminal window is no longer a `WebviewWindow`.** Rust commands about a terminal window take a `Window` and look it up with `get_window`; `get_webview_window("main")` answers None.
- **What a panel was told to show is in its `overrides`**: `site` (an id from `sites.ts`, follows the chart and wins), `url` (one address), `look` (`ticker`, `name`, `contract`) and `about` (the pair it stays on). Shipped boards may use them. Where somebody went from there, what they saved and the corner live in `stores/web-memory-store.ts` and never sync.
- **Security keys and passkeys do not work in it on macOS and Linux.** macOS hands them only to apps with the `com.apple.developer.web-browser.public-key-credential` entitlement, which Apple gives to an organization's account and to an app that starts as a browser. `asksForKey` knows Google's step that waits for one, and `key-note.tsx` says so under the page.
- **The assistant reads a page only through `read_web_page`**, which the panel publishes while a page is open. It is in `OUTSIDE_TEXT_TOOLS`, so from then on orders wait for a tap.
- **Try a change on all three systems.** `.github/workflows/web-panel-check.yml` opens the real app on a Mac and on Windows; `apps/desktop/scripts/web-panel-check/` says how to run the same thing by hand.

### Terminal Routing

TanStack Router with file-based routing in `apps/terminal/src/routes/`. Route tree is auto-generated (`routeTree.gen.ts`). State management via TanStack Query. REST calls via `src/lib/api.ts`. Real-time data via plugin system.

Major surfaces: the `_terminal.tsx` layout group hosts `index`, `pair/$pair` (chart terminal), `research` (reports, see [The AI Assistant](#the-ai-assistant)), `accounts`, `notifications`, `indicators` (Python indicator workbench), `bots`, `plugins` (Plugin Store), `workspace-store` (Workspace Store), `workspace/$workspaceId`, and `workflows`; standalone routes are `onboarding.tsx` (full-page spotlight onboarding), `sign-in.tsx` and `checkout.success.tsx`.

Below 768px none of the `_terminal` children mount at all — the layout returns the mobile shell instead of `<Outlet />`, and the five mobile destinations are local state with the URL kept in step. Adding a route means deciding what the phone does with it: carry it as an overlay, or add it to `DESKTOP_ONLY_PREFIXES` in `mobile/use-mobile-route-sync.ts` so a shared link redirects with a toast instead of looking broken.

### Shared Package Imports

```typescript
import {
  Market,
  Timeframe,
  Candle,
  SignalPayload,
} from '@pairlens/shared/types'
import { computeSignals } from '@pairlens/strategy-engine/compute'
import type { MarketAdapter } from '@pairlens/market-engine/adapter'
import { CandleBuffer } from '@pairlens/market-engine/candle-buffer'
```

## Code intelligence (GitNexus)

The section below is auto-generated by `gitnexus analyze` — do not edit it by hand. A PostToolUse hook reindexes in the background after every commit and merge.

Its contents are pinned by the committed `.gitnexusrc`:

- `name: pairlens` — the index name. Without it the name is derived from the checkout's directory, so a reindex from a worktree renamed the repo for everyone and broke every `gitnexus://repo/<name>/…` read from the main checkout ([#1259](https://github.com/abhigyanpatwari/GitNexus/issues/1259), fixed upstream in 1.6.9).
- `noStats: true` — omits the symbol/edge counts, which changed on every commit and produced a meaningless diff.
- `allowDuplicateName: true` — required because the main checkout and every worktree all register under the same explicit name.

Net effect: a reindex from any checkout regenerates this block byte-for-byte, so it never shows up in `git status` unless GitNexus itself changed. **Requires gitnexus >= 1.6.9** (`npm i -g gitnexus`); older versions ignore `.gitnexusrc`. `.githooks/pre-commit` re-pins the name on the way in as a backstop for machines that are still behind.

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **pairlens**. Use the GitNexus MCP tools to understand code, assess impact, and navigate safely.

> Index stale? Run `node .gitnexus/run.cjs analyze` from the project root — it auto-selects an available runner. No `.gitnexus/run.cjs` yet? `npx gitnexus analyze` (npm 11 crash → `npm i -g gitnexus`; #1939).

## Always Do

- **MUST run impact analysis before editing any symbol.** Before modifying a function, class, or method, run `impact({target: "symbolName", direction: "upstream"})` and report the blast radius (direct callers, affected processes, risk level) to the user.
- **MUST run `detect_changes()` before committing** to verify your changes only affect expected symbols and execution flows. For regression review, compare against the default branch: `detect_changes({scope: "compare", base_ref: "main"})`.
- **MUST warn the user** if impact analysis returns HIGH or CRITICAL risk before proceeding with edits.
- When exploring unfamiliar code, use `query({search_query: "concept"})` to find execution flows instead of grepping. It returns process-grouped results ranked by relevance.
- When you need full context on a specific symbol — callers, callees, which execution flows it participates in — use `context({name: "symbolName"})`.
- For security review, `explain({target: "fileOrSymbol"})` lists taint findings (source→sink flows; needs `analyze --pdg`).

## Never Do

- NEVER edit a function, class, or method without first running `impact` on it.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis.
- NEVER rename symbols with find-and-replace — use `rename` which understands the call graph.
- NEVER commit changes without running `detect_changes()` to check affected scope.

## Resources

| Resource | Use for |
|----------|---------|
| `gitnexus://repo/pairlens/context` | Codebase overview, check index freshness |
| `gitnexus://repo/pairlens/clusters` | All functional areas |
| `gitnexus://repo/pairlens/processes` | All execution flows |
| `gitnexus://repo/pairlens/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
|------|---------------------|
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->
