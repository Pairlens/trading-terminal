// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Tradoor Terminal, tradoorterminal.com. The exchange at tradoor.io, the one with
// the TRADOOR token, is another product.
import { ALERTS, HOTKEYS, KEYBOARD, KEYS, PLUGINS, PYTHON } from './answers'
import type { Comparison } from './page'

export const TRADOOR: Comparison = {
  slug: 'tradoor',
  name: 'Tradoor',
  on: 'iris',
  // Both are free, so there is no price to work out.
  hues: { ours: 'gold' },
  title: 'Pairlens vs Tradoor: markets, order flow, AI and bots',
  description:
    'Two free terminals with public code. Tradoor is made for crypto order flow. Pairlens has more exchanges, stocks, memecoins, Python bots and your own AI.',
  ask: 'Pairlens vs Tradoor: which one?',
  answer: 'Pairlens for more markets. Tradoor for order flow.',
  lead: 'Pairlens is a free, source-available trading terminal for crypto, US stocks, prediction markets and NFTs, with your own AI in it. Tradoor Terminal is a free, open source trading terminal for crypto that runs in the browser, with footprint charts, market profile and an order book heatmap.',
  short: 'An open source terminal for crypto order flow, in the browser. Free.',
  pick: {
    us: [
      'You trade on Binance, OKX, Coinbase or Kraken',
      'You also trade US stocks, memecoins, predictions or NFTs',
      'You want an AI that sees your chart and writes your Python',
      'You want a bot that trades the strategy you tested',
    ],
    them: [
      'You read footprint charts, volume delta or market profile',
      'You trade on candles of a few seconds',
      'You place orders with hotkeys, chasers and TWAPs',
      'You want charts of Hyperliquid',
    ],
  },
  lines: {
    groups: [
      {
        name: 'Price',
        lines: [
          {
            about: 'What it costs',
            us: 'Nothing',
            them: 'Nothing',
            better: 'even',
          },
          {
            about: 'An account with the maker',
            us: 'Not needed',
            them: 'Not for charts. To trade you sign in with Telegram or Discord',
            better: 'us',
          },
        ],
      },
      {
        name: 'Markets',
        lines: [
          {
            about: 'Exchanges to trade on',
            us: '14 for spot and 5 for futures',
            them: 'Bybit, Gate and Bitget, spot and perps',
            better: 'us',
          },
          {
            about: 'Exchanges on the charts',
            us: 'The same ones',
            them: '26, Hyperliquid among them',
            better: 'them',
          },
          {
            about: 'Memecoins and other tokens',
            us: 'Swaps from your own wallet, on Solana and five more chains',
            them: 'No swaps in its docs',
            better: 'us',
          },
          {
            about: 'Stocks',
            us: 'US stocks and ETFs, with an Alpaca account',
            them: 'No stock broker',
            better: 'us',
          },
          {
            about: 'Prediction markets',
            us: 'Kalshi and Polymarket',
            them: 'None in its docs',
            better: 'us',
          },
        ],
      },
      {
        name: 'Charts',
        lines: [
          {
            about: 'Order flow',
            us: 'Order book, heatmap, tape, big trades and liquidations',
            them: 'All of that, and footprints, volume delta and market profile',
            better: 'them',
          },
          {
            about: 'Shortest candle',
            us: '1 minute',
            them: '1 second, and tick and range bars',
            better: 'them',
          },
          {
            about: 'Drawing tools',
            us: '45',
            them: '62',
            better: 'them',
          },
          {
            about: 'Your own indicators',
            us: PYTHON,
            them: 'In Frost Script, a language made for Tradoor',
            better: 'us',
          },
          {
            about: 'Who writes the code',
            us: 'You, or your AI: it writes the script, runs it and fixes its own mistakes',
            them: 'You, or an AI chat elsewhere, once you give it the rules of the language',
            better: 'us',
          },
          {
            about: 'What you can add',
            us: PLUGINS,
            them: 'Indicators, your own or the ones other users share',
            better: 'us',
          },
        ],
      },
      {
        name: 'Orders',
        lines: [
          {
            about: 'Ready-made orders',
            us: 'Market, limit, stop loss and take profit',
            them: 'The same, and chasers, TWAPs, ladders and baskets',
            better: 'them',
          },
          {
            about: 'Orders you design',
            us: 'Plans on a canvas, with ladders, splits, waits and conditions, run with one press',
            them: 'None in its docs',
            better: 'us',
          },
          {
            about: 'The keyboard',
            us: KEYBOARD,
            them: 'Commands, keys you choose, and keys that send an order',
            better: 'even',
          },
          {
            about: 'Orders in writing',
            us: 'In your own words, to the assistant. You approve them on a card',
            them: 'As a command, such as “buy $500 btc”. Enter sends it',
            better: 'even',
          },
          {
            about: 'Limits on your losses',
            us: 'A daily loss, a position size and a number of trades. Each can block orders',
            them: 'Guards against typing mistakes and liquidation, and none on what you lose',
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
            them: 'Backtests, and no bots. Every order starts with you',
            better: 'us',
          },
          {
            about: 'Alerts',
            us: ALERTS,
            them: 'With the tab closed too, on six exchanges and from 15 minutes up',
            better: 'them',
          },
        ],
      },
      {
        name: 'AI',
        lines: [
          {
            about: 'An assistant in the terminal',
            us: 'Yes, on your ChatGPT plan, an API key or a model on your computer',
            them: 'None in its docs',
            better: 'us',
          },
          {
            about: 'Claude and other agents',
            us: 'Through MCP: read, draw, build, and place orders you approve',
            them: 'No MCP server in its docs, but instructions for an AI to write its scripts',
            better: 'us',
          },
          {
            about: 'Research',
            us: 'Reports with sources and charts, to keep as PDF, Word or Excel',
            them: 'None in its docs',
            better: 'us',
          },
        ],
      },
      {
        name: 'Everything else',
        lines: [
          {
            about: 'Where it runs',
            us: 'An app for Mac, Windows and Linux, and the browser',
            them: 'The browser',
            better: 'us',
          },
          {
            about: 'Your exchange keys',
            us: 'On your device. Orders go straight to the exchange',
            them: 'In your browser. Orders may pass through its server, never with the secret',
            better: 'us',
          },
          {
            about: 'Source code',
            us: 'Public on GitHub. Each version becomes open source after two years',
            them: 'Public on GitHub. Open source, under the AGPL-3.0',
            better: 'even',
          },
          {
            // Section 13 of the AGPL, and "Allowed" in Tradoor's llms.txt. Ours
            // is "Permitted Purpose" in LICENSE.md.
            about: 'Changing it for your company',
            us: 'Allowed, and your changes stay yours',
            them: 'Allowed. Whoever uses it over a network has to be offered your code',
            better: 'us',
          },
        ],
      },
    ],
  },
  theirs: {
    answer: 'Tradoor shows order flow by the second.',
    facts: [
      {
        name: 'Footprints and market profile',
        text: 'See what was bought and sold at each price inside a candle, the volume delta, and where a day spent its time. Candles start at one second. In Pairlens they start at one minute, and there are no footprints.',
      },
      {
        name: 'Orders from the keyboard',
        text: 'Type “close btc 50%”, or put an order on a key. Chasers, TWAPs, ladders and baskets are ready on its ticket. In Pairlens you write to the assistant, or draw a plan once and run it with one press.',
      },
      {
        name: 'Alerts with the tab closed',
        text: 'Its server watches indicator alerts from 15 minutes up on six exchanges, and writes to you on Telegram or Discord. Pairlens has to be open.',
      },
      {
        name: 'Charts from 26 exchanges',
        text: 'Hyperliquid is one of them. On a server of your own, Tradoor also places orders on Hyperliquid and Lighter. Pairlens has neither of the two.',
      },
    ],
  },
  ours: {
    answer: 'Pairlens has more markets, AI and Python.',
    facts: [
      {
        name: 'Seven kinds of markets',
        text: 'Spot, perps, US stocks, on-chain tokens, memecoins, predictions and NFTs, each with boards made for it. You trade all of them from one place.',
      },
      {
        name: 'An AI that sees the chart',
        text: 'It reads what is on your screen, draws levels, writes indicators and prepares orders for you to approve. You choose the AI.',
      },
      {
        name: 'Real Python, up to a bot',
        text: 'Use pandas, scikit-learn and hundreds of other packages, or let the AI write the code. Test a strategy on past candles, then the same script trades on paper. Going live is a switch only you can press.',
      },
      {
        name: 'One search for everything',
        text: 'Press ⌘K and type: a coin on any exchange, a page, a panel, an indicator, a theme. Another 54 actions can have a key of their own.',
      },
    ],
    film: {
      name: 'omnisearch-wide',
      label:
        'A clip: the search opens, someone types a pair, and the chart switches to Bitcoin',
    },
  },
  faq: [
    {
      question: 'Is Pairlens a free alternative to Tradoor?',
      answer:
        'Yes, and Tradoor is free too. Pairlens has more kinds of markets and more exchanges to trade on, an AI and bots. Tradoor goes deeper into order flow, with footprint charts, market profile and candles of one second.',
    },
    {
      question: 'Is this the Tradoor with the token?',
      answer:
        'No. This page is about Tradoor Terminal, at tradoorterminal.com, which says it is not an exchange. The TRADOOR token goes with a trading app at tradoor.io. The two share a name.',
    },
    {
      question: 'Which exchanges can I trade on?',
      answer:
        'With Tradoor, on Bybit, Gate and Bitget. With Pairlens, on 14 spot and 5 futures exchanges, Binance, Bybit, OKX, Coinbase and Kraken among them, and on Alpaca, Kalshi, Polymarket and OpenSea.',
    },
    {
      question: 'Is Tradoor open source, and is Pairlens?',
      answer:
        'The code of both is public on GitHub, to read, change and run yourself. Tradoor is open source, under the AGPL-3.0. Pairlens is source-available: you may not make a competing product from it. Two years after it comes out, each version becomes open source, under Apache 2.0.',
    },
    {
      question: 'Can I use them at my company?',
      answer:
        'Yes, both. The license of Pairlens names internal use, and you can change the code and keep your changes to yourself. Tradoor can be used as it is, too. If you change it and people use it over a network, the AGPL-3.0 has you offer them your code. For closed commercial use, Tradoor has a Business License.',
    },
    {
      question: 'What is the difference between Python and Frost Script?',
      answer:
        'Python is a complete language that millions of people use, with packages for almost everything, and AI models write it well. What you learn is yours to use anywhere. Frost Script works in Tradoor only. It is small and made for charts, and a script somebody shares cannot reach your account.',
    },
    HOTKEYS,
    {
      question: 'Does Pairlens have footprint charts?',
      answer:
        'No. For order flow it has the order book, a heatmap of resting orders, the tape, a panel for big trades and a map of liquidations. For footprints, volume delta or market profile, Tradoor is the one of the two to use.',
    },
    KEYS,
    {
      question: 'How do the two earn money?',
      answer:
        'Exchanges pay both. Tradoor writes that its referral links, and orders sent through it on some exchanges, may earn it a share of the fees. Pairlens gets a fee from the exchange when somebody opens a new account through us.',
    },
    {
      question: 'Can I use both?',
      answer:
        'Yes. An exchange lets you create more than one API key, so give each terminal its own. Your orders and positions are at the exchange, and both show them.',
    },
    {
      question: 'Who wrote this comparison?',
      answer:
        'We did, and we make Pairlens. So everything about Tradoor comes from its own pages, which are linked here, read on 29 December 2026. If something has changed, write to hello@pairlens.finance and we will correct it.',
    },
  ],
  sources: [
    { label: 'Home', href: 'https://tradoorterminal.com/' },
    { label: 'Docs', href: 'https://tradoorterminal.com/doc.html' },
    {
      label: 'Footprint charts',
      href: 'https://tradoorterminal.com/learn/footprint-chart/',
    },
    {
      label: 'Order flow',
      href: 'https://tradoorterminal.com/learn/order-flow/',
    },
    { label: 'Keys', href: 'https://tradoorterminal.com/privacy.html' },
    { label: 'Terms', href: 'https://tradoorterminal.com/terms.html' },
    {
      label: 'How it earns money',
      href: 'https://tradoorterminal.com/disclaimer.html',
    },
    { label: 'License', href: 'https://tradoorterminal.com/llms.txt' },
    {
      label: 'Source code',
      href: 'https://github.com/tradoor-terminal/tradoor',
    },
  ],
  checked: '2026-12-29',
}
