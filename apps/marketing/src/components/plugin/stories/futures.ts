// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The words that fit one futures exchange only. Every page says what leverage
// does to a position before it says how much there is.
import type { Named, Question } from '../page'

export interface FuturesStory {
  ask: string
  lead: string
  pair: string
  /** What the contracts are settled in. */
  settled: string
  practice?: string
  /** When its photos were taken, where that is not the day of the others. */
  taken?: string
  quirk: Named
  faq: ReadonlyArray<Question>
  near: ReadonlyArray<string>
}

export const FUTURES: Record<string, FuturesStory> = {
  'binance-futures-market-connector': {
    ask: 'What if I think Bitcoin goes down?',
    lead: 'With a perpetual contract you can be right about that too. Pairlens shows what the position costs to hold, and where it would be closed, before you open it.',
    pair: 'BTC-USDT-USDT',
    settled: 'USDT',
    practice:
      'Binance runs a futures testnet with pretend money. Learn what a liquidation feels like there, where it costs nothing.',
    quirk: {
      name: 'It feeds the liquidation map',
      text: 'Binance publishes forced closings as they happen. Pairlens paints three days of them behind the candles, so you see where others got caught.',
    },
    faq: [
      {
        question: 'Do I need another key for Binance Futures?',
        answer:
          'No. It uses the Binance key you already connected. Futures have to be allowed on that key, which is a box to tick on Binance.',
      },
      {
        question: 'Can I use Binance Futures in the United States?',
        answer:
          'No. Binance does not offer futures there, so Pairlens does not open it. In the European Economic Area Binance has no licence, so you can look at its futures and not trade them.',
      },
    ],
    near: [
      'binance-market-connector',
      'pairlens-cex-futures',
      'coinglass-liquidations',
      'okx-futures-market-connector',
    ],
  },
  'bybit-futures-market-connector': {
    ask: 'Who reports every single liquidation?',
    lead: 'Most exchanges publish a sample. Bybit publishes all of them, and Pairlens draws them on your chart, next to the price where yours would be.',
    pair: 'BTC-USDT-USDT',
    settled: 'USDT',
    practice:
      'Bybit runs a testnet with pretend money. Learn what a liquidation feels like there, where it costs nothing.',
    quirk: {
      name: 'Nothing left out',
      text: 'Binance reports one forced closing per coin and second. Bybit reports each one, so its side of the liquidation map is complete.',
    },
    faq: [
      {
        question: 'Do I need another key for Bybit Futures?',
        answer:
          'No. It uses the Bybit key you already connected, as long as contract trading is allowed on it.',
      },
      {
        question: 'Can I use Bybit Futures from Europe?',
        answer:
          'You see the prices and can practise on the testnet. For real money, no: accounts from the European Economic Area are with Bybit EU, which has coins and no futures. The United States gets neither.',
      },
    ],
    near: [
      'bybit-market-connector',
      'pairlens-cex-futures',
      'coinglass-liquidations',
      'binance-futures-market-connector',
    ],
  },
  'okx-futures-market-connector': {
    ask: 'Where do I practise with leverage?',
    lead: 'OKX gives you a demo account that trades like the real one. Make your first mistakes there, then switch the same chart to real money.',
    pair: 'ETH-USDT-USDT',
    settled: 'USDT or dollars',
    practice:
      'The demo account of OKX covers futures too. Open a position, watch the funding come and go, and get liquidated for free.',
    quirk: {
      name: 'One key, both sides',
      text: 'Buy a coin on OKX, short the same coin here, and collect the funding in between. Both legs sit in one terminal, on one account.',
    },
    faq: [
      {
        question: 'Do I need another key for OKX Futures?',
        answer:
          'No. The OKX key you already connected opens it, passphrase included.',
      },
      {
        question: 'Can I trade OKX Futures where I live?',
        answer:
          'Prices load everywhere. A European account trades the contracts settled in dollars, which OKX calls X-Perps, and not the ones in USDT. The United Kingdom, Brazil and South Korea get no futures from OKX, so there you can look and practise. Everywhere else OKX decides when the order arrives.',
      },
    ],
    near: [
      'okx-market-connector',
      'pairlens-cex-futures',
      'kraken-futures-market-connector',
      'coinglass-liquidations',
    ],
  },
  'kucoin-futures-market-connector': {
    ask: 'Where can I short a small coin?',
    lead: 'KuCoin has contracts on hundreds of coins the big exchanges skip. Pairlens ranks them by what they cost to hold, which on small coins is a lot.',
    pair: 'SOL-USDT-USDT',
    settled: 'USDT',
    practice:
      'Switch to paper and KuCoin checks every order without carrying it out. You find out if the key, the size and the price are right, and no position opens.',
    quirk: {
      name: 'Counted in contracts',
      text: 'One contract is a different amount for every coin: 0.001 BTC here, 1,000 of something else there. The ticket shows what your order is worth before it goes out.',
    },
    faq: [
      {
        question: 'Do I need another key for KuCoin Futures?',
        answer:
          'No. It uses the KuCoin key you already connected, passphrase included. Futures have to be allowed on that key.',
      },
      {
        question: 'Can I practise on KuCoin Futures?',
        answer:
          'Only that an order is right. KuCoin checks it and opens nothing, and it does that for its classic accounts. To see a position win or lose, practise on OKX, Binance, Bybit or Hyperliquid and come back.',
      },
      {
        question: 'Can I use KuCoin Futures in the United States?',
        answer:
          'No. KuCoin does not serve the United States, so Pairlens does not open it there. In the European Union it is sanctioned, so there you can look and not trade.',
      },
    ],
    near: [
      'kucoin-market-connector',
      'pairlens-cex-futures',
      'okx-futures-market-connector',
      'coinglass-liquidations',
    ],
  },
  'kraken-futures-market-connector': {
    ask: 'Which perps are settled in dollars?',
    lead: 'On most exchanges your profit arrives as USDT. On Kraken Futures the contract, the margin and the profit are counted in dollars.',
    pair: 'BTC-USD-USD',
    settled: 'US dollars',
    practice:
      'Switch to paper and Kraken checks every order without carrying it out. You find out if the key, the size and the price are right, and no position opens.',
    quirk: {
      name: 'Your normal Kraken key',
      text: 'One key is for your coins and your futures. Connect Kraken once and both are there, on the connection Kraken opened for that in 2026.',
    },
    faq: [
      {
        question: 'Why does my old Kraken Futures key not work any more?',
        answer:
          'Kraken Futures used to give out keys of its own, for a connection that Kraken switches off on 1 March 2027. Make a key at kraken.com, under Settings and API, let it use the WebSocket API, and connect it as Kraken.',
      },
      {
        question: 'Is the size in coins or in contracts?',
        answer:
          'In contracts, like on every futures exchange here. The ticket shows what your order is worth before it goes out.',
      },
    ],
    near: [
      'kraken-market-connector',
      'pairlens-cex-futures',
      'okx-futures-market-connector',
      'coinglass-liquidations',
    ],
  },
  'hyperliquid-market-connector': {
    ask: 'Can I trade perps from my own wallet?',
    lead: 'On Hyperliquid your account is a wallet address. Pairlens gets a key that can trade with it and cannot take money out of it.',
    pair: 'BTC-USDC-USDC',
    settled: 'USDC',
    practice:
      'Hyperliquid runs a test network with pretend money and prices of its own. It hands that money to addresses that have deposited on the real one before.',
    taken: '2026-12-29',
    quirk: {
      name: 'No fee on top',
      text: 'Hyperliquid lets an app add a fee of its own to your orders, and some do. Pairlens does not. You pay what Hyperliquid charges.',
    },
    faq: [
      {
        question: 'Do I give Pairlens the key of my wallet?',
        answer:
          'No. You make an API wallet on Hyperliquid and paste its key, next to the address of your account. It can place and cancel orders and cannot withdraw. Never paste the key of your main wallet or its recovery phrase, here or anywhere.',
      },
      {
        question: 'How long does the key last?',
        answer:
          'At most 180 days, which is a rule of Hyperliquid. After that your orders are refused, Pairlens says why, and you connect a new one.',
      },
      {
        question: 'Can I use Hyperliquid in the United States?',
        answer:
          'You can look at prices and charts, and close what is open. Pairlens does not open positions there, because the terms of Hyperliquid rule it out. They rule out Ontario in Canada too.',
      },
      {
        question: 'Is all of Hyperliquid in here?',
        answer:
          'The perpetuals it lists itself are. Its spot market is not, and neither are the contracts on stocks and gold that others run on it.',
      },
    ],
    near: [
      'pairlens-cex-futures',
      'bybit-futures-market-connector',
      'okx-futures-market-connector',
      'jupiter-dex-connector',
    ],
  },
}
