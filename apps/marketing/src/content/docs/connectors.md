---
title: Connectors
searchTitle: Supported exchanges and connectors
description: Every exchange connector in the Pairlens crypto trading terminal, 14 spot CEXs, six perpetual futures venues, Alpaca for US equities, Kalshi and Polymarket for event contracts, OpenSea for NFT collections, DEX aggregators, and a cross-chain bridge.
group: builders
order: 4
eyebrow: For builders
updated: 30 DEC 2026
readTime: 5 min read
---

**Trading rather than building?** The short version is that all 23 trading venues
work in the desktop app and 17 of them work in a browser, and each asset class doc
lists what its own venues support. OpenSea, for NFTs, works in both. This page is
the developer's view.

Market connectors are plugins that stream data and route orders directly
between your machine and the venue. Pairlens ships with connectors for major
centralized exchanges, six perpetual futures venues, a US equities broker,
two prediction markets, an NFT marketplace, DEX aggregators on Solana and EVM
chains, and a cross-chain bridge.

## Bundled connectors

Each of them has a page of its own, with a picture of it at work, the countries
it leaves out and how to connect it.

**Centralized exchanges (14).** [OKX](/plugins/okx),
[Binance](/plugins/binance), [ByBit](/plugins/bybit),
[Bitvavo](/plugins/bitvavo), [MEXC](/plugins/mexc), [KuCoin](/plugins/kucoin),
[Gate](/plugins/gate-io), [Bitget](/plugins/bitget),
[Coinbase](/plugins/coinbase), [Kraken](/plugins/kraken), [HTX](/plugins/htx),
[Crypto.com](/plugins/crypto-com), [Bitfinex](/plugins/bitfinex) and
[Upbit](/plugins/upbit). Spot only.

**Perpetual futures (6).** [Binance Futures](/plugins/binance-futures),
[ByBit Futures](/plugins/bybit-futures), [OKX Futures](/plugins/okx-futures),
[Hyperliquid](/plugins/hyperliquid), [KuCoin Futures](/plugins/kucoin-futures) and
[Kraken Futures](/plugins/kraken-futures), for linear perpetual swaps. See
[perpetual futures](/docs/cex-futures).

**Brokers.** [Alpaca](/plugins/alpaca), for US equities and ETFs. See
[US equities](/docs/equities).

**Prediction markets.** [Kalshi](/plugins/kalshi) and
[Polymarket](/plugins/polymarket), for event contracts. See
[prediction markets](/docs/prediction-markets).

**NFTs.** [OpenSea](/plugins/opensea), for collection data and Seaport order execution. It is the
one connector serving both halves of its asset class, because it is the only
NFT venue that answers market data and accepts a signed order over an API a
browser can call. Reads span Ethereum, Base, Polygon, Arbitrum, Optimism and
Solana; orders are signed on Ethereum and Base only. No key to set up: OpenSea
issues free keys without an account and Pairlens fetches one on the first read,
and you can paste your own for higher limits. See
[NFT collections](/docs/nft-trading).

**DEX.** [Jupiter](/plugins/jupiter) on Solana, plus an EVM DEX connector
spanning [Ethereum](/plugins/ethereum), [Base](/plugins/base),
[Arbitrum](/plugins/arbitrum), [BNB Chain](/plugins/bnb-chain) and
[Polygon](/plugins/polygon) through the KyberSwap aggregator.

**Bridge.** [LI.FI](/plugins/lifi), for moving one asset between the five EVM chains and Solana.
It quotes routes and tracks transfers as public reads, and signs with the wallets
the DEX connectors already use: the EVM key for an EVM leg, the Solana key for a
Solana one. See [DEX and wallets](/docs/dex-trading#bridging).

**Solana RPC.** [Helius](/plugins/helius), answering the `rpc:solana` capability that every Solana
read and send in the terminal goes through. Bring your own key, or run keyless
against the public node.

**DEX data.** [GeckoTerminal](/plugins/geckoterminal) as primary and
[DexPaprika](/plugins/dexpaprika) as fallback, both read-only. Their prices are
for chains only. When an exchange doesn't answer you get its error, never the
price of a pool with the same name. [DexScreener](/plugins/dexscreener) adds
what lies on both sides of a pool.

**Options data.** [Deribit Options](/plugins/deribit-options), keyless and read-only. It reads the
prices of options on BTC, ETH, SOL, XRP, HYPE, TRX and AVAX for the
[Expected move](/docs/cex-futures#expected-move) panel. You cannot trade options
with it.

**NFT data.** [CoinGecko NFT](/plugins/coingecko-nft), keyless and read-only. It answers a collection's
floor, volume, supply and holders on every chain, and refuses the book, the
tape, items, traits and history rather than returning empty ones, so a fresh
install shows a real floor before anything is configured.

All 23 trading venues work in the desktop app, and OpenSea with them. In a browser,
17 of the 23 do: KuCoin, MEXC, Bitfinex, Kalshi, KuCoin Futures and Kraken Futures serve
REST without CORS headers, so they require the desktop app and refuse cleanly
with a typed error rather than presenting a dead chart. Binance, ByBit and
OKX futures and Hyperliquid all reach a browser, so four of the six perpetual venues
have their charts in the hosted terminal.

One limit is about the account and not the market. The charts of Binance, Bitget, Coinbase, Gate,
Kraken and OKX work in every browser, and trading there may take the desktop app. Binance,
Binance Futures, Bitget, Coinbase, Gate and Kraken let no web page into an account. OKX is
three companies, and only the global one does, so a European, US or Australian account
trades from the desktop app. HTX lets a page trade, but a stop loss and its practice
accounts take the desktop app.

Every CEX connector is built from one shared factory,
`createCexConnectorPlugin`, which is a base class rather than a plugin itself.
Upbit and MEXC are the exceptions on trigger orders: they have none, so
stop-loss steps are refused there rather than faked. Binance, Coinbase and OKX also
take a stop loss and a take profit as one order, which is what a
[workflow](/docs/build-a-workflow) sends them.

A perpetual symbol carries a settle currency that a spot symbol does not have, and
a perpetual order is sized in contracts rather than in the base asset. So the futures
connectors have a manifest and a market table of their own.

All six of them are on our own exchange library, with the spot connectors of OKX,
Binance, ByBit, Kraken, KuCoin, Coinbase, Gate, MEXC, Bitget, HTX, Crypto.com, Bitfinex
and Upbit:
[`packages/exchange-connectors`](https://github.com/Pairlens/trading-terminal/tree/main/packages/exchange-connectors),
MIT licensed. One file there describes what the exchange says and how its orders are
signed, and a shared core does the rest: connections, order books, budgets and what
happens after a cut. The other connectors move to it one at a time.

The two prediction connectors ride a separate runtime with the same shape.
Event contracts have no base and quote asset, no spot symbol, and a price that
is a probability rather than an amount of money, so they get their own bridge
instead of bending the spot one.

OpenSea rides neither. An NFT read is a REST snapshot on a timer rather than a
stream, sizes are item counts, and an order is an on-chain Seaport transaction
signed by the user's own wallet key rather than an HMAC over a request body. It
is closer in shape to the DEX connectors than to any CEX.

## Regional routing

Several venues serve different endpoints by region, and some are unavailable in
some countries. Connectors read the user's country setting and route
accordingly. OKX, for example, sends US and Australian users to `us.okx.com`
and EU users to `eea.okx.com`. ByBit has a company of its own for Europe, at
`api.bybit.eu`, for coins only.

No connector is ever left out for a country, because the next user may live in
another one. Where a venue may not be used in the country somebody declared, the
terminal takes no new account and sends no order that opens anything there, and says
why. Prices, selling, closing and cancelling go on. The list with its reasons and
sources is one file, `packages/plugins/src/venue-countries.ts`, and
[this is what a user sees](/docs/connect-an-exchange#closed-where-you-live).

## Build your own

Any developer can add a venue by implementing the
[`MarketAdapter`](/docs/marketadapter-api) interface and
[publishing to the registry](/docs/publish-to-registry). Third-party connectors
run sandboxed with an explicit network allowlist and signed packages.

Start from `createCexConnectorPlugin` if your venue looks like a standard CEX.
It handles the parts that are the same everywhere, so what you write is the
parts that are not.
