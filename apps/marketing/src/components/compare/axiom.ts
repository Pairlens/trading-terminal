// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { FREE, PHONE } from './answers'
import type { Comparison } from './page'

export const AXIOM: Comparison = {
  slug: 'axiom',
  name: 'Axiom',
  on: 'magenta',
  hues: { cost: 'gold', ours: 'cyan' },
  title: 'Pairlens vs Axiom: fees, memecoins and wallets',
  description:
    'Axiom takes 1% of a memecoin trade and follows wallets for you. Pairlens adds no fee, keeps your key on your device and has exchanges and US stocks too.',
  ask: 'Pairlens vs Axiom: which one?',
  answer: 'Pairlens takes no fee. Axiom tracks wallets.',
  lead: 'Pairlens is a free trading terminal for crypto, memecoins, US stocks, prediction markets and NFTs, and adds no fee to a trade. Axiom is an on-chain terminal for memecoins, perps on Hyperliquid and Polymarket, and takes 1% of a spot trade before cashback.',
  short: 'On-chain memecoins, perps and Polymarket. 1% of each spot trade.',
  pick: {
    us: [
      'You do not want to pay 1% to get in and 1% to get out',
      'You trade on exchanges or in US stocks too',
      'You want the key to your wallet on your own device',
      'You want your own AI, or a bot in Python',
    ],
    them: [
      'You follow what other wallets buy and sell',
      'You need stops and trailing stops on a memecoin',
      'You trade stocks and currencies as perps on Hyperliquid',
      'You act on posts the second they appear',
    ],
  },
  cost: {
    kind: 'fee',
    // https://axiom.trade/docs/getting-started/fees
    rate: 0.01,
    amounts: [500, 2_000, 10_000, 50_000],
    first: 2,
    theirs:
      'a month, 1% of your spot trades. 5% to 25% of it comes back, by rank.',
    ours: 'No fee of ours. Pools, routers and networks take theirs from both.',
  },
  lines: {
    groups: [
      {
        name: 'Price',
        lines: [
          {
            about: 'Fee on a memecoin trade',
            us: 'None of ours',
            them: '1%, with 5% to 25% of it back as cashback',
            better: 'us',
          },
          {
            about: 'Fee on perps',
            us: 'None of ours',
            them: '0.1%, on top of what Hyperliquid takes',
            better: 'us',
          },
          {
            about: 'Fee on predictions',
            us: 'None of ours',
            them: '3%, on top of what Polymarket takes',
            better: 'us',
          },
        ],
      },
      {
        name: 'Memecoins',
        lines: [
          {
            about: 'Chains',
            us: '6: Solana, Ethereum, Base, Arbitrum, BNB Chain and Polygon',
            them: '9, with Solana, Ethereum, Base, BNB Chain and HyperEVM',
            better: 'them',
          },
          {
            about: 'New coins',
            us: 'Four columns: New, Graduating, Graduated and Legendary',
            them: 'Three columns: New Pairs, Final Stretch and Migrated',
            better: 'even',
          },
          {
            about: 'Who holds the coin',
            us: 'Creator, insiders, snipers, bundles and top holders on one panel',
            them: 'The same, and a map of the holders',
            better: 'them',
          },
          {
            about: 'Kinds of orders',
            us: 'Market, limit, and plans with a ladder and a take profit. No stop loss on-chain',
            them: 'Also stops, trailing stops, DCA, TWAP and orders at graduation',
            better: 'them',
          },
          {
            about: 'Other wallets',
            us: 'No tracking',
            them: 'Live trades of the wallets you follow, on the chart too',
            better: 'them',
          },
          {
            about: 'Posts on X',
            us: 'X itself in a panel beside the chart, in the desktop app',
            them: 'A feed of accounts you follow, with a buy button on contract addresses',
            better: 'them',
          },
        ],
      },
      {
        name: 'Other markets',
        lines: [
          {
            about: 'Crypto exchanges',
            us: 'Trade on 14 for spot and 6 for futures',
            them: 'None, it is on-chain only',
            better: 'us',
          },
          {
            about: 'Stocks',
            us: 'US stocks and ETFs, with an Alpaca account',
            them: 'As perps on Hyperliquid',
            better: 'us',
          },
          {
            about: 'Perps',
            us: 'On Hyperliquid, Binance, Bybit, OKX, KuCoin and Kraken',
            them: 'On Hyperliquid, with stocks, commodities and currencies',
            better: 'even',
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
        name: 'Your wallet',
        lines: [
          {
            about: 'Where the key is',
            us: 'On your device: a wallet you bring',
            them: "On Turnkey's key service: a wallet Axiom makes for you. You can export the key",
            better: 'us',
          },
          {
            about: 'Yield on idle coins',
            us: 'No',
            them: 'Staking and lending vaults',
            better: 'them',
          },
        ],
      },
      {
        name: 'Everything else',
        lines: [
          {
            about: 'AI',
            us: 'Yours: ChatGPT, Claude, Gemini or a model on your computer',
            them: 'None in its docs',
            better: 'us',
          },
          {
            about: 'Bots and backtests',
            us: 'For Python strategies on exchanges, which your AI can write',
            them: 'None in its docs',
            better: 'us',
          },
          {
            about: 'Paper trading',
            us: 'On exchanges that offer it. Not on-chain',
            them: 'No',
            better: 'us',
          },
          {
            about: 'On a computer',
            us: 'Browser, Mac, Windows and Linux',
            them: 'Browser',
            better: 'us',
          },
          {
            about: 'On a phone',
            us: PHONE,
            them: 'A web app for your Home Screen',
            better: 'even',
          },
        ],
      },
    ],
  },
  theirs: {
    answer: 'Axiom is made for memecoin hunters.',
    facts: [
      {
        name: 'It follows wallets',
        text: 'Label a wallet, put it in a group, and see its trades live and as bubbles on the chart. Pairlens does not track wallets.',
      },
      {
        name: 'More ways to get out',
        text: 'Stops, trailing stops, and a sale when the creator sells. On-chain, Pairlens has market and limit orders, and no stop loss.',
      },
      {
        name: 'Posts turn into trades',
        text: 'Its feed watches accounts on X and Truth Social, and puts a buy button on a contract address in a post.',
      },
      {
        name: 'Hyperliquid and yield',
        text: 'Perps on crypto, stocks, commodities and currencies, and staking or lending for coins that sit still.',
      },
    ],
  },
  ours: {
    answer: 'Pairlens takes no cut of your trades.',
    facts: [
      {
        name: 'No fee of ours',
        text: 'A swap costs what the pool, the router and the network ask. We add nothing to it, going in or coming out.',
      },
      {
        name: 'The key stays home',
        text: 'Bring a wallet of your own. Its key is kept on your device, and we never see it.',
      },
      {
        name: 'Life after memecoins',
        text: 'Sell the memecoin, then trade Bitcoin on Kraken or a US stock through Alpaca, in the same window.',
      },
      {
        name: 'Look before you buy',
        text: 'Rest the pointer on a coin and a card opens: the chart, who holds it, whether the creator can still mint, and what to worry about.',
      },
    ],
    film: {
      name: 'browser-hero-wide',
      label:
        'A clip of the desktop app: three web pages, X among them, open around a live Bitcoin chart',
    },
  },
  faq: [
    {
      question: 'Is Pairlens an alternative to Axiom without the 1% fee?',
      answer:
        'Yes, for finding, checking and swapping memecoins. Pairlens adds no fee of its own to a swap. You pay the pool, the router and the network, and a tip if you set one to be faster. Axiom has more kinds of orders and follows wallets, which Pairlens does not.',
    },
    {
      question: 'What does Axiom charge?',
      answer:
        'Its docs name 1% of each spot trade, 0.1% on perps on top of the fees of Hyperliquid, and 3% on predictions on top of the fees of Polymarket. Cashback gives 5% to 25% of the spot fee back, by rank, so it ends between 0.95% and 0.75%.',
    },
    {
      question: 'Can I use my Axiom wallet in Pairlens?',
      answer:
        'Yes. Axiom lets you export the private key of a wallet, and Pairlens imports one for Solana and one for the other chains. Whoever has that key has the money in the wallet, so never send it to anybody or paste it into a chat.',
    },
    {
      question: 'Can I set a stop loss on a memecoin in Pairlens?',
      answer:
        'No. On-chain, Pairlens has market and limit orders. A limit order below the market would fill at once, so Pairlens refuses to call it a stop. Axiom has stops and trailing stops for tokens.',
    },
    {
      question: 'Which one shows if a memecoin is a scam?',
      answer:
        'Neither can promise that. Both show what the creator, insiders, snipers and bundles hold. Pairlens also says whether the creator can still mint or freeze the coin. Most memecoins go to zero, so size a trade as money you can lose.',
    },
    FREE,
    {
      question: 'Who wrote this comparison?',
      answer:
        'We did, and we make Pairlens. So everything about Axiom comes from its own docs, which are linked here, read on 29 December 2026. If something has changed, write to hello@pairlens.finance and we will correct it.',
    },
  ],
  sources: [
    { label: 'What it is', href: 'https://axiom.trade/docs' },
    { label: 'FAQ', href: 'https://axiom.trade/docs/faqs' },
    { label: 'Fees', href: 'https://axiom.trade/docs/getting-started/fees' },
    {
      label: 'Cashback',
      href: 'https://axiom.trade/docs/getting-started/reward-system',
    },
    { label: 'Orders', href: 'https://axiom.trade/docs/axiom/swap' },
    {
      label: 'New coins',
      href: 'https://axiom.trade/docs/axiom/finding-tokens',
    },
    {
      label: 'Wallet tracking',
      href: 'https://axiom.trade/docs/wallet-tracking/adding-wallets',
    },
    { label: 'Posts', href: 'https://axiom.trade/docs/tweet-monitor' },
    { label: 'Predictions', href: 'https://axiom.trade/docs/predictions' },
  ],
  checked: '2026-12-29',
}
