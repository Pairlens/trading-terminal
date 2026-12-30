// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The words that fit one exchange only. Everything countable is in the facts.
import type { Named, Question } from '../page'

export interface ExchangeStory {
  ask: string
  lead: string
  /** The pair its page in the terminal opens on, and the one in the photo. */
  pair: string
  /** Its money, in words: the heading over the currencies. */
  money: string
  /** What paper trading is there. Left out, there is none. */
  practice?: string
  /** The one thing that is only true here. */
  quirk: Named
  faq: ReadonlyArray<Question>
  near: ReadonlyArray<string>
}

export const EXCHANGES: Record<string, ExchangeStory> = {
  'okx-market-connector': {
    ask: 'Who has one exchange for Europe and another for the US?',
    lead: 'And one more for everybody else. Pairlens knows which OKX is yours, so the prices you see and the account you trade on always belong together.',
    pair: 'ETH-USDT',
    money: 'Dollars, euros or lira',
    practice:
      'OKX has a demo account with pretend money. Connect its key and your orders are matched like real ones.',
    quirk: {
      name: 'It knows where you live',
      text: 'OKX runs separate sites for Europe, for the US with Australia, and for the rest of the world. Pick your country once and Pairlens talks to the right one.',
    },
    faq: [
      {
        question: 'Why does OKX say my key is wrong?',
        answer:
          'Usually because the key was made on another OKX. A key from the European site does not work on the global one. The connect form lets you say which OKX the account is on, so you can set it even when you trade from somewhere else.',
      },
      {
        question: 'Does my OKX key expire?',
        answer:
          'OKX deletes a trading key that has no fixed IP address after 14 days without use. Pairlens counts those days next to the account, so it does not come as a surprise.',
      },
    ],
    near: [
      'okx-futures-market-connector',
      'binance-market-connector',
      'bitget-market-connector',
      'anthropic-inference',
    ],
  },
  'binance-market-connector': {
    ask: 'Where does BNB live?',
    lead: 'And most of the coins people talk about. Chart them, read the order book and trade your own Binance account from the same window as everything else you own.',
    pair: 'BNB-USDT',
    money: 'Dollars, lira and more',
    practice:
      'Binance runs a testnet with pretend money. Connect a testnet key and practise the whole trade, from the first click to the fill.',
    quirk: {
      name: 'In the US, it is Binance.US',
      text: 'Tell Pairlens you live there and it moves to the American exchange by itself, with the pairs that one lists.',
    },
    faq: [
      {
        question: 'Can I use one key for spot and futures?',
        answer:
          'Yes. Allow both when you make the key on Binance, connect it once, and the Binance Futures plugin uses it too.',
      },
      {
        question: 'Does it work with Binance.US?',
        answer:
          'Yes. If your country is the United States, prices and orders go to Binance.US, and you connect a key you made there. Binance Futures is not open to US customers.',
      },
      {
        question: 'Can I use Binance in Europe?',
        answer:
          'To look, yes: every chart and order book is there. Binance has no licence under the EU law for crypto and stopped taking new orders from the European Economic Area on 1 July 2026. With a country there set, Pairlens lets you sell what you still have and opens nothing new.',
      },
    ],
    near: [
      'binance-futures-market-connector',
      'okx-market-connector',
      'bsc-dex-connector',
      'openai-inference',
    ],
  },
  'coinbase-market-connector': {
    ask: 'Where do I already have an account?',
    lead: 'Keep it. Pairlens puts proper charts, a full order book and your own AI on top of the Coinbase account you opened years ago.',
    pair: 'ETH-USD',
    money: 'Dollars, euros or pounds',
    practice:
      'Switch to paper and Coinbase checks every order without carrying it out. You find out if the key, the size and the price are right, and nothing is bought.',
    quirk: {
      name: 'Real dollars, not only stablecoins',
      text: 'Most exchanges sell everything against USDT. Here you buy with the dollars, euros or pounds that came from your bank.',
    },
    faq: [
      {
        question: 'Does it work with the normal Coinbase account?',
        answer:
          'Yes. It is the same account and the same balance. You make the key in the Coinbase Developer Platform and Pairlens trades through Coinbase Advanced, which is where Coinbase keeps its order book.',
      },
      {
        question: 'What does a Coinbase key look like?',
        answer:
          'It is made at portal.cdp.coinbase.com, under Secret API keys. You get a name or number and a secret, which is one long line that ends in ==, or several lines from BEGIN to END. Both kinds work. Paste the secret whole.',
      },
    ],
    near: [
      'kraken-market-connector',
      'base-dex-connector',
      'alpaca-market-connector',
      'chatgpt-inference',
    ],
  },
  'kraken-market-connector': {
    ask: 'Where can I buy Bitcoin with dollars or euros?',
    lead: 'No stablecoin in between. Pairlens gives your Kraken account a chart you can draw on, the whole order book and an AI that reads both.',
    pair: 'BTC-USD',
    money: 'Dollars or euros, you choose',
    practice:
      'Switch to paper and Kraken checks every order without carrying it out. You find out if the key, the size and the price are right, and nothing is bought.',
    quirk: {
      name: 'One key, coins and futures',
      text: 'The key you make at Kraken opens both. Connect it once and Kraken’s perpetuals stand next to your coins, in one window.',
    },
    faq: [
      {
        question: 'Can I trade Kraken Futures too?',
        answer:
          'Yes, with the Kraken Futures plugin and the same key. It is in the box already, and there is nothing to connect a second time.',
      },
      {
        question: 'Which box do I tick when I make the key?',
        answer:
          'Allow the key to query funds, to query open and closed orders, to create, change and cancel orders, and to use the WebSocket API. Leave withdrawing off.',
      },
      {
        question: 'Can I trade on Kraken in the browser?',
        answer:
          'You can look at every chart and order book there. Kraken lets no web page into an account, so for your balance and your orders you need the desktop app.',
      },
    ],
    near: [
      'kraken-futures-market-connector',
      'coinbase-market-connector',
      'bitvavo-market-connector',
      'anthropic-inference',
    ],
  },
  'bybit-market-connector': {
    ask: 'Can one key do spot and futures?',
    lead: 'Connect your Bybit account once and both open up: the coins you hold and the contracts you trade around them, in one window.',
    pair: 'BTC-USDT',
    money: 'Paid in USDT or USDC',
    practice:
      'Bybit runs a testnet with pretend money. Connect a testnet key and practise the whole trade, from the first click to the fill.',
    quirk: {
      name: 'Europe has its own Bybit',
      text: 'If you live in the European Union, Pairlens talks to the European site, where your account is. Everybody else gets the global one.',
    },
    faq: [
      {
        question: 'Can I use Bybit in the United States?',
        answer:
          'No. Bybit does not serve the United States, so Pairlens does not open it there. Kraken, Coinbase and OKX do.',
      },
      {
        question: 'Do I connect Bybit Futures on its own?',
        answer:
          'No. The futures plugin uses the key you connected here, as long as you allowed contract trading when you made it.',
      },
    ],
    near: [
      'bybit-futures-market-connector',
      'okx-market-connector',
      'binance-market-connector',
      'pairlens-cex-futures',
    ],
  },
  'kucoin-market-connector': {
    ask: 'Who lists more than 800 coins?',
    lead: 'Most of them you have never heard of. Open two of them side by side, see who is really buying, and trade from your own KuCoin account.',
    pair: 'SOL-USDT',
    money: 'Mostly against USDT',
    practice:
      'Switch to paper and KuCoin checks every order without carrying it out. You find out if the key, the size and the price are right, and nothing is bought.',
    quirk: {
      name: 'Three words, not two',
      text: 'A KuCoin key comes with a passphrase that you make up yourself. KuCoin never shows it again, so write it down before you close the page.',
    },
    faq: [
      {
        question: 'Where do I find the KuCoin passphrase?',
        answer:
          'You chose it when you made the key. It is not your login password and not your trading password. If it is lost, delete the key on KuCoin and make a new one.',
      },
      {
        question: 'Can I use KuCoin in Europe?',
        answer:
          'To look, yes. The European Union put KuCoin on its sanctions list in December 2026, so with a country there set Pairlens takes no new account and no order that buys. What you already have can still be sold.',
      },
      {
        question: 'Can I use KuCoin in the United States?',
        answer:
          'No. KuCoin does not serve the United States, so Pairlens does not open it there.',
      },
    ],
    near: [
      'kucoin-futures-market-connector',
      'gate-market-connector',
      'mexc-market-connector',
      'deepseek-inference',
    ],
  },
  'bitget-market-connector': {
    ask: 'Who sells Apple next to Bitcoin?',
    lead: 'Bitget lists tokens that follow US stocks, thousands of them, and they trade like any coin. Chart both kinds here, day and night.',
    pair: 'XRP-USDT',
    money: 'Nearly everything in USDT',
    practice:
      'Bitget has a demo mode with pretend money. Connect a demo key and practise the whole trade, from the first click to the fill.',
    quirk: {
      name: 'RAAPL is Apple',
      text: 'The tokens that follow a stock start with an R: RAAPL, RTSLA, RNVDA. They are Bitget products, not shares. For the shares themselves, connect a broker.',
    },
    faq: [
      {
        question: 'Are the stocks on Bitget real shares?',
        answer:
          'No. They are tokens that Bitget issues to follow the price of a share. Read its terms before you buy one. If you want the share itself, the Alpaca plugin trades US stocks and ETFs through a broker.',
      },
      {
        question: 'What is the passphrase in the form?',
        answer:
          'The one you made up when you created the key on Bitget. It is not your login password.',
      },
      {
        question: 'Where can I trade on Bitget?',
        answer:
          'In most countries. Not in the European Economic Area, where Bitget EU is an exchange of its own, and not in the United States, Canada, Japan or Singapore. There Pairlens shows you the charts and says why it takes no orders.',
      },
    ],
    near: [
      'alpaca-market-connector',
      'okx-market-connector',
      'bybit-market-connector',
      'gemini-inference',
    ],
  },
  'gate-market-connector': {
    ask: 'Who has almost 2,000 coins?',
    lead: 'If it exists, it is probably listed here. Pairlens helps with the hard part: finding the few that move, and seeing how thin the book is before you buy.',
    pair: 'DOGE-USDT',
    money: 'Nearly everything in USDT',
    practice:
      'Gate runs a testnet with pretend money. Connect a testnet key and practise the whole trade, from the first click to the fill.',
    quirk: {
      name: 'Look before you leap',
      text: 'A small coin can have almost nobody on the other side. The order book and the depth chart show how far your order would push the price.',
    },
    faq: [
      {
        question: 'How do I find a coin among 2,000?',
        answer:
          'Press Ctrl K, or Cmd K on a Mac, and type its name or its ticker. The Movers panel ranks the biggest changes of the day with the volume behind them.',
      },
      {
        question: 'Does the plugin trade Gate futures?',
        answer:
          'No, spot only. For perpetual futures there are plugins for Binance, Bybit, OKX, KuCoin and Kraken.',
      },
      {
        question: 'Does it work with Gate EU or Gate US?',
        answer:
          'No. Those are exchanges of their own, for Europe and for the United States, with other pairs and other keys. This plugin connects to the one at gate.com. If you live where one of the other two is, it shows you the charts and takes no orders.',
      },
    ],
    near: [
      'mexc-market-connector',
      'kucoin-market-connector',
      'pairlens-memecoins',
      'groq-inference',
    ],
  },
  'cryptocom-market-connector': {
    ask: 'Where is CRO at home?',
    lead: 'You know the app on your phone. This is the exchange behind it, with the whole order book, real charts and an AI you can ask about them.',
    pair: 'CRO-USD',
    money: 'Dollars, or USDT',
    practice:
      'Crypto.com opens its sandbox only to companies it invites. To practise first, connect a demo key from another exchange, such as OKX, and trade the same coins there.',
    quirk: {
      name: 'The exchange, not the app',
      text: 'Crypto.com runs two things: the app with the card, and the Exchange with the order book. Your key comes from the Exchange.',
    },
    faq: [
      {
        question: 'Does it work with the Crypto.com app?',
        answer:
          'It works with the Crypto.com Exchange, which has its own balance. Move coins from the app to the Exchange first, then make the key in the settings of the Exchange.',
      },
      {
        question: 'What does my key need?',
        answer:
          'The permission to trade, and the IP address of your computer on its list. A new key may only read, and Crypto.com takes orders from no address you did not add.',
      },
      {
        question: 'Can I pay with dollars?',
        answer:
          'Yes. Most pairs on the Exchange are priced in dollars, and the rest mainly in USDT.',
      },
    ],
    near: [
      'coinbase-market-connector',
      'kraken-market-connector',
      'okx-market-connector',
      'xai-inference',
    ],
  },
  'mexc-market-connector': {
    ask: 'Where did that tiny coin get listed?',
    lead: 'Often here first, long before the big names. Chart it, see how much is really on offer, and trade it from your own MEXC account.',
    pair: 'SUI-USDT',
    money: 'USDT, and some USDC',
    practice:
      'Switch to paper and MEXC checks every order without carrying it out. You find out if the key, the size and the price are right, and nothing is bought.',
    quirk: {
      name: 'Watch the depth, not the tape',
      text: 'MEXC shares its prices and its whole order book, and that is what you get. The list of single trades stays empty for MEXC, so the depth chart takes its place.',
    },
    faq: [
      {
        question: 'Which countries can use MEXC in Pairlens?',
        answer:
          'To look at its prices, all of them. To trade, those where MEXC does business. That leaves out the United States, the United Kingdom, Canada, Japan and Singapore, and the European Economic Area, where it has no licence. Pairlens tells you when yours is one of them.',
      },
      {
        question: 'Can I set a stop-loss on MEXC?',
        answer:
          'Not as an order that waits at the exchange. Set a price alert, or let a bot sell for you while the terminal is open.',
      },
    ],
    near: [
      'gate-market-connector',
      'kucoin-market-connector',
      'memecoin-data-provider',
      'deepseek-inference',
    ],
  },
  'htx-market-connector': {
    ask: 'What is Huobi called now?',
    lead: 'It changed its name in September 2023, and your account came along. Everything you had on Huobi is here, with better charts on top.',
    pair: 'TRX-USDT',
    money: 'Nearly everything in USDT',
    practice:
      'HTX has Demo Trading with pretend money. Connect a demo key in the desktop app and practise the whole trade, from the first click to the fill.',
    quirk: {
      name: 'Your old key still counts',
      text: 'An API key made in the Huobi days is an HTX key. If it still works on the site, it works here.',
    },
    faq: [
      {
        question: 'Is HTX the same as Huobi?',
        answer:
          'Yes. Huobi renamed itself HTX in September 2023, for its tenth birthday. The accounts and the balances stayed where they were.',
      },
      {
        question: 'Can I practise on HTX first?',
        answer:
          'Yes, since November 2026. Switch to Demo Trading at HTX, make an API key there, and connect it as a paper account in the desktop app. It comes with pretend USDT, BTC and ETH.',
      },
      {
        question: 'Where can I trade on HTX?',
        answer:
          'Not in the European Union or the United Kingdom, which have both sanctioned it, and not in the United States, which its own terms leave out. The charts open there all the same, and Pairlens says why it takes no orders.',
      },
    ],
    near: [
      'okx-market-connector',
      'gate-market-connector',
      'bitget-market-connector',
      'openrouter-inference',
    ],
  },
  'bitfinex-market-connector': {
    ask: 'Who still remembers Bitcoin at 93 dollars?',
    lead: 'Bitfinex does. Its daily chart starts on 31 March 2013, and in Pairlens you can scroll all the way back to it.',
    pair: 'BTC-USD',
    money: 'Real dollars, or USDT',
    practice:
      'Bitfinex has paper trading with pretend money. Make a paper trading sub-account there, connect its key in the desktop app and practise the whole trade, from the first click to the fill.',
    quirk: {
      name: '13 years of candles',
      text: 'Every halving, every crash and every new high since 2013 on one chart. Test a strategy on all of it, not only on the last bull run.',
    },
    faq: [
      {
        question: 'How far back does the Bitcoin chart go?',
        answer:
          'To 31 March 2013, when one Bitcoin cost about 93 dollars. Keep dragging the chart to the right and Pairlens loads older candles as you go.',
      },
      {
        question: 'What does my key need?',
        answer:
          'Three permissions: to create and cancel orders, to see your balances, and to see your past trades. Leave withdrawals off. If one is missing, Pairlens tells you which.',
      },
      {
        question: 'Why can my browser not open Bitfinex?',
        answer:
          'Bitfinex does not answer requests that come from another web page. The desktop app talks to it directly, so it works there.',
      },
      {
        question: 'Where can I trade on Bitfinex?',
        answer:
          'Not in the United States, Canada, the United Kingdom or Japan, by its own terms, and not in the European Economic Area, where it has no licence. There Pairlens shows you the charts and takes no orders.',
      },
    ],
    near: [
      'kraken-market-connector',
      'coinbase-market-connector',
      'user-indicators',
      'local-inference',
    ],
  },
  'bitvavo-market-connector': {
    ask: 'Where do the Dutch buy Bitcoin?',
    lead: 'An exchange from Amsterdam where nearly everything is priced in euros. What you see on the chart is what leaves your bank account.',
    pair: 'BTC-EUR',
    money: 'Euros, all the way down',
    quirk: {
      name: 'No dollars in between',
      text: 'On most exchanges you change euros into a stablecoin first, and then buy. Here the coin itself has a price in euros.',
    },
    faq: [
      {
        question: 'Can I practise on Bitvavo first?',
        answer:
          'No, Bitvavo has no practice mode: every order is real. Practise somewhere with pretend money, like OKX, or start with a very small order.',
      },
      {
        question: 'Does it work without the desktop app?',
        answer:
          'Yes. Charts, your balances and your orders all work in a browser, a stop loss too.',
      },
      {
        question: 'What does my key need?',
        answer:
          'Two permissions: "View access" and "Trade digital assets". Leave withdrawals off. Bitvavo sends you an email when you make the key, and the key works once you have confirmed it there.',
      },
      {
        question: 'Who can use Bitvavo?',
        answer:
          'People in most of the European Economic Area. Everywhere else, the United States included, Pairlens shows you its charts and takes no orders.',
      },
    ],
    near: [
      'kraken-market-connector',
      'coinbase-market-connector',
      'okx-market-connector',
      'local-inference',
    ],
  },
  'upbit-market-connector': {
    ask: 'Who trades in Singapore, Jakarta and Bangkok?',
    lead: 'Upbit runs a separate exchange in each, with its own coins and its own money. Pairlens opens the one that belongs to your country.',
    pair: 'BTC-USDT',
    money: 'Local money, or USDT',
    practice:
      'Switch to paper and Upbit checks every order without carrying it out. You find out if the key, the size and the price are right, and nothing is bought.',
    quirk: {
      name: 'Not the one in Seoul',
      text: 'The Korean Upbit is a fourth exchange, for people who live in Korea. This plugin talks to Upbit in Singapore, Indonesia and Thailand.',
    },
    faq: [
      {
        question: 'Can I trade Korean won pairs?',
        answer:
          'No. Those are on the Korean Upbit, which only serves residents of Korea. This plugin works with Upbit Singapore, Upbit Indonesia and Upbit Thailand.',
      },
      {
        question: 'Which Upbit do I get outside those three countries?',
        answer:
          'The one in Indonesia, because it lists the most pairs. Its Bitcoin and USDT markets are also far busier than the ones in Singapore.',
      },
      {
        question: 'Can I trade on Upbit from Europe?',
        answer:
          'No. Upbit has no licence under the EU law for crypto. With a country there set you can look at its charts, and Pairlens says why it takes no orders.',
      },
      {
        question: 'Can I set a stop-loss on Upbit?',
        answer:
          'Not as an order that waits at the exchange. Set a price alert, or let a bot sell for you while the terminal is open.',
      },
    ],
    near: [
      'okx-market-connector',
      'kucoin-market-connector',
      'binance-market-connector',
      'gemini-inference',
    ],
  },
}
