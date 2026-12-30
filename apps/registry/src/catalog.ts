// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  alpacaMarketConnectorManifest,
  anthropicInferenceManifest,
  arcticBlueManifest,
  binanceMarketConnectorManifest,
  bitfinexMarketConnectorManifest,
  bitgetMarketConnectorManifest,
  bitvavoMarketConnectorManifest,
  boomergManifest,
  bybitMarketConnectorManifest,
  coinbaseMarketConnectorManifest,
  cryptoGoldManifest,
  cryptocomMarketConnectorManifest,
  cyberpunkNeonManifest,
  deepseekInferenceManifest,
  earthTonesManifest,
  emeraldMatrixManifest,
  gateMarketConnectorManifest,
  geminiInferenceManifest,
  groqInferenceManifest,
  htxMarketConnectorManifest,
  infraredManifest,
  kalshiMarketConnectorManifest,
  krakenMarketConnectorManifest,
  kucoinMarketConnectorManifest,
  localInferenceManifest,
  mexcMarketConnectorManifest,
  midnightEmberManifest,
  okxMarketConnectorManifest,
  openaiInferenceManifest,
  pairlensCoreManifest,
  pairlensIntelligenceManifest,
  pairlensPredictionsManifest,
  polymarketMarketConnectorManifest,
  royalVioletManifest,
  sakuraBloomManifest,
  terminalClassicManifest,
  upbitMarketConnectorManifest,
  xaiInferenceManifest,
} from '@pairlens/plugins/all'

import { OFFICIAL_LOCAL_ENTRIES } from './official-modules'
import type {
  RegistryCategory,
  RegistryPluginEntry,
} from '@pairlens/shared/registry-types'

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export const CATEGORIES: Array<RegistryCategory> = [
  {
    id: 'platform',
    label: 'Platform',
    description: 'Core services routing through the Pairlens server',
    iconName: 'shield-check',
  },
  {
    id: 'exchange',
    label: 'Exchange',
    description: 'Direct exchange connections for market data and trading',
    iconName: 'unplug',
  },
  {
    id: 'broker',
    label: 'Brokers',
    description: 'Stock broker connections for equities data and trading',
    iconName: 'landmark',
  },
  {
    id: 'predictions',
    label: 'Prediction Markets',
    description: 'Event contract venues for trading real-world outcomes',
    iconName: 'target',
  },
  {
    id: 'ai',
    label: 'AI Providers',
    description: 'Language model providers for AI co-pilot analysis',
    iconName: 'brain',
  },
  {
    id: 'intelligence',
    label: 'Intelligence',
    description: 'Signal detection and strategy computation',
    iconName: 'cpu',
  },
  {
    id: 'discovery',
    label: 'Discovery',
    description: 'Instrument catalogs for browsing available trading pairs',
    iconName: 'compass',
  },
  {
    id: 'themes',
    label: 'Themes',
    description:
      'Visual themes that override colors, chart palette, and UI styling',
    iconName: 'palette',
  },
]

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

export const CATALOG: Array<RegistryPluginEntry> = [
  {
    manifest: pairlensCoreManifest,
    category: 'platform',
    tagline:
      'The core of the terminal: charts, order books, trade entry, and market discovery',
    longDescription:
      'The structural backbone of the Pairlens terminal. Provides all core UI panels including candlestick charts, order books, market depth, trade entry, positions, risk guardrails, markets browser, watchlists, and a web pane. Also includes a hardcoded catalog of popular crypto trading pairs for offline browsing.',
    featured: true,
    featuredImage:
      'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?q=80&w=1740&auto=format&fit=crop&ixlib=rb-4.1.0',
    featuredTitle: 'The complete trading terminal',
    featuredText:
      'Charts, order books, trade entry, risk guardrails, and market discovery. Everything you need to trade, in one plugin.',
    bundled: true,
  },
  {
    manifest: pairlensIntelligenceManifest,
    category: 'intelligence',
    tagline: 'Discovery, search, logos, news and liquidation data',
    longDescription:
      'Pairlens Cloud serves the market data no single exchange publishes: the cross-venue instrument index and search, symbol logos, news feeds, the fear and greed index, top coins, heatmaps, and aggregated liquidation buckets for Binance Futures and Bybit. It carries no AI. The assistant runs on the provider you connect yourself.',
    featured: true,
    featuredImage:
      'https://images.unsplash.com/photo-1617751585781-cd7ea2023587?q=80&w=1740&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D',
    featuredTitle: 'Market data across every venue',
    featuredText:
      'Instrument discovery, news, logos and liquidation maps, built in with zero configuration. Bring your own AI for the assistant.',
    bundled: true,
  },
  {
    manifest: groqInferenceManifest,
    category: 'ai',
    tagline: 'Ultra-fast LLM inference powered by Groq hardware',
    longDescription:
      "Leverage Groq's custom Language Processing Units for the fastest available LLM inference. Supports Llama 3.3 70B and other models with sub-second response times. Requires a Groq API key. Excellent for real-time co-pilot analysis where latency matters.",
    featured: true,
    featuredImage:
      'https://cdn.sanity.io/images/chol0sk5/production/ce0b2266373b3c9722b0bccb9a98441c26c89696-1200x630.png',
    featuredTitle: 'Lightning-fast AI co-pilot',
    featuredText:
      "Groq's custom LPU hardware delivers sub-second LLM inference for real-time trade analysis. The fastest way to get AI-powered signal evaluation.",
    bundled: true,
  },
  {
    manifest: openaiInferenceManifest,
    category: 'ai',
    tagline: 'AI inference via OpenAI GPT models',
    longDescription:
      "Connect to OpenAI's GPT model family for AI co-pilot analysis. Pick any model your account offers, and how hard it thinks, from the assistant. Requires an OpenAI API key. Provides high-quality reasoning for signal evaluation, market context, and trade recommendations.",
    bundled: true,
  },
  {
    manifest: deepseekInferenceManifest,
    category: 'ai',
    tagline: 'AI inference via DeepSeek models',
    longDescription:
      "Connect to DeepSeek's models for AI co-pilot analysis. Pick the model and how hard it thinks from the assistant. Requires a DeepSeek API key. OpenAI-compatible, so the same chat, tools and research loop the other BYOK providers serve.",
    bundled: true,
  },
  {
    manifest: anthropicInferenceManifest,
    category: 'ai',
    tagline: 'AI inference via Anthropic Claude models',
    longDescription:
      "Connect to Anthropic's Claude model family for AI co-pilot analysis. Pick Fable, Opus, Sonnet or Haiku, and how hard it thinks, from the assistant. Requires an Anthropic API key. Known for nuanced reasoning and careful risk assessment in trading contexts.",
    bundled: true,
  },
  {
    manifest: xaiInferenceManifest,
    category: 'ai',
    tagline: 'Grok models through the xAI API',
    longDescription:
      'Connect the assistant to Grok with your own xAI API key. Defaults to grok-4.7; set any xAI model id in the provider settings. Requests go straight from your device to xAI, billed to your xAI account.',
    bundled: true,
  },
  {
    manifest: geminiInferenceManifest,
    category: 'ai',
    tagline: 'Gemini models with a Google AI Studio key',
    longDescription:
      'Connect the assistant to Gemini with your own key from Google AI Studio, which has a free tier. Defaults to gemini-3.8-flash; set any Gemini model id in the provider settings. Requests go straight from your device to Google.',
    bundled: true,
  },
  {
    manifest: localInferenceManifest,
    category: 'ai',
    tagline: 'A model on your own machine, or any OpenAI-compatible server',
    longDescription:
      'Point the assistant at Ollama, LM Studio, llama.cpp, vLLM or any server that speaks the OpenAI chat completions API. No key needed for a local server, and nothing leaves your device unless the address you set points elsewhere. Works out of the box in the desktop app; in a browser the server has to allow the site origin.',
    bundled: true,
  },
  // --- Exchange connectors ---
  {
    manifest: okxMarketConnectorManifest,
    category: 'exchange',
    tagline: 'Direct market data and spot trading via OKX exchange APIs',
    longDescription:
      'Connect directly to OKX for real-time candle streaming, order book depth, ticker prices, and spot trading. Supports global, US, and EU regional endpoints with automatic routing based on your country setting. Paper trading supported.',
    bundled: true,
  },
  {
    manifest: binanceMarketConnectorManifest,
    category: 'exchange',
    tagline:
      "Market data and spot trading via Binance, the world's largest exchange",
    longDescription:
      'Stream live candles, order books, and ticker data directly from Binance. Place and manage spot orders with full trading support. Automatically routes to Binance US for US-based users. Paper trading supported with a key from its demo trading.',
    bundled: true,
  },
  {
    manifest: bybitMarketConnectorManifest,
    category: 'exchange',
    tagline: 'Market data and spot trading via ByBit exchange',
    longDescription:
      'Stream live candles, order books, and ticker data directly from ByBit. Place and manage spot orders with full trading support. Accounts in Europe are with ByBit EU. Paper trading supported via ByBit testnet. Not available in the US.',
    bundled: true,
  },
  {
    manifest: bitvavoMarketConnectorManifest,
    category: 'exchange',
    tagline:
      'Market data and spot trading via Bitvavo, the EU exchange built around the euro',
    longDescription:
      'Stream live candles, order books, and ticker data directly from Bitvavo, the Amsterdam-based, DNB-registered exchange with deep EUR liquidity. Place and manage spot orders with full trading support, in a browser too. Accounts are for people in the European Economic Area.',
    bundled: true,
  },
  {
    manifest: mexcMarketConnectorManifest,
    category: 'exchange',
    tagline: 'Market data and spot trading via MEXC exchange',
    longDescription:
      'Stream live candles, order books, and ticker data from MEXC. Place and manage spot orders with full trading support. On paper MEXC checks an order and does not carry it out. Desktop app only. No new business in the US, the UK, Canada or the European Economic Area.',
    bundled: true,
  },
  {
    manifest: kucoinMarketConnectorManifest,
    category: 'exchange',
    tagline: 'Market data and spot trading via KuCoin exchange',
    longDescription:
      'Stream live candles, order books, and ticker data from KuCoin. Place and manage spot orders with full trading support. One key is for coins and futures. Closed in the European Economic Area, where the EU has sanctioned it. On paper KuCoin checks an order and does not carry it out. Not available in the US.',
    bundled: true,
  },
  {
    manifest: gateMarketConnectorManifest,
    category: 'exchange',
    tagline: 'Market data and spot trading via Gate.io exchange',
    longDescription:
      'Stream live candles, order books, and ticker data from Gate.io. Place and manage spot orders with full trading support. Paper orders go to the test network of Gate.io, with a key made for it.',
    bundled: true,
  },
  {
    manifest: bitgetMarketConnectorManifest,
    category: 'exchange',
    tagline: 'Market data and spot trading via Bitget exchange',
    longDescription:
      'Stream live candles, order books, and ticker data from Bitget. Place and manage spot orders with full trading support. Paper orders go to the demo mode of Bitget, with a Demo API key.',
    bundled: true,
  },
  {
    manifest: coinbaseMarketConnectorManifest,
    category: 'exchange',
    tagline: 'Market data and spot trading via Coinbase Advanced Trade',
    longDescription:
      'Stream live candles, order books, and ticker data from Coinbase. Place and manage spot orders with full trading support via the Advanced Trade API, with either kind of key Coinbase hands out (Ed25519 or ECDSA). On paper Coinbase checks an order and does not carry it out.',
    bundled: true,
  },
  {
    manifest: krakenMarketConnectorManifest,
    category: 'exchange',
    tagline: 'Market data and spot trading via Kraken exchange',
    longDescription:
      'Stream live candles, order books, and ticker data from Kraken via WebSocket v2. Place and manage spot orders with full trading support. One key is for coins and futures. On paper Kraken checks an order and does not carry it out.',
    bundled: true,
  },
  {
    manifest: htxMarketConnectorManifest,
    category: 'exchange',
    tagline: 'Market data and spot trading via HTX (formerly Huobi)',
    longDescription:
      'Stream live candles, order books, and ticker data from HTX. Place and manage spot orders with full trading support. Practise with a key from its Demo Trading. A stop loss and paper accounts need the desktop app.',
    bundled: true,
  },
  {
    manifest: cryptocomMarketConnectorManifest,
    category: 'exchange',
    tagline: 'Market data and spot trading via Crypto.com exchange',
    longDescription:
      'Stream live candles, order books, and ticker data from Crypto.com. Place and manage spot orders with full trading support, with a key from the Crypto.com Exchange. Its sandbox for paper trading is for companies that Crypto.com invites.',
    bundled: true,
  },
  {
    manifest: bitfinexMarketConnectorManifest,
    category: 'exchange',
    tagline: 'Market data and spot trading via Bitfinex exchange',
    longDescription:
      'Stream live candles, order books, and ticker data from Bitfinex. Place and manage spot orders with full trading support. Paper trading supported with a key from a Bitfinex paper trading sub-account.',
    bundled: true,
  },
  {
    manifest: upbitMarketConnectorManifest,
    category: 'exchange',
    tagline: 'Market data and spot trading via Upbit Global exchange',
    longDescription:
      'Stream live candles, order books, and ticker data from Upbit Global. Place and manage spot orders with full trading support. On paper, Upbit looks an order over and places nothing. Connects to its exchanges in Singapore, Indonesia, and Thailand.',
    bundled: true,
  },
  {
    manifest: alpacaMarketConnectorManifest,
    category: 'broker',
    tagline: 'US stocks and ETFs via the Alpaca broker API',
    longDescription:
      'Trade US equities and ETFs through Alpaca with first-class paper trading. Streams real-time IEX market data over WebSocket and places market and limit orders via the commission-free Trading API. Requires a free Alpaca account. API keys stay on your device.',
    featured: true,
    featuredTitle: 'Trade US equities, commission-free',
    featuredText:
      'US stocks and ETFs through Alpaca with first-class paper trading and real-time IEX market data. Requires a free Alpaca account. API keys stay on your device.',
    bundled: true,
  },
  // --- Prediction markets ---
  {
    manifest: pairlensPredictionsManifest,
    category: 'predictions',
    tagline: 'Event browser and contract positions for prediction markets',
    longDescription:
      "The surfaces that make an event contract findable and holdable: an Events panel that browses every connected prediction venue's board by category and question, and a Positions panel that shows the contracts you hold, what they cost, when they resolve and what they paid. It brings panels only: the prices and the trading come from whichever prediction connector you have installed.",
    bundled: true,
  },
  {
    manifest: kalshiMarketConnectorManifest,
    category: 'predictions',
    tagline:
      'Event contracts on Kalshi, the CFTC-regulated prediction exchange',
    longDescription:
      "Trade the outcome instead of the asset. Kalshi lists regulated event contracts on rates, inflation, elections, weather and more, each settling at $1 or $0. Streams prices, books and the tape, places limit orders on either side of a market, and reports open positions with their resolution dates. A key from Kalshi's practice site lets you try all of it with pretend money. Needs the desktop app: Kalshi turns web pages away. API keys stay on your device.",
    featured: true,
    featuredTitle: 'Trade what happens next',
    featuredText:
      'Regulated event contracts on rates, inflation, elections and weather, charted, booked and traded in the same terminal as your spot pairs.',
    bundled: true,
  },
  {
    manifest: polymarketMarketConnectorManifest,
    category: 'predictions',
    tagline: 'Event contracts on the Polymarket CLOB, settled in USDC',
    longDescription:
      'The largest prediction market, wired straight into the terminal. Streams live outcome prices, order books and trades over WebSocket, and signs orders on your device with the wallet you use at Polymarket. No API keys. Your positions and the dollars you deposited there report alongside the rest of your portfolio. Not available for US persons to trade.',
    bundled: true,
  },
  // --- Themes ---
  {
    manifest: cyberpunkNeonManifest,
    category: 'themes',
    tagline: 'Vibrant cyans, magentas, and electric purples',
    longDescription:
      'A dark-forward theme inspired by neon-lit cityscapes. Electric cyan candles stand out against deep purple backgrounds, with magenta accents and high-contrast UI elements. Perfect for late-night trading sessions.',
    bundled: true,
  },
  {
    manifest: earthTonesManifest,
    category: 'themes',
    tagline: 'Warm greens, sage accents, and terracotta touches',
    longDescription:
      'A nature-inspired palette with warm greens, earthy browns, and soft sage tones. Generous rounded corners give a calm, organic feel. Ideal for traders who prefer a softer, less aggressive aesthetic.',
    bundled: true,
  },
  {
    manifest: terminalClassicManifest,
    category: 'themes',
    tagline: 'Navy and charcoal inspired by professional trading platforms',
    longDescription:
      'A clean, professional theme with navy blue undertones and charcoal backgrounds. Tight corner radii and subtle borders channel the look of institutional trading terminals. Classic green/red candle colors.',
    bundled: true,
  },
  {
    manifest: cryptoGoldManifest,
    category: 'themes',
    tagline: 'Gold and amber tones with a Bitcoin-inspired palette',
    longDescription:
      'Rich gold accents over deep warm backgrounds evoke the spirit of digital gold. Amber up-candles and steel-blue down-candles create a distinctive, premium trading environment.',
    bundled: true,
  },
  {
    manifest: arcticBlueManifest,
    category: 'themes',
    tagline: 'Cool blue monochrome with icy undertones',
    longDescription:
      'A serene, ice-inspired palette with cool blues ranging from deep navy to pale frost. Rounded corners and flat surfaces keep it clean and focused. Cyan-tinted candles against arctic backgrounds.',
    bundled: true,
  },
  {
    manifest: infraredManifest,
    category: 'themes',
    tagline: 'Ultra-modern crimson with bold red accents',
    longDescription:
      'A high-energy theme built around deep reds and crimson highlights. Bright red up-candles and steel down-candles create a striking, aggressive look suited for active traders who want their UI to match their intensity.',
    bundled: true,
  },
  {
    manifest: emeraldMatrixManifest,
    category: 'themes',
    tagline: 'Deep green with vivid emerald tones and terminal-hacker energy',
    longDescription:
      'Inspired by the digital rain of cyberpunk terminals. Vivid green candles stand out against deep forest backgrounds with emerald accents throughout. For traders who want their charts to feel like a command center.',
    bundled: true,
  },
  {
    manifest: royalVioletManifest,
    category: 'themes',
    tagline: 'Rich purple with violet accents and lavender highlights',
    longDescription:
      'A regal palette of deep plums and bright violets. Lavender up-candles and soft pink down-candles create an elegant, distinctive look. Deep purple panels carry it across the whole terminal.',
    bundled: true,
  },
  {
    manifest: midnightEmberManifest,
    category: 'themes',
    tagline: 'Warm dark charcoal with glowing orange-amber accents',
    longDescription:
      'Like a fireplace in a dark room: deep charcoal backgrounds with warm orange ember accents that glow without overwhelming. Amber up-candles and muted steel down-candles create a cozy, focused trading atmosphere.',
    bundled: true,
  },
  {
    manifest: sakuraBloomManifest,
    category: 'themes',
    tagline: 'Delicate cherry blossom pinks with soft rose accents',
    longDescription:
      'A gentle, airy theme inspired by Japanese cherry blossoms. Soft pinks and rose tones with generous corner radii create a light, delicate aesthetic. Flat, quiet surfaces keep it clean and inviting.',
    bundled: true,
  },
  {
    manifest: boomergManifest,
    category: 'themes',
    tagline: 'Amber on black in the spirit of a classic Bloomberg terminal',
    longDescription:
      'The institutional terminal look, rebuilt in CSS variables: pure black canvas, amber text, blue selection bars, and square corners on everything. The whole shell switches to a monospace face, so labels and numbers sit on the same grid. Green/red candles and tape stay conventional.',
    bundled: true,
  },

  // --- Remote plugins (not bundled, downloaded from Registry) ---
  // Served from static/modules/ and signed by the "Sign official plugins"
  // workflow; listed in official-modules.ts so that job needs no install.
  ...OFFICIAL_LOCAL_ENTRIES,
]
