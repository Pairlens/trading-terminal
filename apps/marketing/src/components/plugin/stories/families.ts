// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Our own packs of panels, one per kind of market, and the four plugins that
// run the terminal itself.
import { WINDOW, photo, taken } from '../kinds/common'
import type { Card, Film, Photo, Question } from '../page'

export interface FamilyStory {
  ask: string
  lead: string
  title: string
  description: string
  launch: string
  shown?: Photo | Film
  /** Over the tiles, where it has something to say before its panels. */
  gives?: Question & { lead?: string }
  cards?: ReadonlyArray<Card>
  /** Its boards, in a line each. */
  boards?: Record<string, string>
  /** Why somebody would leave it on, or take it off. */
  off: string
  faq: ReadonlyArray<Question>
  near: ReadonlyArray<string>
}

const board = (name: string, alt: string, what: string) =>
  photo(name, alt, WINDOW, `The real terminal: ${what}, ${taken}.`)

export const PACKS: Record<string, FamilyStory> = {
  'pairlens-cex-futures': {
    ask: 'What does it cost to hold this overnight?',
    lead: 'With perps, the price is half the story. This pack shows the other half: what you pay to stay in, how close you are to being thrown out, and who already was.',
    title: 'Funding, basis and liquidation panels for perps | Pairlens',
    description:
      'Free panels for perpetual futures: a funding matrix across exchanges, basis, open interest, a liquidation map, margin health and risk limits that hold.',
    launch: '/?section=perp',
    shown: board(
      'pairlens-futures',
      'The perps board in Pairlens: the funding matrix, the most extreme rates, open interest and the basis',
      'the perps board',
    ),
    boards: {
      'Perps Terminal':
        'A big chart, the order book and a ticket that knows about leverage.',
      'Perps Discovery': 'Every contract ranked by what it costs to hold.',
      'Perps scalping':
        'For trades that last minutes: the book from top to bottom, the ticket over the trades.',
      Funding:
        'For staying in: the countdown to the next payment sits over the chart.',
      Liquidations:
        'The same trade seen as danger: where others were closed out, and your own limits.',
    },
    off: 'Yes. Take it off if you only ever buy the coin itself. The tab, the boards and the panels go with it.',
    faq: [
      {
        question: 'What is funding?',
        answer:
          'A payment between the people who bet up and the people who bet down, every few hours. It keeps a perp close to the real price. When most people bet up, they pay, and that adds up if you hold for days.',
      },
      {
        question: 'Where do the liquidations come from?',
        answer:
          'From the public feeds of Binance and Bybit, for the last 72 hours. Bybit reports all of them. Binance shows at most one per coin per second, and the panel tells you which one you are looking at.',
      },
    ],
    near: [
      'binance-futures-market-connector',
      'okx-futures-market-connector',
      'coinglass-liquidations',
      'deribit-options-provider',
    ],
  },
  'pairlens-dex': {
    ask: 'Where do I watch a pool?',
    lead: 'On chain there is no exchange to trust, only pools of money. This pack shows what is in them, who is swapping, and what your own trade would do to the price.',
    title: 'DEX panels: pools, routes, liquidity, bridges | Pairlens',
    description:
      'Free panels for on-chain trading: pool stats, live swaps, the route of your trade, liquidity positions, prices per chain and transfers between them.',
    launch: '/?section=dex',
    shown: board(
      'pairlens-dex',
      'The on-chain home board in Pairlens: the chains, a map of the busiest pools and the figures of one',
      'the on-chain board',
    ),
    boards: {
      'DEX Terminal':
        'The chart, the pool under it, every swap, and the route of yours.',
      'DEX Discovery': 'Pick a chain, see its pools as a map, and open one.',
      'DEX Liquidity':
        'For the other side of the trade: your range, your fees, your position.',
      'DEX Cross-Chain':
        'One token on every chain, and the bridge to get there.',
    },
    off: 'Yes. Take it off if you never touch a wallet. The tab, the boards and the panels go with it.',
    faq: [
      {
        question: 'What is a pool?',
        answer:
          'Two coins that people have put together so that others can trade one for the other. There is no seller waiting on the other side: the price moves along a curve with every trade. A small pool moves a lot.',
      },
      {
        question: 'Why is there no order book?',
        answer:
          'Because a pool has none. We could draw one from its formula, but it would show orders that nobody placed. The price impact at three sizes tells you more.',
      },
    ],
    near: [
      'jupiter-dex-connector',
      'ethereum-dex-connector',
      'geckoterminal-data-provider',
      'lifi-bridge-connector',
    ],
  },
  'pairlens-memecoins': {
    ask: 'New, graduating or already legendary?',
    lead: 'Four columns follow every memecoin from its first minute to its first billion. Next to the chart sit the questions worth asking: who holds it, and can they print more?',
    title: 'Memecoin terminal: launches, curves and safety | Pairlens',
    description:
      'Free panels for memecoins: new launches by the second, how close each is to graduating, buyers against sellers, and who can still print more of the coin.',
    launch: '/?section=memecoin',
    shown: board(
      'pairlens-memecoins',
      'The memecoin board in Pairlens: new, graduating, graduated and legendary coins in four columns',
      'the memecoin board',
    ),
    boards: {
      'Memecoin Discovery':
        'Four columns, from the first minute to the hall of fame.',
      'Memecoin Terminal':
        'Chart, buyers and sellers, and the safety check next to the ticket.',
      'Memecoin Sniper':
        'New launches stay on screen while you trade the last one.',
      'Memecoins and X':
        'What people say about a coin, right beside its chart. Desktop only.',
    },
    off: 'Yes. Take it off if they tempt you. The tab, the boards and the panels go with it.',
    faq: [
      {
        question: 'Does the safety panel tell me if a coin is a scam?',
        answer:
          'It cannot promise that. It tells you if somebody can still print more coins or freeze yours, how much the biggest holders own, and what the maker launched before. A coin can pass all of that and still go to zero.',
      },
      {
        question: 'Which launchpads are in it?',
        answer:
          'Whatever Jupiter sees on Solana, pump.fun included. The Legendary column goes further and covers big memecoins on every chain.',
      },
    ],
    near: [
      'memecoin-data-provider',
      'jupiter-dex-connector',
      'helius-rpc-provider',
      'dexscreener-data-provider',
    ],
  },
  'pairlens-equities': {
    ask: 'Is the market open?',
    lead: 'Stocks keep office hours, and half of trading them is knowing the calendar. This pack brings the clock, the earnings, the big announcements and what insiders did.',
    title: 'Stock panels: earnings, sessions, insiders | Pairlens',
    description:
      'Free panels for US stocks: the trading day with holidays and half days, earnings and economic calendars, company figures, insider trades and best prices.',
    launch: '/?section=stocks',
    shown: board(
      'pairlens-equities',
      'The stock board in Pairlens: the movers, the trading session, earnings, economic releases and the news',
      'the stock board before a broker is connected',
    ),
    boards: {
      'Equities Terminal':
        'The clock on top, then the chart, the best prices and the ticket.',
      'News and earnings':
        'Who reports, what is being said, and what it did to the price.',
      'Equities Discovery':
        'What moves today, who reports, and what the government is about to say.',
      'Equities Company':
        'For keeping a stock: what it earns, what it costs, and who inside is buying.',
    },
    off: 'Yes. Take it off if you only trade crypto. The tab, the boards and the panels go with it.',
    faq: [
      {
        question: 'Do I need a broker for these panels?',
        answer:
          'For prices, yes: connect Alpaca, whose practice account is free. The two calendars and the news work without one.',
      },
      {
        question: 'What are insider trades?',
        answer:
          'When a director or a big owner buys or sells shares of their own company, US law makes them report it. The panel lists those reports: who, how many, and at what price.',
      },
    ],
    near: [
      'alpaca-market-connector',
      'pairlens-intelligence',
      'pairlens-predictions',
      'pairlens-core',
    ],
  },
  'pairlens-predictions': {
    ask: 'Who is winning?',
    lead: 'This pack turns every question on Polymarket and Kalshi into something you can trade: the odds of all the answers on one chart, and what you win or lose before you bet.',
    title: 'Prediction market panels: odds, races, baskets | Pairlens',
    description:
      'Free panels for prediction markets: a board of live questions, one chart for all the answers, odds that moved today, crypto up or down, and basket bets.',
    launch: '/?section=prediction',
    shown: board(
      'pairlens-predictions',
      'The next decision of the Fed in Pairlens: every answer with its odds, one chart for all of them, the order book and the rules',
      'a question on Polymarket',
    ),
    boards: {
      'Prediction Terminal':
        'One question, all its answers, the book and the rules.',
      'Prediction Discovery': 'Every live question as a card, by topic.',
      'Crypto Up/Down':
        'Will it close higher? Fifteen minutes, an hour or a day.',
      'Prediction Race':
        'For a crowded field: see who is closing in, and bet on several.',
    },
    off: 'Yes. Take it off where such bets are not allowed, or where you do not trust yourself. The tab, the boards and the panels go with it.',
    faq: [
      {
        question: 'Where do the questions come from?',
        answer:
          'From Polymarket and Kalshi. Each has a plugin of its own, and this pack puts both on one board.',
      },
      {
        question: 'What is a basket?',
        answer:
          'Bets on several answers to one question, placed together. The ticket adds up what they cost. If all the answers together cost more than a dollar, buying every one of them loses money, and it says so.',
      },
    ],
    near: [
      'polymarket-market-connector',
      'kalshi-market-connector',
      'pairlens-intelligence',
      'pairlens-core',
    ],
  },
  'pairlens-nfts': {
    ask: 'Who is buying up the floor?',
    lead: 'This pack treats a collection like a market and not like a gallery. What is for sale stands on one side, what people bid on the other, and the gap tells you the truth.',
    title: 'NFT panels: floors, bids, traits and sales | Pairlens',
    description:
      'Free panels for NFT collections: 90 days of floor prices, listings against offers, live sales, traits, big buyers, and a ticket that sweeps the floor.',
    launch: '/?section=nft',
    boards: {
      'NFT Desk':
        'The floor as a chart, with sellers on one side and bids on the other.',
      Collector: 'The pictures, large, with every trait next to them.',
      'NFT Discovery':
        'Collections with 90 days of their floor, and where the money went today.',
      'NFT Flow': 'Big sales as they happen, on every collection at once.',
    },
    off: 'Yes. Take it off if you never cared for them. The tab, the boards and the panels go with it.',
    faq: [
      {
        question: 'Can I see my own NFTs?',
        answer:
          'Yes. My items lists what your wallet holds in a collection, what you paid for it and what it would bring now.',
      },
      {
        question: 'Where does the data come from?',
        answer:
          'From OpenSea, and from CoinGecko when OpenSea cannot answer. Both are plugins of their own.',
      },
    ],
    near: [
      'opensea-nft-connector',
      'coingecko-nft-provider',
      'ethereum-dex-connector',
      'pairlens-core',
    ],
  },
  'pairlens-core': {
    ask: 'What draws the chart?',
    lead: 'This one. The chart, the order book, the ticket, your watchlist and your risk limits all live in Pairlens Core. Everything else on the shelf plugs into it.',
    title: 'Pairlens Core: charts, order book, trade ticket | Pairlens',
    description:
      'The plugin every Pairlens terminal starts with: charts with drawings, the order book, trade entry, positions, watchlists, a heatmap and risk limits. Free.',
    launch: '/spot/kraken/BTC-USD',
    shown: {
      clip: 'trading-wide',
      label:
        'The assistant in Pairlens is asked for useful indicators and adds five of them to an XRP chart, one by one',
      caption: 'The real terminal, with a chart from Pairlens Core.',
    },
    off: 'No. This is the one plugin that has to stay, because without it there would be nothing left to look at.',
    faq: [
      {
        question: 'Can I replace a panel with my own?',
        answer:
          'You can add your own next to ours. A plugin can bring new panels, and you put them on a board like any other. The guide for developers shows how.',
      },
      {
        question: 'Is there really nothing to pay?',
        answer:
          'Nothing. The terminal and all of our plugins are free. When somebody opens a new account at an exchange through Pairlens, the exchange pays us a fee.',
      },
    ],
    near: [
      'pairlens-intelligence',
      'user-indicators',
      'pairlens-community',
      'kraken-market-connector',
    ],
  },
  'pairlens-intelligence': {
    ask: 'Where does the news come from?',
    lead: 'From here. Pairlens Cloud brings what no exchange tells you: the headlines, the mood, the biggest movers, and which part of the market the money is running to.',
    title: 'Pairlens Cloud: news, movers, fear and greed | Pairlens',
    description:
      'Crypto news, sentiment, top coins, movers, a market heatmap, sectors and the Fear and Greed index inside your trading terminal. Free, no account needed.',
    launch: '/',
    shown: board(
      'pairlens-cloud',
      'The home board in Pairlens: the market at a glance, the movers, the sectors and the news',
      'the home board',
    ),
    off: 'Yes. The news, the movers, the logos and the liquidation map go with it. Your charts, your accounts and your orders do not need it.',
    faq: [
      {
        question: 'What does Pairlens Cloud know about me?',
        answer:
          'It answers questions such as “what is the news on SOL”. It never gets your exchange keys, your orders or your balance, because those only travel between your device and the exchange.',
      },
      {
        question: 'Does it contain an AI?',
        answer:
          'No. The AI in Pairlens is one that you bring, such as ChatGPT, Claude or a model on your own computer.',
      },
    ],
    near: [
      'pairlens-core',
      'pairlens-cex-futures',
      'pairlens-equities',
      'tavily-search',
    ],
  },
  'user-indicators': {
    ask: 'Where does my own idea go?',
    lead: 'In here. Write an indicator in Python, watch it draw on a live chart while you type, and find it in the same menu as RSI. Cannot code? Ask your AI for it.',
    title: 'Custom Python indicators in a trading terminal | Pairlens',
    description:
      'Write your own chart indicators in real Python with NumPy, see them live while you type, and use them on any market. They run on your device. Free.',
    launch: '/indicators',
    shown: {
      clip: 'indicators-wide',
      onPhones: 'right',
      label:
        'The indicator workshop in Pairlens: one number in a Python script changes, and a rainbow of averages on the Bitcoin chart opens and closes with it',
      caption: 'The real terminal: the indicator workshop.',
    },
    gives: {
      question: 'What can I build?',
      answer: 'Python indicators.',
      lead: 'Write indicators in Python with NumPy and pip packages. The chart updates as you type.',
    },
    cards: [
      {
        span: 7,
        hue: 'cyan',
        title: 'It redraws while you type',
        text: 'Change a number, and the line on the chart moves. A mistake is marked at the line where you made it.',
        tags: ['Python', 'NumPy', 'pip packages'],
      },
      {
        span: 5,
        hue: 'gold',
        title: 'Say it in words',
        text: 'Tell the assistant what you want to see. It writes the script, and you keep it.',
      },
      {
        span: 6,
        hue: 'magenta',
        title: 'It runs on your device',
        text: 'Your script never goes to a server. It works in a closed room of its own, away from your keys.',
      },
      {
        span: 6,
        hue: 'green',
        title: 'Give it away',
        text: 'Export an indicator as a plugin, one small file. A friend drops it on their Plugins page, and it is in their menu.',
      },
    ],
    off: 'Yes. Take it off if the indicators that come with the terminal are enough for you. Your scripts stay saved.',
    faq: [
      {
        question: 'Can I bring my Pine Script indicators?',
        answer:
          'Not directly, because Pine Script only runs on TradingView. The idea carries over well: paste the script to the assistant and ask for the same thing in Python.',
      },
      {
        question: 'Can an indicator place orders?',
        answer:
          'No. It gets prices and gives back lines. For rules that act on their own there are bots and workflows, with limits of their own.',
      },
    ],
    near: [
      'pairlens-core',
      'anthropic-inference',
      'pairlens-community',
      'local-inference',
    ],
  },
  'pairlens-community': {
    ask: 'How do other traders set up their screen?',
    lead: 'Have a look. Traders share their boards here, and one press puts one on your screen, panels and all. Change whatever you like: the copy is yours.',
    title: 'Trading layouts shared by other traders | Pairlens',
    description:
      'Browse trading boards that other traders share, open one with a single press and make it yours. Or show your own setup. Part of the free Pairlens terminal.',
    launch: '/workspace-store',
    shown: {
      clip: 'workspaces-wide',
      label:
        'Boards in Pairlens: a panel is dragged into a new column, and then five saved boards open one after the other',
      caption: 'The real terminal: one board after another, each a press away.',
    },
    gives: {
      question: 'What do I get?',
      answer: 'Shared trading layouts.',
    },
    cards: [
      {
        span: 7,
        hue: 'magenta',
        title: 'See it before you take it',
        text: 'Every board shows its own shape: which panels, how wide, and what kind of market it is for.',
      },
      {
        span: 5,
        hue: 'gold',
        title: 'Show yours',
        text: 'Built something good? Publish it under a name you choose.',
      },
      {
        span: 12,
        hue: 'cyan',
        title: 'Only the furniture moves',
        text: 'A shared board carries the panels and where they stand. It cannot carry keys, accounts, balances or orders, because those are not in it.',
      },
    ],
    off: 'Yes. Take it off and the store shows only the boards that we made.',
    faq: [
      {
        question: 'Do I need an account?',
        answer:
          'Not to use a board. To publish one you sign in with your email, so that there is somebody behind it.',
      },
    ],
    near: [
      'pairlens-core',
      'user-indicators',
      'pairlens-intelligence',
      'pairlens',
    ],
  },
}
