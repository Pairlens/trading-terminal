// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ALERTS, FREE, KEYS, PHONE, PLUGINS, PYTHON } from './answers'
import type { Comparison } from './page'

export const GOCHARTING: Comparison = {
  slug: 'gocharting',
  name: 'GoCharting',
  on: 'green',
  hues: { cost: 'cyan', ours: 'gold' },
  title: 'Pairlens vs GoCharting: prices, order flow and crypto',
  description:
    'GoCharting shows order flow for futures, forex, stocks and crypto, from $20 a month. Pairlens is free and trades on 14 crypto exchanges. Line by line.',
  ask: 'Pairlens vs GoCharting: which one?',
  answer: 'Pairlens for crypto. GoCharting for order flow.',
  lead: 'Pairlens is a free trading terminal for crypto, US stocks, prediction markets and NFTs. GoCharting is a charting platform known for order flow, for futures, forex, stocks and crypto, with a free plan and a Premium one at $20 a month for crypto and forex.',
  short: 'Order flow charts. Free with limits, or from $20 a month.',
  pick: {
    us: [
      'You trade crypto on more than one exchange',
      'You trade memecoins, predictions or NFTs',
      'You want many charts and scripts without a plan',
      'You want your own AI at the chart, or a bot',
    ],
    them: [
      'You read footprint charts and volume delta',
      'You trade CME futures, forex or stocks in India',
      'You trade options',
      'You want an app from the App Store or Google Play',
    ],
  },
  cost: {
    kind: 'plans',
    currency: '$',
    // https://gocharting.com/pricing, "Crypto & Forex", "Monthly" and "Annual".
    plans: [
      { name: 'Free', month: 0, yearly: 0 },
      { name: 'Premium', month: 20, yearly: 16.8 },
    ],
    needs: [
      {
        id: 'charts',
        name: 'Charts in a tab',
        picks: [
          { label: '2', plan: 0 },
          { label: '8', plan: 1 },
        ],
        first: 1,
      },
      {
        id: 'alerts',
        name: 'Price alerts',
        picks: [
          { label: '5', plan: 0 },
          { label: '100', plan: 1 },
        ],
        first: 0,
      },
      {
        id: 'scripts',
        name: 'Scripts of your own',
        picks: [
          { label: '1', plan: 0 },
          { label: 'More', plan: 1 },
        ],
        first: 0,
      },
      {
        id: 'devices',
        name: 'Devices',
        picks: [
          { label: '1', plan: 0 },
          { label: '3', plan: 1 },
        ],
        first: 0,
      },
    ],
    free: 'With those limits.',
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
            them: 'Free with limits, or $20 a month for crypto and forex, $35 with CME futures',
            better: 'us',
          },
        ],
      },
      {
        name: 'Markets',
        lines: [
          {
            about: 'Crypto exchanges to trade on',
            us: '14 for spot and 6 for futures',
            them: 'Bybit, and three forex brokers that have crypto',
            better: 'us',
          },
          {
            about: 'Futures and forex',
            us: 'Crypto futures only',
            them: 'CME futures, currencies and CFDs',
            better: 'them',
          },
          {
            about: 'Stocks',
            us: 'US stocks and ETFs, with an Alpaca account',
            them: 'US and Indian stocks, with nine Indian brokers and TradeStation',
            better: 'them',
          },
          {
            about: 'Options',
            us: 'No',
            them: 'Option chains and a strategy builder',
            better: 'them',
          },
          {
            about: 'On-chain tokens',
            us: 'Charts, and swaps from your own wallet',
            them: 'Not named on its pages',
            better: 'us',
          },
          {
            about: 'Prediction markets',
            us: 'Charts and orders on Kalshi and Polymarket',
            them: 'Charts, a calendar and a heatmap',
            better: 'us',
          },
        ],
      },
      {
        name: 'Charts',
        lines: [
          {
            about: 'Footprint charts and delta',
            us: 'No',
            them: 'On Premium',
            better: 'them',
          },
          {
            about: 'Charts on one screen',
            us: 'As many as fit',
            them: '2 or 8 in a tab, by plan',
            better: 'us',
          },
          {
            about: 'Built-in indicators',
            us: '91',
            them: '200+',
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
            them: 'Seconds, on Premium',
            better: 'them',
          },
          {
            about: 'Your own indicators and backtests',
            us: PYTHON,
            them: 'In Lipi, a language of its own. One script on the free plan',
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
            them: 'Strategies trade in a simulation only',
            better: 'us',
          },
          {
            about: 'Alerts',
            us: ALERTS,
            them: '5 or 100 by plan, with a push to your phone',
            better: 'them',
          },
        ],
      },
      {
        name: 'AI',
        lines: [
          {
            about: 'What the assistant does',
            us: 'Reads your chart, draws on it, writes scripts and prepares orders',
            them: 'Answers questions about charting and the platform',
            better: 'us',
          },
          {
            about: 'Which AI',
            us: 'Yours: ChatGPT, Claude, Gemini or a model on your computer',
            them: 'A ChatGPT assistant in the help menu',
            better: 'us',
          },
          {
            about: 'Research',
            us: 'Reports with sources and charts, to keep as PDF, Word or Excel',
            them: 'Not named on its pages',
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
            them: 'Browser',
            better: 'us',
          },
          {
            about: 'What you can add',
            us: PLUGINS,
            them: 'Indicators and strategies, in Lipi',
            better: 'us',
          },
          {
            about: 'On a phone',
            us: PHONE,
            them: 'Apps for iPhone and Android',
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
    answer: 'GoCharting looks inside the candle.',
    facts: [
      {
        name: 'Order flow',
        text: 'Footprint charts show what was bought and sold at each price of a candle, with delta and volume profiles. Pairlens has an order book, the trades and a panel for big ones, and no footprint.',
      },
      {
        name: 'Futures, forex and options',
        text: 'CME futures, currencies, and an options desk with chains and Greeks. Pairlens has none of the three.',
      },
      {
        name: 'Brokers in India',
        text: 'Nine of them, from Zerodha to Groww, with live data of NSE and MCX.',
      },
      {
        name: 'Phone apps',
        text: 'Apps for iPhone and Android, with widgets and push alerts. On a phone, Pairlens is a web app.',
      },
    ],
  },
  ours: {
    answer: 'Pairlens trades on more crypto exchanges.',
    facts: [
      {
        name: 'All your exchanges',
        text: 'Binance, OKX, Bybit, Coinbase, Kraken and nine more, with one order ticket for all. A panel shows which of them is cheapest right now.',
      },
      {
        name: 'Swaps on-chain',
        text: 'Memecoins and other tokens on Solana, Ethereum, Base, Arbitrum, BNB Chain and Polygon, from your own wallet.',
      },
      {
        name: 'From test to trade',
        text: 'Write a strategy in Python with any of hundreds of packages, or let your AI write it. Test it on past candles, then the same script trades on paper. Going live is a switch only you can press.',
      },
      {
        name: 'An AI with hands',
        text: 'Ask it to mark support, write an indicator or prepare an order. It works on the chart in front of you, and you approve what costs money.',
      },
    ],
    film: {
      name: 'workflows-wide',
      label:
        'A clip: a stop loss joins two take profits on a canvas, and its level is dragged on the chart',
    },
  },
  faq: [
    {
      question: 'Is Pairlens a free alternative to GoCharting?',
      answer:
        'Yes, for crypto, US stocks and ETFs, prediction markets and NFTs. It has no plans, and no limit on charts, alerts or scripts. For footprint charts, CME futures, forex, options or Indian stocks, GoCharting is the one to use.',
    },
    {
      question: 'Does Pairlens have footprint charts?',
      answer:
        'No. It has a live order book, a chart of market depth, a list of every trade and a panel that picks out the big ones. It does not split a candle into what was bought and sold at each price.',
    },
    {
      question: 'Can I trade crypto from GoCharting?',
      answer:
        'Yes, on Bybit. The brokers Exness, Pepperstone and XChief offer some crypto too. GoCharting also shows data from Binance and Coinbase. In Pairlens you trade on 14 spot and 6 futures exchanges, and on-chain from your own wallet.',
    },
    {
      question: 'What does GoCharting cost?',
      answer:
        'There is a free plan. For crypto and forex, Premium is $20 a month, or $16.80 a month paid by the year. With real-time CME futures it is $35, or $29.40 paid by the year. India has its own prices.',
    },
    {
      question: 'Can I use my Lipi scripts in Pairlens?',
      answer:
        'Not directly: Pairlens runs Python. Paste your script into the assistant and ask for a Python version, then compare the two on the same chart before you trust it.',
    },
    KEYS,
    FREE,
    {
      question: 'Who wrote this comparison?',
      answer:
        'We did, and we make Pairlens. So everything about GoCharting comes from its own pages, which are linked here, read on 29 December 2026. If something has changed, write to hello@pairlens.finance and we will correct it.',
    },
  ],
  sources: [
    { label: 'Plans and limits', href: 'https://gocharting.com/pricing' },
    { label: 'Brokers', href: 'https://gocharting.com/trading/brokers' },
    { label: 'Order flow', href: 'https://gocharting.com/features/orderflow' },
    { label: 'Charting', href: 'https://gocharting.com/features/charting' },
    { label: 'Options', href: 'https://gocharting.com/features/options' },
    {
      label: 'Predictions',
      href: 'https://gocharting.com/features/prediction-market',
    },
    {
      label: 'Strategies',
      href: 'https://gocharting.com/docs/scripting/strategies/overview',
    },
    {
      label: 'AI',
      href: 'https://gocharting.com/docs/chatgptassistant',
    },
    { label: 'Apps', href: 'https://gocharting.com/download' },
  ],
  checked: '2026-12-29',
}
