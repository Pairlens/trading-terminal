// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { HOTKEYS, KEYBOARD, KEYS, PHONE } from './answers'
import type { Comparison } from './page'

export const TEALSTREET: Comparison = {
  slug: 'tealstreet',
  name: 'Tealstreet',
  on: 'cyan',
  // Both are free, so there is no price to work out.
  hues: { ours: 'orange' },
  title: 'Pairlens vs Tealstreet: perps, stocks, AI and orders',
  description:
    'Two free terminals. Tealstreet is for perps on 25+ exchanges. Pairlens adds US stocks, memecoins, predictions, Python bots and your own AI. Line by line.',
  ask: 'Pairlens vs Tealstreet: which one?',
  answer: 'Pairlens for more markets. Tealstreet for perps.',
  lead: 'Pairlens is a free trading terminal for crypto, US stocks, prediction markets and NFTs, with your own AI in it. Tealstreet is a free trading terminal for crypto derivatives, with fast order tools for more than 25 exchanges.',
  short: 'A free terminal for crypto perps, with fast orders on 25+ exchanges.',
  pick: {
    us: [
      'You also trade US stocks, memecoins, predictions or NFTs',
      'You want an AI in the terminal, not next to it',
      'You test strategies in Python and let them trade',
      'You want code that anybody can read',
    ],
    them: [
      'You trade perps on Lighter, Paradex or AsterDex',
      'You place orders with chasers, TWAPs and clicks on the chart',
      'You send one trade to several accounts at once',
      'You like the charts of TradingView',
    ],
  },
  lines: {
    groups: [
      {
        name: 'Price',
        lines: [
          {
            about: 'What it costs',
            us: 'Nothing, on Hyperliquid too',
            them: 'Nothing, but orders on Hyperliquid carry a fee of usually 0.01%',
            better: 'us',
          },
          {
            about: 'An account with the maker',
            us: 'Not needed',
            them: 'Needed to connect an exchange',
            better: 'us',
          },
        ],
      },
      {
        name: 'Markets',
        lines: [
          {
            about: 'Crypto exchanges',
            us: '14 for spot and 6 for futures',
            them: 'More than 25, most of them for perps',
            better: 'them',
          },
          {
            about: 'Perps on-chain',
            us: 'Hyperliquid',
            them: 'Hyperliquid, Lighter, Paradex, AsterDex and others',
            better: 'them',
          },
          {
            about: 'Memecoins and other tokens',
            us: 'Swaps from your own wallet, on Solana and five more chains',
            them: 'No swaps',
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
            them: 'Polymarket',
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
            them: 'The same, and chasers, TWAPs and up to 100 orders over a range',
            better: 'them',
          },
          {
            about: 'Orders you design',
            us: 'Plans on a canvas, with ladders, splits, waits and conditions, run with one press',
            them: 'Hotkey scripts, written as code',
            better: 'us',
          },
          {
            about: 'The keyboard',
            us: KEYBOARD,
            them: 'Keys that place, move and cancel orders, and a command bar',
            better: 'even',
          },
          {
            about: 'Several accounts at once',
            us: 'One account per order',
            them: 'A trade can be copied to your other accounts',
            better: 'them',
          },
          {
            about: 'Risk limits',
            us: 'A daily loss, a position size and a number of trades',
            them: 'A loss per trade, with a stop it places for you',
            better: 'even',
          },
        ],
      },
      {
        name: 'Charts and strategies',
        lines: [
          {
            about: 'Charts',
            us: 'Our own, with 91 indicators and 45 drawing tools',
            them: 'The charts of TradingView',
            better: 'even',
          },
          {
            about: 'Indicators and panels of your own',
            us: 'Indicators in Python, with hundreds of packages, and panels as plugins',
            them: 'Panels in React, and chart studies',
            better: 'even',
          },
          {
            about: 'Backtests and bots',
            us: 'Test a Python strategy on past candles, then let it trade',
            them: 'Scripts for its command line, and no backtests in its docs',
            better: 'us',
          },
        ],
      },
      {
        name: 'AI',
        lines: [
          {
            about: 'An assistant in the terminal',
            us: 'Yes, on your ChatGPT plan, an API key or a model on your computer',
            them: 'No, you bring one from outside',
            better: 'us',
          },
          {
            about: 'Claude and other agents',
            us: 'Through MCP: read, draw, build, and place orders you approve',
            them: 'Through MCP: read and build panels. Orders go through its command line',
            better: 'us',
          },
        ],
      },
      {
        name: 'Everything else',
        lines: [
          {
            about: 'On a phone',
            us: PHONE,
            them: 'A web app too, and an app for iPhone and Android by invitation',
            better: 'them',
          },
          {
            about: 'Your exchange keys',
            us: 'On your device',
            them: 'On your device, synced if you want. The phone app runs your accounts on its servers',
            better: 'us',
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
    answer: 'Tealstreet is built for fast perps.',
    facts: [
      {
        name: 'More places for perps',
        text: 'Lighter, Paradex, AsterDex, ApeX and GRVT stand next to Hyperliquid, Bybit and Binance. Pairlens has perps on Hyperliquid, Binance, Bybit, OKX, KuCoin and Kraken.',
      },
      {
        name: 'Orders that chase',
        text: 'A chaser follows the best price until your order is filled. A TWAP spreads it over time. In Pairlens you spread an order with a plan you draw, and nothing chases the price.',
      },
      {
        name: 'Orders with a click',
        text: 'Hold a key and click a price on the chart. In Pairlens a key sends what the ticket says, at the price you typed there.',
      },
      {
        name: 'Many accounts, one trade',
        text: 'Its Cross Trades panel copies a trade to your other accounts, on other exchanges too.',
      },
    ],
  },
  ours: {
    answer: 'Pairlens trades more than perps.',
    facts: [
      {
        name: 'Seven kinds of markets',
        text: 'Spot, perps, US stocks, on-chain tokens, memecoins, predictions and NFTs, each with boards made for it.',
      },
      {
        name: 'An AI that sees the chart',
        text: 'It reads what is on your screen, draws levels, writes indicators and prepares orders for you to approve. You choose the AI.',
      },
      {
        name: 'Python, tested first',
        text: 'Use pandas, scikit-learn and hundreds of other packages, or let the AI write the code. Test a strategy on past candles, then the same script trades on paper. Going live is a switch only you can press.',
      },
      {
        name: 'Nothing to sign up for',
        text: 'Open it and look around. Keys go from your device to the exchange, on the phone too, and the code is public.',
      },
    ],
    film: {
      name: 'workspaces-wide',
      label:
        'A clip: a panel is dragged to the other side of a market heatmap, then five saved desks open one after the other',
    },
  },
  faq: [
    {
      question: 'Is Pairlens a free alternative to Tealstreet?',
      answer:
        'Yes, and Tealstreet is free too. Pairlens covers more kinds of markets: US stocks, memecoins, prediction markets and NFTs next to crypto spot and perps. Tealstreet covers more exchanges for perps, and has faster order tools.',
    },
    {
      question: 'How do the two earn money?',
      answer:
        'Exchanges pay both. Tealstreet writes that it makes money through deals with the exchanges. Pairlens gets a fee from the exchange when somebody opens a new account through us. On Hyperliquid, Tealstreet also asks you to approve a builder fee, usually 0.01% of each order.',
    },
    {
      question: 'Does Pairlens work with Hyperliquid?',
      answer:
        'Yes. You connect an API wallet, which can trade and cannot withdraw. Pairlens adds no fee to the one Hyperliquid takes, where Tealstreet adds usually 0.01% of each order. The contracts on stocks and gold that others run on Hyperliquid are not in Pairlens yet.',
    },
    HOTKEYS,
    KEYS,
    {
      question: 'Can I use both?',
      answer:
        'Yes. An exchange lets you create more than one API key, so give each terminal its own. Your orders and positions are at the exchange, and both show them.',
    },
    {
      question: 'Which one works better with Claude or ChatGPT?',
      answer:
        'Pairlens has an assistant inside, which runs on your ChatGPT plan, an API key or a model on your computer. Both have an MCP server for agents like Claude Code. In Pairlens an agent can prepare orders there, and you approve them on the screen. Tealstreet leaves orders to its command line.',
    },
    {
      question: 'Who wrote this comparison?',
      answer:
        'We did, and we make Pairlens. So everything about Tealstreet comes from its own pages, which are linked here, read on 29 December 2026. If something has changed, write to hello@pairlens.finance and we will correct it.',
    },
  ],
  sources: [
    { label: 'Home', href: 'https://tealstreet.io/' },
    { label: 'FAQ', href: 'https://docs.tealstreet.io/docs/FAQ' },
    {
      label: 'What it is',
      href: 'https://docs.tealstreet.io/docs/about/introduction',
    },
    {
      label: 'Exchanges',
      href: 'https://docs.tealstreet.io/docs/connect/api-general',
    },
    {
      label: 'Hyperliquid',
      href: 'https://docs.tealstreet.io/docs/connect/hyperliquid',
    },
    {
      label: 'Hotkeys',
      href: 'https://docs.tealstreet.io/docs/trade/shortcuts',
    },
    {
      label: 'Several accounts',
      href: 'https://docs.tealstreet.io/docs/trade/modules/cross-trades',
    },
    {
      label: 'Risk',
      href: 'https://docs.tealstreet.io/docs/trade/enforced-risk',
    },
    {
      label: 'AI',
      href: 'https://docs.tealstreet.io/docs/trade/modules/mcp-connector',
    },
    { label: 'Phone', href: 'https://docs.tealstreet.io/docs/trade/mobile/' },
  ],
  checked: '2026-12-29',
}
