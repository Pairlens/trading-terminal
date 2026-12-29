// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ALERTS, FREE, KEYS, PHONE, PYTHON } from './answers'
import type { Comparison } from './page'

export const ALTRADY: Comparison = {
  slug: 'altrady',
  name: 'Altrady',
  on: 'orange',
  hues: { cost: 'iris', ours: 'gold' },
  title: 'Pairlens vs Altrady: prices, bots and exchanges',
  description:
    'Altrady runs crypto bots on its servers for €28 to €90 a month. Pairlens is free, with US stocks, memecoins, Python and your own AI. Compared line by line.',
  ask: 'Pairlens vs Altrady: which one?',
  answer: 'Pairlens is free. Altrady runs bots nonstop.',
  lead: 'Pairlens is a free trading terminal for crypto, US stocks, prediction markets and NFTs, with your own AI in it. Altrady is a crypto trading platform for 19 exchanges, with bots that run on its servers, for €28 to €90 a month.',
  short:
    'Crypto on 19 exchanges, with bots on its servers. €28 to €90 a month.',
  pick: {
    us: [
      'You do not want another subscription',
      'You also trade US stocks, memecoins or predictions',
      'You write strategies in Python, or want your AI to',
      'You want your keys on your own device',
    ],
    them: [
      'Your bots have to trade while your computer is off',
      'You want grid and DCA bots ready to switch on',
      'You trade on Hyperliquid, BingX or Poloniex',
      'You want an app from the App Store or Google Play',
    ],
  },
  cost: {
    kind: 'plans',
    currency: '€',
    // https://www.altrady.com/pricing, "Monthly" and "Yearly". The free plan is
    // in the FAQ there and on help.altrady.com.
    plans: [
      { name: 'Free', month: 0, yearly: 0 },
      { name: 'Basic', month: 28, yearly: 20 },
      { name: 'Essential', month: 50, yearly: 35 },
      { name: 'Premium', month: 90, yearly: 63 },
    ],
    needs: [
      {
        id: 'accounts',
        name: 'Exchange accounts',
        picks: [
          { label: 'Paper', plan: 0 },
          { label: '5', plan: 1 },
          { label: '15', plan: 2 },
          { label: '30', plan: 3 },
        ],
        first: 1,
      },
      {
        id: 'bots',
        name: 'Bots at work',
        picks: [
          { label: '0', plan: 0 },
          { label: '2', plan: 1 },
          { label: '5', plan: 2 },
          { label: '50', plan: 3 },
        ],
        first: 1,
      },
      {
        id: 'alerts',
        name: 'Price alerts',
        picks: [
          { label: '0', plan: 0 },
          { label: '50', plan: 1 },
          { label: '350', plan: 2 },
          { label: '1,000', plan: 3 },
        ],
        first: 1,
      },
    ],
    free: 'For paper trading only.',
    ours: 'All of it, with no plan. Bots and alerts work while Pairlens is open.',
  },
  lines: {
    groups: [
      {
        name: 'Price',
        lines: [
          {
            about: 'What it costs',
            us: 'Nothing. There are no plans',
            them: '€28, €50 or €90 a month, less by the year. Free for paper trading',
            better: 'us',
          },
          {
            about: 'A cut of your trades',
            us: 'None',
            them: 'None',
            better: 'even',
          },
        ],
      },
      {
        name: 'Markets',
        lines: [
          {
            about: 'Crypto exchanges',
            us: '14 for spot and 5 for futures',
            them: '19, ten of them with futures',
            better: 'them',
          },
          {
            about: 'Stocks',
            us: 'US stocks and ETFs, with an Alpaca account',
            them: 'No, it is for crypto',
            better: 'us',
          },
          {
            about: 'On-chain tokens',
            us: 'Charts, and swaps from your own wallet',
            them: 'Charts, from Essential up',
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
        name: 'While you are away',
        lines: [
          {
            about: 'Where bots run',
            us: 'On your computer, while it is on',
            them: 'On its servers, day and night',
            better: 'them',
          },
          {
            about: 'Kinds of bots',
            us: 'Strategies of your own in Python, which your AI can write',
            them: 'Six ready to use: grid, DCA, HODL, TradingView, signals and webhook',
            better: 'them',
          },
          {
            about: 'How many bots',
            us: 'No limit',
            them: '2, 5 or 50, by plan',
            better: 'us',
          },
          {
            about: 'Alerts',
            us: ALERTS,
            them: '50 to 1,000 by plan, sent to your phone',
            better: 'them',
          },
        ],
      },
      {
        name: 'Charts',
        lines: [
          {
            about: 'Built-in indicators',
            us: '91',
            them: '112',
            better: 'them',
          },
          {
            about: 'Drawing tools',
            us: '45',
            them: '50+ on Basic, 110+ above',
            better: 'them',
          },
          {
            about: 'Shortest candle',
            us: '1 minute',
            them: 'Seconds',
            better: 'them',
          },
          {
            about: 'Your own scripts',
            us: PYTHON,
            them: 'In TypeScript, with 55 functions for charts and an import for Pine Script',
            better: 'us',
          },
        ],
      },
      {
        name: 'AI',
        lines: [
          {
            about: 'The assistant inside',
            us: 'Yours: ChatGPT, Claude, Gemini or a model on your computer',
            them: 'Theirs, with 500 to 3,000 credits a month',
            better: 'us',
          },
          {
            about: 'Claude and other agents',
            us: 'Through MCP, and you approve the orders',
            them: 'Through MCP, and you approve every change',
            better: 'even',
          },
        ],
      },
      {
        name: 'Everything else',
        lines: [
          {
            about: 'On a phone',
            us: PHONE,
            them: 'Apps for iPhone and Android',
            better: 'them',
          },
          {
            about: 'Your exchange keys',
            us: 'On your device only',
            them: 'Stored encrypted, behind a password of five words',
            better: 'us',
          },
          {
            about: 'Help',
            us: 'By email and on GitHub',
            them: 'Live chat, day and night',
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
    answer: 'Altrady keeps working while you sleep.',
    facts: [
      {
        name: 'They run without you',
        text: 'Bots, stops and take profits live on its servers. Close the laptop and they go on. A bot in Pairlens stops when your computer sleeps.',
      },
      {
        name: 'Ready-made bots',
        text: 'Grid, DCA and HODL bots need numbers, not code. In Pairlens you write the strategy, or your AI does.',
      },
      {
        name: 'More exchanges',
        text: '19 of them, with futures on ten. Hyperliquid, BingX, Poloniex and WOO X are there and not in Pairlens.',
      },
      {
        name: 'Phone apps and a journal',
        text: 'Apps for iPhone and Android, a trading journal that fills itself in, and people to chat with at any hour.',
      },
    ],
  },
  ours: {
    answer: 'Pairlens is free and trades more markets.',
    facts: [
      {
        name: 'Free, all of it',
        text: 'No plans, no trial and no account. As many exchanges, charts, alerts and bots as you want.',
      },
      {
        name: 'More than crypto exchanges',
        text: 'US stocks and ETFs, memecoins and other on-chain tokens from your own wallet, Kalshi, Polymarket and NFTs.',
      },
      {
        name: 'The AI you already pay for',
        text: 'Connect your ChatGPT plan, an API key or a model on your computer. No credits to buy from us.',
      },
      {
        name: 'Your keys stay with you',
        text: 'They are kept on your device and go straight to the exchange. No order passes through a server of ours.',
      },
    ],
    film: {
      name: 'trading-wide',
      label:
        'A clip of the terminal: the assistant is asked for useful indicators and adds five of them to an XRP chart, one by one',
    },
  },
  faq: [
    {
      question: 'Is Pairlens a free alternative to Altrady?',
      answer:
        'Yes, for trading by hand on many exchanges, for alerts, and for bots on a computer that stays on. It has no plans and no limits on any of them. For bots that have to run on a server, Altrady is the one to use.',
    },
    {
      question: 'What does Altrady cost?',
      answer:
        'Basic is €28 a month, Essential €50 and Premium €90. Paid by the year, that is €20, €35 and €63 a month. There is a free trial of five days without a credit card. After it, the free plan is for paper trading.',
    },
    {
      question: 'Do bots in Pairlens run while my computer is off?',
      answer:
        'No. A bot runs on your computer, so your keys and your strategy stay there, and it stops when the computer sleeps. The desktop app has a switch that keeps the computer awake. A stop loss that rests at the exchange stays there either way.',
    },
    {
      question: 'Can I run a grid or DCA bot in Pairlens?',
      answer:
        'Not as a bot: a bot in Pairlens holds one position at a time and does not add to it. To buy in steps, draw a plan with a ladder of orders and run it from the ticket. For a grid that works day and night, Altrady is the one to use.',
    },
    {
      question: 'Can Claude or ChatGPT trade in both?',
      answer:
        'Both have an MCP server, so an agent can read your positions, draw on your chart and prepare a trade that you approve. Pairlens also has an assistant inside that runs on your own AI. The one inside Altrady uses credits that come with the plan.',
    },
    KEYS,
    FREE,
    {
      question: 'Who wrote this comparison?',
      answer:
        'We did, and we make Pairlens. So everything about Altrady comes from its own pages, which are linked here, read on 29 December 2026. If something has changed, write to hello@pairlens.finance and we will correct it.',
    },
  ],
  sources: [
    { label: 'Plans and limits', href: 'https://www.altrady.com/pricing' },
    {
      label: 'The free plan',
      href: 'https://help.altrady.com/en/start-here/choose-your-plan',
    },
    { label: 'Exchanges', href: 'https://www.altrady.com/exchanges' },
    {
      label: 'Accounts and keys',
      href: 'https://www.altrady.com/features/multi-cryptocurrency-exchanges',
    },
    { label: 'Scripts', href: 'https://www.altrady.com/charts' },
    { label: 'AI', href: 'https://www.altrady.com/features/mcp' },
  ],
  checked: '2026-12-29',
}
