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
          'No. Binance does not offer futures there, so Pairlens does not open it.',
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
          'Prices load, and orders go to the European Bybit, where your account is. Whether you may trade contracts there is up to Bybit and your country. It is closed to the United States.',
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
    settled: 'USDT',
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
          'Prices load everywhere. Whether you may trade perpetuals depends on which OKX your account belongs to, and OKX decides that when the order arrives.',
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
          'No, it has no practice mode. OKX, Binance, Bybit and Kraken do, so learn there and come back.',
      },
      {
        question: 'Can I use KuCoin Futures in the United States?',
        answer:
          'No. KuCoin does not serve the United States, so Pairlens does not open it there.',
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
      'Kraken runs a demo futures site with pretend money. Make a key there and learn what a liquidation feels like, where it costs nothing.',
    quirk: {
      name: 'A key of its own',
      text: 'Kraken Futures is a separate exchange. A key from the normal Kraken does not open it, so you make a second one on its own site.',
    },
    faq: [
      {
        question: 'Why does my Kraken key not work here?',
        answer:
          'Because Kraken issues the keys for futures separately. Make one on Kraken Futures and connect it as an account of its own. Your normal Kraken account stays connected next to it.',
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
}
