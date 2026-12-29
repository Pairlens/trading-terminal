// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ALERTS, FREE, KEYS, PHONE, PLUGINS, PYTHON } from './answers'
import type { Comparison } from './page'

export const TRADINGVIEW: Comparison = {
  slug: 'tradingview',
  name: 'TradingView',
  on: 'gold',
  hues: { cost: 'cyan', ours: 'magenta', both: 'orange' },
  title: 'Pairlens vs TradingView: prices, limits and markets',
  description:
    'TradingView charts almost every market, with plans up to $239.95 a month. Pairlens is free, for crypto, US stocks and predictions. Compared line by line.',
  ask: 'Pairlens vs TradingView: which one?',
  answer: 'Pairlens for crypto. TradingView for forex.',
  lead: 'Pairlens is a free trading terminal for crypto, US stocks, prediction markets and NFTs. TradingView is a charting platform for almost every market in the world, with a free plan and four paid ones from $14.95 to $239.95 a month.',
  short: 'Charts for every market. Free with limits, or up to $239.95 a month.',
  pick: {
    us: [
      'You trade crypto, on exchanges or on-chain',
      'You want many charts, indicators and alerts without a plan',
      'You want your own AI at the chart, or a bot that trades your script',
      'You write Python, or want your AI to write it',
    ],
    them: [
      'You trade forex, futures or stocks outside the US',
      'Your alerts have to work while your computer is off',
      'You live in Pine Script, or in the scripts other people share',
      'You want an app from the App Store or Google Play',
    ],
  },
  cost: {
    kind: 'plans',
    currency: '$',
    // https://www.tradingview.com/pricing/, "Monthly" and "Annually".
    plans: [
      { name: 'Basic', month: 0, yearly: 0 },
      { name: 'Essential', month: 14.95, yearly: 12.95 },
      { name: 'Plus', month: 34.95, yearly: 29.95 },
      { name: 'Premium', month: 69.95, yearly: 59.95 },
      { name: 'Ultimate', month: 239.95, yearly: 199.95 },
    ],
    needs: [
      {
        id: 'charts',
        name: 'Charts on one screen',
        picks: [
          { label: '1', plan: 0 },
          { label: '2', plan: 1 },
          { label: '4', plan: 2 },
          { label: '8', plan: 3 },
          { label: '16', plan: 4 },
        ],
        first: 2,
      },
      {
        id: 'indicators',
        name: 'Indicators on a chart',
        picks: [
          { label: '2', plan: 0 },
          { label: '5', plan: 1 },
          { label: '10', plan: 2 },
          { label: '25', plan: 3 },
          { label: '50', plan: 4 },
        ],
        first: 1,
      },
      {
        id: 'alerts',
        name: 'Price alerts',
        picks: [
          { label: '3', plan: 0 },
          { label: '20', plan: 1 },
          { label: '100', plan: 2 },
          { label: '400', plan: 3 },
          { label: '1,000', plan: 4 },
        ],
        first: 1,
      },
      {
        id: 'desktop',
        name: 'Desktop app, no ads',
        picks: [
          { label: 'No need', plan: 0 },
          { label: 'Yes', plan: 1 },
        ],
        first: 1,
      },
    ],
    free: 'With ads.',
    ours: 'All of it, with no plan. Alerts ring while Pairlens is open.',
  },
  lines: {
    groups: [
      {
        name: 'Price',
        lines: [
          {
            about: 'What it costs',
            us: 'Nothing. There are no plans',
            them: 'Free with limits, or $14.95 to $239.95 a month',
            better: 'us',
          },
          {
            about: 'Ads',
            us: 'None',
            them: 'On the free plan',
            better: 'us',
          },
        ],
      },
      {
        name: 'Markets',
        lines: [
          {
            about: 'Crypto exchanges',
            us: 'Trade on 14 for spot and 5 for futures',
            them: 'Trade on OKX, Binance, Bybit, Kraken and others',
            better: 'even',
          },
          {
            about: 'Stocks',
            us: 'US stocks and ETFs, with an Alpaca account',
            them: 'More than 100 stock and futures exchanges worldwide',
            better: 'them',
          },
          {
            about: 'Forex, commodities, bonds',
            us: 'No',
            them: 'Yes',
            better: 'them',
          },
          {
            about: 'On-chain tokens',
            us: 'Charts, and swaps from your own wallet',
            them: 'Charts',
            better: 'us',
          },
          {
            about: 'Prediction markets',
            us: 'Kalshi and Polymarket, charts and orders',
            them: 'No',
            better: 'us',
          },
        ],
      },
      {
        name: 'Charts',
        lines: [
          {
            about: 'Charts on one screen',
            us: 'As many as fit',
            them: '1, 2, 4, 8 or 16, by plan',
            better: 'us',
          },
          {
            about: 'Indicators',
            us: '91 built in, any number on a chart',
            them: '400+ built in and 150,000 from other traders, 2 to 50 on a chart by plan',
            better: 'them',
          },
          {
            about: 'Drawing tools',
            us: '45',
            them: '90+',
            better: 'them',
          },
          {
            about: 'Shortest candle',
            us: '1 minute',
            them: 'Seconds from Plus up, single trades on Ultimate',
            better: 'them',
          },
          {
            about: 'Your own indicators and backtests',
            us: PYTHON,
            them: 'In Pine Script, a language made for TradingView',
            better: 'us',
          },
        ],
      },
      {
        name: 'While you are away',
        lines: [
          {
            about: 'Bots',
            us: 'The strategy you tested can trade, on paper or live',
            them: 'Strategies run as backtests only',
            better: 'us',
          },
          {
            about: 'Alerts',
            us: ALERTS,
            them: '3 to 1,000 by plan, from their servers, day and night',
            better: 'them',
          },
        ],
      },
      {
        name: 'AI',
        lines: [
          {
            about: 'Which AI',
            us: 'Yours: ChatGPT, Claude, Gemini or a model on your computer',
            them: 'AI Copilot as a paid add-on, or ChatGPT and Claude through MCP on a paid plan',
            better: 'us',
          },
          {
            about: 'Orders by an AI',
            us: 'Yes, once you approve them',
            them: 'Not with a broker account',
            better: 'us',
          },
        ],
      },
      {
        name: 'Everything else',
        lines: [
          {
            about: 'On a computer',
            us: 'Browser, Mac, Windows and Linux',
            them: 'Browser. The desktop app needs a paid plan',
            better: 'us',
          },
          {
            about: 'On a phone',
            us: PHONE,
            them: 'Apps for iPhone and Android, with push alerts',
            better: 'them',
          },
          {
            about: 'What you can add',
            us: PLUGINS,
            them: 'Indicators and strategies, in Pine Script',
            better: 'us',
          },
          {
            about: 'Other traders',
            us: 'Shared boards and plugins',
            them: '100 million people, with their ideas and scripts',
            better: 'them',
          },
          {
            about: 'Source code',
            us: 'Public on GitHub',
            them: 'Not public',
            better: 'us',
          },
        ],
      },
    ],
  },
  theirs: {
    answer: 'TradingView has more markets and phone alerts.',
    facts: [
      {
        name: 'Every market',
        text: 'Currencies, commodities, bonds, options, and stocks from Tokyo to São Paulo. Pairlens has crypto, US stocks and ETFs, predictions and NFTs.',
      },
      {
        name: 'Alerts that never sleep',
        text: "They run on TradingView's servers and reach your phone while your computer is off. Pairlens has to be open.",
      },
      {
        name: 'Ready-made scripts',
        text: 'More than 150,000 indicators and strategies from other traders, and Pine Script to write your own.',
      },
      {
        name: 'Phone apps',
        text: 'Apps for iPhone and Android, with widgets. On a phone, Pairlens is a web app.',
      },
    ],
  },
  ours: {
    answer: 'Pairlens has memecoins, predictions and bots.',
    facts: [
      {
        name: 'Swaps on-chain',
        text: 'Buy a memecoin on Solana, Ethereum, Base, Arbitrum, BNB Chain or Polygon, from its chart and from your own wallet.',
      },
      {
        name: 'Prediction markets',
        text: 'Kalshi and Polymarket with a chart, an order ticket and your positions. Kalshi needs the desktop app.',
      },
      {
        name: 'Bots from your script',
        text: 'Write it in Python with any of hundreds of packages, or let your AI write it. Test it on past candles, then the same script trades on paper. Going live is a switch only you can press.',
      },
      {
        name: 'The AI you already pay for',
        text: 'It reads your charts, draws on them, writes indicators and prepares orders for you to approve.',
      },
    ],
    film: {
      name: 'indicators-wide',
      label:
        'A clip: one number in a Python script is dragged, and a rainbow of averages opens and closes on a live Bitcoin chart',
    },
  },
  both: {
    answer: 'Open TradingView inside Pairlens.',
    text: 'The desktop app of Pairlens has a web browser in it. Open TradingView, StockTwits or X next to your chart. Pick another coin, and the page goes there too.',
    film: {
      name: 'browser-wide',
      label:
        'A clip of the built-in browser: another coin is picked, and the page beside the chart changes to that coin',
    },
  },
  faq: [
    {
      question: 'Is Pairlens a free alternative to TradingView?',
      answer:
        'Yes, for crypto, US stocks and ETFs, prediction markets and NFTs. It has no plans, no ads, and no limit on charts, indicators or alerts. For forex, commodities, bonds or stocks outside the US, TradingView is the one to use.',
    },
    {
      question: 'Can I use my Pine Script indicators in Pairlens?',
      answer:
        'Not directly: Pairlens runs Python. Paste your script into the assistant and ask for a Python version, then compare the two on the same chart before you trust it. RSI, MACD, Bollinger Bands and 88 more are built in.',
    },
    {
      question: 'Do my TradingView shortcuts work in Pairlens?',
      answer:
        'The ones for drawing do. Pick the TradingView set in the settings, under Keyboard. There are 55 actions you can put on a key, and one search, ⌘K, for coins, exchanges, pages, panels and indicators.',
    },
    {
      question: 'Can I trade from TradingView?',
      answer:
        'Yes. TradingView connects to more than 100 brokers and exchanges, OKX, Binance, Bybit and Kraken among them, on every plan. Pairlens connects to 14 spot and 5 futures exchanges, Alpaca for US stocks, Kalshi, Polymarket and your own wallet.',
    },
    {
      question: 'Can TradingView trade automatically?',
      answer:
        'Not by itself. Its help center says that strategies run in backtesting only and that automated trading with a broker account is not available. Paid plans can send an alert to another service through a webhook. In Pairlens, a bot runs your strategy on your own computer, as long as Pairlens is open.',
    },
    {
      question: 'What does the AI of TradingView cost?',
      answer:
        'AI Copilot is included in Ultimate and a paid add-on on the other plans, with a monthly limit. ChatGPT or Claude can also connect to TradingView, on a paid plan and with 10 to 500 requests a day. In Pairlens you connect the AI you have, such as your ChatGPT plan, an API key or a model on your computer, and Pairlens adds nothing to what it costs you.',
    },
    {
      question: 'Does Pairlens use the charts of TradingView?',
      answer:
        'No. Pairlens draws with Fast Financial Charts, a library of our own that is open source under the MIT license. Your saved TradingView layouts do not carry over.',
    },
    KEYS,
    FREE,
    {
      question: 'Who wrote this comparison?',
      answer:
        'We did, and we make Pairlens. So everything about TradingView comes from its own pages, which are linked here, read on 29 December 2026. If something has changed, write to hello@pairlens.finance and we will correct it.',
    },
  ],
  sources: [
    { label: 'Plans and limits', href: 'https://www.tradingview.com/pricing/' },
    { label: 'Brokers', href: 'https://www.tradingview.com/trading/' },
    {
      label: 'Markets',
      href: 'https://www.tradingview.com/data-coverage/',
    },
    {
      label: 'Automated trading',
      href: 'https://www.tradingview.com/support/solutions/43000481026/',
    },
    {
      label: 'Alerts',
      href: 'https://www.tradingview.com/support/solutions/43000548327-will-alerts-work-if-tradingview-is-not-open-on-the-computer/',
    },
    {
      label: 'AI Copilot',
      href: 'https://www.tradingview.com/support/solutions/43000795131/',
    },
    { label: 'AI and orders', href: 'https://www.tradingview.com/mcp/docs/' },
  ],
  checked: '2026-12-29',
}
