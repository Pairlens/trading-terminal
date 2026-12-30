// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Four places to trade that have nothing in common with an exchange, or with
// each other: a stock broker, two prediction markets and an NFT market.
import { noFee, oneKey, onlyThem } from '../kinds/account'
import { oneWallet, yourWallet } from '../kinds/chain'
import { WINDOW, photo, taken, whereItRuns } from '../kinds/common'
import type { Question } from '../page'
import type { Written } from '../kinds/written'

const CONTRACT: Question = {
  question: 'How does a prediction market work?',
  answer:
    'A question becomes a contract that pays one dollar if the answer is yes and nothing if it is no. If it trades at 53 cents, the people with money on it think there is about a 53% chance. You can lose everything you pay for it, but never more.',
}

export const VENUES: Record<string, Written> = {
  'alpaca-market-connector': {
    ask: 'Can I buy Apple stock in here?',
    lead: 'Yes. Alpaca is a US stock broker, and with its key your terminal trades stocks and ETFs next to your crypto. Its practice account is free and takes a few minutes.',
    title: 'Alpaca trading terminal for US stocks | Pairlens',
    description:
      'Trade US stocks and ETFs through Alpaca from a free terminal, on paper or live. Pre-market, after hours, fractional shares, earnings and insider trades.',
    launch: '/stocks/alpaca/AAPL',
    shown: photo(
      'alpaca-connect',
      'The connect window in Pairlens: Connect Alpaca, paper or live',
      WINDOW,
      'The real terminal: connecting an Alpaca account.',
    ),
    gives: {
      question: 'What can I trade with it?',
      answer: 'US stocks and ETFs.',
      lead: 'Use the same charts, drawings, alerts and risk limits you already use for crypto.',
      cards: [
        {
          span: 7,
          hue: 'green',
          title: 'Practise with fake money, for real',
          text: 'The paper account is Alpaca’s own. Orders wait, fill and show up in your positions exactly like live ones, and nothing you do there costs a cent.',
        },
        {
          span: 5,
          hue: 'gold',
          title: 'Half an Nvidia is fine',
          text: 'Buy a fraction of a share when a whole one is too much. Fractions work for market and limit orders on the same day.',
        },
        {
          span: 4,
          hue: 'orange',
          title: 'Early, late and closed',
          text: 'Trade before the bell and after it, with limit orders. The session clock knows every holiday and half day.',
        },
        {
          span: 4,
          hue: 'cyan',
          title: 'Who reports tonight?',
          text: 'Earnings and big economic releases sit on a calendar next to your chart. Those two need no key at all.',
        },
        {
          span: 4,
          hue: 'magenta',
          title: 'What insiders do',
          text: 'See when the people who run the company bought or sold its shares, how many and at what price.',
        },
      ],
    },
    steps: oneKey({
      id: 'alpaca-market-connector',
      name: 'Alpaca',
      practice: true,
      permission: 'trade',
      place: 'the dashboard of Alpaca',
      photo: photo(
        'alpaca-form',
        'Where the Alpaca key goes: a name, the API Key ID and the Secret Key',
        [1290, 962],
      ),
      guide: { label: 'Read about stocks', href: '/docs/equities' },
    }),
    promises: onlyThem('Alpaca', 'orange'),
    faq: [
      {
        question: 'Why do stock charts need a key, when crypto does not?',
        answer:
          'US stock prices are licensed, so nobody can hand them out for free. Alpaca gives them to its own customers, and a free practice account counts.',
      },
      {
        question: 'Is a stop-loss safe overnight?',
        answer:
          'Not fully. The market closes, news does not. If a stock falls while it is closed, your stop fills at the opening price, which can be far below the one you set.',
      },
      whereItRuns('Alpaca'),
      noFee('Alpaca'),
    ],
    near: [
      'pairlens-equities',
      'kraken-market-connector',
      'kalshi-market-connector',
      'pairlens-intelligence',
    ],
  },
  'polymarket-market-connector': {
    ask: 'Will it happen?',
    lead: 'On Polymarket people put money on the answer. Elections, the next rate cut, who wins on Sunday: every question has a price, and here it gets a chart and an order ticket too.',
    title: 'Polymarket terminal: odds, charts and trading | Pairlens',
    description:
      'Trade Polymarket from a free terminal. Live odds, a chart for every answer, the order book, and your best and worst case before you bet. Your own wallet.',
    launch: '/?section=prediction',
    shown: {
      clip: 'plugins-wide',
      onPhones: 'right',
      label:
        'Polymarket is installed from its page in the Pairlens store, and the prediction board fills with live questions and their odds',
      caption: 'The real terminal: one press, and the board fills.',
    },
    gives: {
      question: 'What can I bet on?',
      answer: 'Prediction markets.',
      lead: 'Politics, crypto, sports, culture, the weather. Pairlens puts every question on one board, next to the ones from Kalshi.',
      cards: [
        {
          span: 7,
          hue: 'iris',
          title: 'All the answers on one chart',
          text: 'A race with thirty candidates is one question here, not thirty tabs. See who is closing in on whom, and pick an answer without leaving the page.',
        },
        {
          span: 5,
          hue: 'magenta',
          title: 'What moved it',
          text: 'Headlines sit on a timeline, each with the jump in the odds that came with it.',
        },
        {
          span: 4,
          hue: 'green',
          title: 'Best case, worst case',
          text: 'Before you pay, the ticket says what you win if you are right and what you lose if you are not.',
        },
        {
          span: 4,
          hue: 'gold',
          title: 'Bitcoin, up or down?',
          text: 'New windows open every hour and every day. Watch the live price run against the one it has to beat.',
        },
        {
          span: 4,
          hue: 'orange',
          title: 'Bet on several at once',
          text: 'Put a few answers in a basket. It adds up the cost and tells you when you would lose whoever wins.',
        },
      ],
    },
    steps: {
      question: 'How do I start?',
      answer: 'Connect a wallet.',
      steps: [
        {
          title: 'Look around first',
          text: 'Every question, chart and order book is open without a wallet or an account.',
        },
        {
          title: 'Add an Ethereum wallet',
          text: 'Paste its private key in Accounts. It stays on your device. Use a small wallet that is only for this.',
        },
        {
          title: 'Put money in at Polymarket',
          text: 'Sign in at polymarket.com with the same wallet and press Deposit. Polymarket keeps the money in an account that only your wallet can move, and Pairlens finds it by itself.',
        },
      ],
      photo: photo(
        'wallet',
        'Adding a wallet in Pairlens: its name, the chain and the private key',
        [1290, 841],
      ),
      guide: {
        label: 'How prediction markets work',
        href: '/docs/prediction-markets',
      },
    },
    promises: onlyThem('Polymarket', 'green'),
    faq: [
      CONTRACT,
      {
        question: 'Can I trade on Polymarket where I live?',
        answer:
          'You can look at every market anywhere. Orders are not for the United States, the United Kingdom, France, Germany, Spain, Italy and about fifty more, where Polymarket or the authorities shut people out. Pairlens tells you when yours is one of them. In the United States, Kalshi is the plugin to use.',
      },
      {
        question: 'Who decides what the answer was?',
        answer:
          'The rules of the question, not the headline. Read them before you bet. Pairlens shows them next to the odds, in Polymarket’s own words.',
      },
      noFee('Polymarket'),
      whereItRuns('Polymarket'),
    ],
    near: [
      'kalshi-market-connector',
      'pairlens-predictions',
      'polygon-dex-connector',
      'lifi-bridge-connector',
    ],
  },
  'kalshi-market-connector': {
    ask: 'Which one is regulated in the US?',
    lead: 'Kalshi is a real American exchange, watched by the same agency as oil and wheat futures. The questions are about the Fed, the weather or Bitcoin, and the answers pay in dollars.',
    title: 'Kalshi trading terminal: odds, charts, orders | Pairlens',
    description:
      'Trade Kalshi event contracts from a free desktop terminal: live odds, a chart for every answer, the order book and a practice mode. Your key stays with you.',
    shown: photo(
      'up-or-down',
      'Crypto up or down in Pairlens: the live price running against the one it has to beat, with yes and no in cents',
      [2100, 1264],
      `The real terminal: a 15 minute contract on Kalshi, ${taken}.`,
    ),
    gives: {
      question: 'What can I trade on Kalshi?',
      answer: 'Event contracts.',
      lead: 'Every contract is a question. It pays one dollar if you are right and nothing if you are wrong, so the price in cents is the chance the market gives it.',
      cards: [
        {
          span: 7,
          hue: 'iris',
          title: 'Fifteen minutes of Bitcoin',
          text: 'Every quarter of an hour Kalshi asks if five coins will close higher. Pairlens shows the live price, the one to beat, the clock, and what a simple model makes of it.',
          tags: ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE'],
        },
        {
          span: 5,
          hue: 'green',
          title: 'Practise first',
          text: 'Kalshi has a separate practice exchange. Use a key from there, and every order is real except for the money.',
        },
        {
          span: 4,
          hue: 'gold',
          title: 'Will the Fed cut?',
          text: 'Rates, inflation, jobs. The numbers that move every other market have a price of their own here.',
        },
        {
          span: 4,
          hue: 'magenta',
          title: 'Two markets, one question',
          text: 'Connect Polymarket too, and both sit on the same board. Sometimes they do not agree.',
        },
        {
          span: 4,
          hue: 'orange',
          title: 'You name the price',
          text: 'Kalshi takes limit orders only, so you never pay more than you typed.',
        },
      ],
    },
    steps: {
      question: 'How do I connect my account?',
      answer: 'Add a Kalshi key.',
      steps: [
        {
          title: 'Make it on Kalshi',
          text: 'In your account settings on Kalshi, create an API key that may read and write. You get an ID and a private key. It shows you the private key only once, so keep it.',
        },
        {
          title: 'Paste both in Accounts',
          text: 'The ID goes in the first field and the whole private key in the second. Say if it is a real account or a practice one.',
        },
        {
          title: 'Trade from the question',
          text: 'Open any question, pick an answer and set your price. The ticket shows the most you can win and lose.',
        },
      ],
      photo: photo(
        'kalshi-form',
        'Where the Kalshi key goes: a name, the API Key ID and the private key',
        [1290, 889],
      ),
      guide: {
        label: 'How prediction markets work',
        href: '/docs/prediction-markets',
      },
    },
    promises: onlyThem('Kalshi', 'cyan'),
    faq: [
      CONTRACT,
      {
        question: 'Who regulates Kalshi?',
        answer:
          'The CFTC, the United States agency for futures and commodities. That makes it an exchange with rules and supervision. It does not make a bet safe: you can still lose all you put in.',
      },
      {
        question: 'Can I trade on Kalshi where I live?',
        answer:
          'In the United States and in many other countries. Its own agreement leaves out some, such as the United Kingdom, France, Italy and Canada, and Spain has blocked it. There you can look at every market, and Pairlens says why it takes no orders.',
      },
      noFee('Kalshi'),
      whereItRuns('Kalshi', { desktopOnly: true }),
    ],
    near: [
      'polymarket-market-connector',
      'pairlens-predictions',
      'alpaca-market-connector',
      'pairlens-intelligence',
    ],
  },
  'opensea-nft-connector': {
    ask: 'Where do NFTs trade?',
    lead: 'On OpenSea, mostly as a wall of pictures. Here the same collection has a chart, a list of who sells and who bids, and a button that buys the floor.',
    title: 'OpenSea trading terminal: floors, bids, sweeps | Pairlens',
    description:
      'Trade NFT collections from OpenSea like a market: a floor chart, listings against offers, live sales, sweeps and bids from your own wallet. No key to start.',
    launch: '/?section=nft',
    gives: {
      question: 'What can I do with it?',
      answer: 'Buy, list or bid on NFTs.',
      lead: 'You can look at collections on six chains, and trade them on Ethereum and Base with the wallet you already added.',
      cards: [
        {
          span: 7,
          hue: 'gold',
          title: 'A collection is a market',
          text: 'Listings on one side, offers on the other. You see at once how far apart they are, and that the floor is only what somebody asks.',
          tags: ['Ladder', 'Listings', 'Offers', 'Sales'],
        },
        {
          span: 5,
          hue: 'magenta',
          title: 'Sweep the floor',
          text: 'Buy the cheapest five in one go. The ticket adds up what they cost before you sign.',
        },
        {
          span: 4,
          hue: 'cyan',
          title: 'Bid on all of them',
          text: 'Offer a price for any item in the collection, and let a seller come to you.',
        },
        {
          span: 4,
          hue: 'green',
          title: 'What is mine worth?',
          text: 'My items shows what you hold, what you paid, and the best bid you could take right now.',
        },
        {
          span: 4,
          hue: 'orange',
          title: 'Rare or just gold?',
          text: 'Browse a collection by trait and see how many carry each one.',
        },
      ],
    },
    steps: oneWallet('Buy from the ticket', '/docs/nft-trading'),
    promises: yourWallet(
      'iris',
      'You pay OpenSea its fee, the creator the royalty and the network its gas. Pairlens adds nothing.',
    ),
    faq: [
      {
        question: 'Do I need an OpenSea account or key?',
        answer:
          'Not to start. Pairlens gets a free key by itself the first time you open an NFT board, and keeps it on your device. If you have a full key of your own, paste it in the plugin and you can ask for more.',
      },
      {
        question: 'Which chains does it cover?',
        answer:
          'You can look at Ethereum, Base, Polygon, Arbitrum, Optimism and Solana. Buying, listing and bidding work on Ethereum and Base. On the others the page links to OpenSea.',
      },
      {
        question: 'Can I get my money back out?',
        answer:
          'Only if somebody wants to buy. Many collections have a floor and no real bids, so look at the offers before you buy, not only at the floor.',
      },
      whereItRuns('OpenSea'),
    ],
    near: [
      'pairlens-nfts',
      'coingecko-nft-provider',
      'ethereum-dex-connector',
      'base-dex-connector',
    ],
  },
}
