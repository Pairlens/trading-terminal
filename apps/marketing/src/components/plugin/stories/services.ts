// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The services behind the panels: a bridge, a node, and the people who watch
// every pool. Each does one thing, so each page is written on its own.
import { WINDOW, photo, taken, whereItRuns } from '../kinds/common'
import type { Written } from '../kinds/written'

const noKey = (name: string, who: string): Written['promises'] => ({
  question: 'Do I need a key?',
  answer: 'No API key needed.',
  on: 'orange',
  facts: [
    {
      name: 'Nothing to sign up for',
      text: `The plugin is on from the first time you open the terminal. ${name} asks for no account and no payment.`,
    },
    {
      name: 'Straight from your device',
      text: `Pairlens gets data directly from ${name} on your device.`,
    },
    { name: 'It only reads', text: who },
  ],
})

const POOL_MAP = photo(
  'pairlens-dex',
  'The on-chain home board in Pairlens: the chains, a map of the busiest pools and the figures of one',
  WINDOW,
  `The real terminal: the on-chain board, ${taken}.`,
)

export const SERVICES: Record<string, Written> = {
  'lifi-bridge-connector': {
    ask: 'How do I get my coins to another chain?',
    lead: 'LI.FI compares the bridges for you, and Pairlens shows what will really arrive on the other side. One ticket, six chains, and you never leave your chart.',
    title: 'LI.FI bridge in a trading terminal | Pairlens',
    description:
      'Move coins between Ethereum, Base, Arbitrum, BNB Chain, Polygon and Solana from your own wallet. See the fee, the gas and what arrives before you sign.',
    launch: '/dex/ethereum/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2-USDC',
    shown: photo(
      'lifi',
      'The cross-chain board in Pairlens: a token priced on every chain, its chart and the bridge ticket',
      WINDOW,
      `The real terminal: the cross-chain board, ${taken}.`,
    ),
    gives: {
      question: 'Which chains can I move between?',
      answer: 'Bridge across six chains.',
      lead: 'Ethereum, Base, Arbitrum, BNB Chain, Polygon and Solana, in any direction. You sign once with the wallet you already added.',
      cards: [
        {
          span: 7,
          hue: 'cyan',
          title: 'What arrives, not what leaves',
          text: 'The ticket leads with the least you will get on the other side. The fee of the bridge and the gas are lines of their own, so nothing hides in the rate.',
          tags: ['Bridge fee', 'Gas', 'Time to land', 'Guaranteed minimum'],
        },
        {
          span: 5,
          hue: 'gold',
          title: 'Is it worth moving at all?',
          text: 'The chain ladder prices one token on every chain with the gas already taken off. Sometimes the best trade is to stay where you are.',
        },
        {
          span: 4,
          hue: 'green',
          title: 'Asked again when you sign',
          text: 'A quote gets old in seconds. If the new one is worse than what you agreed to, Pairlens stops and shows you.',
        },
        {
          span: 4,
          hue: 'orange',
          title: 'Where is my money now?',
          text: 'In flight follows each transfer from the first chain to the second. Close the terminal, and it is still there when you come back.',
        },
        {
          span: 4,
          hue: 'iris',
          title: 'A dry run for Solana',
          text: 'Every transfer out of Solana is tried against the chain first. Only if that works does Pairlens ask for your key.',
        },
      ],
    },
    faq: [
      {
        question: 'What is a bridge?',
        answer:
          'Chains cannot send coins to each other. A bridge takes your coins on one chain and gives you the same amount, minus its fee, on another. LI.FI is a service that knows many bridges and picks the best one for your amount.',
      },
      {
        question: 'What can go wrong?',
        answer:
          'Bridges hold a lot of money and have been hacked before. Your coins are only on the way for minutes, but send a small amount first, and never more than you could lose.',
      },
      {
        question: 'Does Pairlens add a fee?',
        answer:
          'No. The bridge takes its fee, the network takes its gas, and both are on the ticket. Pairlens adds nothing.',
      },
      whereItRuns('LI.FI'),
    ],
    near: [
      'ethereum-dex-connector',
      'jupiter-dex-connector',
      'base-dex-connector',
      'pairlens-dex',
    ],
  },
  'geckoterminal-data-provider': {
    ask: 'Where do the on-chain charts come from?',
    lead: 'From GeckoTerminal, which watches the pools on every chain that Pairlens trades. This plugin turns its data into candles, live trades and a map of what is moving.',
    title: 'GeckoTerminal charts in a free terminal | Pairlens',
    description:
      'Live charts, trades and stats for on-chain pools on Solana, Ethereum, Base, Arbitrum, BNB Chain and Polygon, from GeckoTerminal. No key, no account.',
    launch: '/?section=dex',
    shown: POOL_MAP,
    gives: {
      question: 'What does it show me?',
      answer: 'Live pool data.',
      lead: 'GeckoTerminal tracks swaps in liquidity pools and turns them into price charts and trade histories.',
      cards: [
        {
          span: 7,
          hue: 'cyan',
          title: 'Candles for coins without an exchange',
          text: 'Pick a token, and its busiest pool becomes a real chart, with your indicators, your drawings and your alerts on it.',
        },
        {
          span: 5,
          hue: 'magenta',
          title: 'Which pool is busy today?',
          text: 'The pool map draws the pools of a chain by how much traded in them, and colours them by the day.',
        },
        {
          span: 6,
          hue: 'gold',
          title: 'Every swap',
          text: 'The tape lists each trade in the pool, how big it was and which wallet made it.',
        },
        {
          span: 6,
          hue: 'green',
          title: 'The figures that decide a size',
          text: 'How much money is in the pool, how much traded today and what the pool charges.',
        },
      ],
    },
    promises: noKey(
      'GeckoTerminal',
      'The plugin has no way to touch a wallet or send a trade. It asks for prices and nothing else.',
    ),
    faq: [
      {
        question: 'Why is an on-chain chart sometimes slow to appear?',
        answer:
          'GeckoTerminal allows a limited number of questions a minute from one address. Pairlens waits its turn instead of giving up. In the desktop app, DexPaprika helps out when that happens.',
      },
      {
        question: 'Why does a new coin have no chart here?',
        answer:
          'A coin that is still on its launchpad has no pool yet, so there is nothing for GeckoTerminal to watch. For coins on Solana the chart comes from Jupiter instead, from the first trade on.',
      },
      whereItRuns('GeckoTerminal'),
    ],
    near: [
      'dexscreener-data-provider',
      'dexpaprika-data-provider',
      'jupiter-dex-connector',
      'pairlens-dex',
    ],
  },
  'dexscreener-data-provider': {
    ask: 'How deep is this pool?',
    lead: 'DexScreener knows what lies on each side of it. That number tells you if you can get out again, so Pairlens puts it next to the chart.',
    title: 'DexScreener pool reserves in Pairlens',
    description:
      'See both sides of an on-chain pool, its liquidity and its fee next to the chart, with data from DexScreener. Free, no key, no account needed.',
    launch: '/dex/base/0x940181a94A35A4569E4529A3CDfB74e38FD98631-USDC',
    shown: photo(
      'pool-stats',
      'Pool stats in Pairlens: the money on both sides of a pool, its volume, its fee and the price impact at three sizes',
      [2100, 512],
      `The real terminal: a pool on Base, ${taken}.`,
    ),
    gives: {
      question: 'What does it add?',
      answer: 'Pool reserves.',
      lead: 'See how much of each token a pool holds and how those reserves change as people trade.',
      cards: [
        {
          span: 7,
          hue: 'cyan',
          title: 'How much is on each side',
          text: 'Pool stats lists both reserves in coins and in dollars. A big number on one side and almost nothing on the other is a warning.',
        },
        {
          span: 5,
          hue: 'gold',
          title: 'It fills the gaps',
          text: 'Most pool data comes from GeckoTerminal. DexScreener only adds what is missing, for the same pool, and never overwrites a figure.',
        },
        {
          span: 12,
          hue: 'magenta',
          title: 'Which chain does this coin really live on?',
          text: 'Many big memecoins exist on several chains, and most of the copies are empty. Pairlens asks DexScreener where the money is before it opens a chart.',
        },
      ],
    },
    promises: noKey(
      'DexScreener',
      'It reads public pool figures. It cannot see your wallet, and it cannot trade.',
    ),
    faq: [
      {
        question: 'Can I see DexScreener charts in Pairlens?',
        answer:
          'No. DexScreener publishes figures about pools but no candles. The charts of on-chain coins come from GeckoTerminal and Jupiter.',
      },
      {
        question: 'What is a pool reserve?',
        answer:
          'The coins that people have put into a pool so that others can trade against them. The bigger both sides are, the less your own trade moves the price.',
      },
      whereItRuns('DexScreener'),
    ],
    near: [
      'geckoterminal-data-provider',
      'dexpaprika-data-provider',
      'pairlens-memecoins',
      'pairlens-dex',
    ],
  },
  'dexpaprika-data-provider': {
    ask: 'What if GeckoTerminal is busy?',
    lead: 'Then DexPaprika answers. It knows the same pools, and it steps in without you noticing, so an on-chain chart does not go blank because one service had a bad minute.',
    title: 'DexPaprika backup for on-chain charts | Pairlens',
    description:
      'DexPaprika is the second source for on-chain charts, trades and pool stats in the Pairlens desktop app. No key, no account, and nothing to set up.',
    shown: POOL_MAP,
    gives: {
      question: 'What if a price feed fails?',
      answer: 'Backup price data.',
      lead: 'Pairlens checks DexPaprika when the primary source for a pool stops responding.',
      cards: [
        {
          span: 7,
          hue: 'cyan',
          title: 'A second pair of eyes',
          text: 'Charts, trades and pool figures for the six chains Pairlens trades, from a company that has nothing to do with the first one.',
        },
        {
          span: 5,
          hue: 'gold',
          title: 'You choose the order',
          text: 'Prefer DexPaprika? Under Plugins you can pick which one answers first, for each kind of data.',
        },
      ],
    },
    promises: noKey(
      'DexPaprika',
      'It reads public pool data. It cannot see your wallet, and it cannot trade.',
    ),
    faq: [whereItRuns('DexPaprika', { desktopOnly: true })],
    near: [
      'geckoterminal-data-provider',
      'dexscreener-data-provider',
      'ethereum-dex-connector',
      'pairlens-dex',
    ],
  },
  'helius-rpc-provider': {
    ask: 'My Solana balance will not load. Who can help?',
    lead: 'Helius can. Everything on Solana goes through a node, and the free public one is crowded. Give Pairlens a Helius key, and your balances and swaps take the fast lane.',
    title: 'Helius RPC for Solana trading | Pairlens',
    description:
      'Use your own Helius key as the Solana node in Pairlens. Balances load and swaps are sent on time, and without a key the public node still works.',
    launch: '/plugins?manage=helius-rpc-provider',
    shown: photo(
      'helius',
      'The page of the Helius plugin in the terminal, with a field for your API key',
      WINDOW,
      'The real terminal: where the key goes.',
    ),
    gives: {
      question: 'How does Helius help?',
      answer: 'A Solana connection.',
      lead: 'Jupiter finds the price for a swap. Helius reads your wallet balance and sends the transaction to Solana.',
      cards: [
        {
          span: 7,
          hue: 'cyan',
          title: 'Route swaps through Helius',
          text: 'Use your Helius connection when the public Solana node is busy.',
        },
        {
          span: 5,
          hue: 'green',
          title: 'Balances that load',
          text: 'Your coins, your pool positions on Orca and Raydium, and the fees waiting in them.',
        },
      ],
    },
    steps: {
      question: 'How do I set it up?',
      answer: 'Add a Helius key.',
      steps: [
        {
          title: 'Make a key at Helius',
          text: 'Open a free account and copy the API key from its dashboard. The free plan answers ten requests a second, plenty for one trader.',
        },
        {
          title: 'Paste it in Plugins',
          text: 'Open Helius under Plugins and paste the key. It stays on your device.',
        },
        {
          title: 'That is it',
          text: 'Everything on Solana uses it from now on. Take the key out, and Pairlens goes back to the public node.',
        },
      ],
      guide: {
        label: 'Read about trading on chain',
        href: '/docs/dex-trading',
      },
    },
    faq: [
      {
        question: 'Do I need Helius to trade on Solana?',
        answer:
          'No. Without a key Pairlens uses the public Solana node. That is fine for looking around and unreliable when the chain is busy.',
      },
      {
        question: 'Does Helius see my private key?',
        answer:
          'No. Your device signs the transaction, and Helius only gets the signed result to pass on. It can see the address of your wallet, like any node can.',
      },
      whereItRuns('Helius'),
    ],
    near: [
      'jupiter-dex-connector',
      'pairlens-memecoins',
      'memecoin-data-provider',
      'lifi-bridge-connector',
    ],
  },
  'coinglass-liquidations': {
    ask: 'Who just got liquidated?',
    lead: 'Coinglass collects the forced sales of the exchanges that keep quiet about theirs. If you pay for Coinglass already, its data lands on the liquidation map in your terminal.',
    title: 'Coinglass liquidations in your terminal | Pairlens',
    description:
      'Bring your own Coinglass key and see liquidations from more futures exchanges on the Pairlens liquidation map, behind the price and next to your own.',
    gives: {
      question: 'What does it add?',
      answer: 'More liquidation data.',
      lead: 'Pairlens already maps liquidations on Binance and Bybit for the last 72 hours, for free. Coinglass fills in the others.',
      cards: [
        {
          span: 7,
          hue: 'orange',
          title: 'See where it hurt',
          text: 'The liquidation map paints forced sales behind the candles, by price and by hour. Your own liquidation price is drawn on top.',
        },
        {
          span: 5,
          hue: 'gold',
          title: 'Skip the small fish',
          text: 'Set the smallest liquidation you want to see. It starts at $1,000.',
        },
      ],
    },
    steps: {
      question: 'How do I set it up?',
      answer: 'Add a Coinglass key.',
      steps: [
        {
          title: 'Have the right plan',
          text: 'Coinglass gives out single liquidations from its Standard plan on. That is a paid plan, and you pay Coinglass, not us.',
        },
        {
          title: 'Paste the key in Plugins',
          text: 'Open Coinglass under Plugins in the desktop app. The key goes into the keychain of your computer.',
        },
        {
          title: 'Open the Risk board',
          text: 'The liquidation map fills in for the exchanges Coinglass covers.',
        },
      ],
      guide: { label: 'Read about perps', href: '/docs/cex-futures' },
    },
    faq: [
      {
        question: 'What is a liquidation?',
        answer:
          'When a trade with borrowed money goes too far the wrong way, the exchange closes it by force. Many of them at once can push the price further, which is why traders watch for them.',
      },
      {
        question: 'Do I need Coinglass to see liquidations?',
        answer:
          'No. Binance and Bybit are on the map without any key. Coinglass is for people who already pay for it and want the rest.',
      },
      whereItRuns('Coinglass', { desktopOnly: true }),
    ],
    near: [
      'pairlens-cex-futures',
      'binance-futures-market-connector',
      'okx-futures-market-connector',
      'pairlens-intelligence',
    ],
  },
  'deribit-options-provider': {
    ask: 'How far can Bitcoin go by Friday?',
    lead: 'Traders put money on that question every day, with options. This plugin reads their prices on Deribit, the biggest market for them, and turns them into one number: how far, up or down.',
    title: 'Expected move of BTC, ETH and SOL from options | Pairlens',
    description:
      'See how far options expect BTC, ETH, SOL and four more coins to move by the end of the week, and which side people pay to be covered on. Free, no key.',
    gives: {
      question: 'What does it add?',
      answer: 'The Expected move panel.',
      lead: 'It draws the range after the last price, for this week, this month or the next quarter.',
      cards: [
        {
          span: 7,
          hue: 'orange',
          title: 'A distance, not a direction',
          text: 'Two times out of three the price should stay inside the range. It says how far, never which way, so your stop and your target can be somewhere realistic.',
        },
        {
          span: 5,
          hue: 'gold',
          title: 'Who is paying for cover',
          text: 'Puts for every call, the price that hurts buyers most, and for BTC and ETH the fear gauge.',
        },
      ],
    },
    steps: {
      question: 'How do I set it up?',
      answer: 'You do not.',
      steps: [
        {
          title: 'Open a coin with options',
          text: 'BTC, ETH, SOL, XRP, HYPE, TRX or AVAX, on any exchange, spot or futures.',
        },
        {
          title: 'Add the panel',
          text: 'Press Panels, search for Expected move and drag it where you want it.',
        },
        {
          title: 'Pick a day',
          text: 'It starts a few days ahead. Press a later day and the range grows.',
        },
      ],
      guide: { label: 'Read about perps', href: '/docs/cex-futures' },
    },
    faq: [
      {
        question: 'Can I trade options with it?',
        answer:
          'No. It only reads prices. Pairlens uses them to say something about the coin you are looking at.',
      },
      {
        question: 'Do I need a Deribit account?',
        answer:
          'No account and no key. The prices are public, and they go from Deribit to your device without passing through us.',
      },
      {
        question: 'Why is my coin missing?',
        answer:
          'Deribit has options on seven coins. On the others nobody trades enough of them to read anything, and the panel says so.',
      },
      whereItRuns('Deribit Options'),
    ],
    near: [
      'pairlens-cex-futures',
      'coinglass-liquidations',
      'binance-futures-market-connector',
      'okx-futures-market-connector',
    ],
  },
  'memecoin-data-provider': {
    ask: 'What launched a minute ago?',
    lead: 'This plugin asks the launchpads all day, so you can watch new coins appear, climb and break out. No key, no account, and no server of ours in between.',
    title: 'Live memecoin launches, free and without a key | Pairlens',
    description:
      'Watch new memecoins launch on Solana, see how close each one is to graduating, and find the survivors. Live, free, no key and no account needed.',
    launch: '/?section=memecoin',
    shown: photo(
      'pairlens-memecoins',
      'The memecoin board in Pairlens: new, graduating, graduated and legendary coins in four columns',
      WINDOW,
      `The real terminal: the memecoin board, ${taken}.`,
    ),
    gives: {
      question: 'What does it bring in?',
      answer: 'Track new memecoins.',
      lead: 'Follow new coins from launch to their first liquidity pool. Four columns group them by stage.',
      cards: [
        {
          span: 3,
          hue: 'magenta',
          title: 'New',
          text: 'Made in the last few hours, with the first buyers and sellers.',
        },
        {
          span: 3,
          hue: 'gold',
          title: 'Graduating',
          text: 'Still on the curve, the closest to the finish line first.',
        },
        {
          span: 3,
          hue: 'green',
          title: 'Graduated',
          text: 'Made it to a real pool, where anyone can trade it.',
        },
        {
          span: 3,
          hue: 'cyan',
          title: 'Legendary',
          text: 'The big ones that lived, on whichever chain they are at home.',
        },
        {
          span: 7,
          hue: 'orange',
          title: 'How far along is it, really?',
          text: 'A curve is not a straight line, so market cap alone gives the wrong answer. When the launchpad does not say, Pairlens works the curve backwards and marks the number with a ~.',
        },
        {
          span: 5,
          hue: 'iris',
          title: 'The right coin, not its namesake',
          text: 'Ten coins can have one name. Pairlens looks up the real contract and opens the chain where the money is.',
        },
      ],
    },
    promises: noKey(
      'the source',
      'The data comes from Jupiter and CoinGecko. The plugin cannot see your wallet, and it cannot trade.',
    ),
    faq: [
      {
        question: 'What does graduating mean?',
        answer:
          'A launchpad sells a new coin along a curve that gets more expensive with every buy. When the curve is sold out, the money moves into a normal pool and the coin has graduated. Most coins never do.',
      },
      {
        question: 'Will I make money with memecoins?',
        answer:
          'Most people do not. Almost every new coin goes to zero, many within an hour. Only play with money you would also spend on a night out.',
      },
      {
        question: 'Do you check the coins?',
        answer:
          'No. The list shows what the public sources report, names included, and a coin in it is not a tip. The Token safety panel shows who can still print more of it and how much the biggest holders own.',
      },
    ],
    near: [
      'pairlens-memecoins',
      'jupiter-dex-connector',
      'helius-rpc-provider',
      'dexscreener-data-provider',
    ],
  },
  'coingecko-nft-provider': {
    ask: 'What does the cheapest one cost?',
    lead: 'CoinGecko knows the floor price of thousands of NFT collections, and tells it to anyone who asks. No key and no wallet, so you can look around before you connect anything.',
    title: 'NFT floor prices from CoinGecko, no key | Pairlens',
    description:
      'Floor price, volume, supply and holders of NFT collections from CoinGecko, inside a free trading terminal. No key, no wallet and no account needed.',
    launch: '/?section=nft',
    gives: {
      question: 'What does it tell me?',
      answer: 'NFT collection stats.',
      lead: 'Check the floor price, volume, supply and holder count. Open the OpenSea plugin to see listings and offers.',
      cards: [
        {
          span: 3,
          hue: 'gold',
          title: 'Floor',
          text: 'What the cheapest item costs right now.',
        },
        {
          span: 3,
          hue: 'magenta',
          title: 'Volume',
          text: 'How much changed hands in a day.',
        },
        {
          span: 3,
          hue: 'cyan',
          title: 'Supply',
          text: 'How many items there are.',
        },
        {
          span: 3,
          hue: 'green',
          title: 'Holders',
          text: 'How many people own at least one.',
        },
        {
          span: 12,
          hue: 'orange',
          title: 'It steps in when OpenSea cannot answer',
          text: 'Pairlens asks OpenSea first. If that fails, the collection still has a floor price on your screen, and the panel says where it came from.',
          photo: photo(
            'collection',
            'The collection panel in Pairlens: the floor of Pudgy Penguins in ETH, its volume, supply and holders',
            [840, 763],
          ),
        },
      ],
    },
    promises: noKey(
      'CoinGecko',
      'It reads public figures. It cannot see your wallet, and it cannot buy or sell.',
    ),
    faq: [
      {
        question: 'What is a floor price?',
        answer:
          'The lowest price that anyone asks for an item of a collection. It is what you would pay to get in, and not what you would get when you sell.',
      },
      {
        question: 'Can I buy an NFT with this plugin?',
        answer:
          'No, it only shows prices. The OpenSea plugin buys, lists and makes offers with your own wallet.',
      },
      whereItRuns('CoinGecko NFT'),
    ],
    near: [
      'opensea-nft-connector',
      'pairlens-nfts',
      'ethereum-dex-connector',
      'geckoterminal-data-provider',
    ],
  },
}
