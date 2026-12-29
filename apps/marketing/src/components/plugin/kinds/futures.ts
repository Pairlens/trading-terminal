// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The six exchanges with perpetual futures.
import { PAIRS } from '../../plugins/facts'
import { FUTURES } from '../stories/futures'
import { apiWallet, noFee, oneKey, onlyThem } from './account'
import {
  WINDOW,
  capital,
  count,
  day,
  factsOf,
  maker,
  notTheirs,
  photo,
  taken,
  timeframe,
  whereItRuns,
} from './common'
import { venueOf } from './exchange'
import type { Card, Drawn } from '../page'
import type { Kin } from './common'

/** These two do not answer the machine the photos were taken on, so their pages
 * open on the real connect window. */
const CONNECTING: Record<string, string> = {
  'binance-futures': 'Binance',
  'bybit-futures': 'ByBit',
}

export function futures({ plugin, family, slug }: Kin): Drawn {
  const { id, name, desktopOnly = false } = plugin
  const { ask, lead, pair, settled, practice, quirk, faq, near } = FUTURES[id]
  const shot = FUTURES[id].taken
  const { timeframes = [], leverage, key } = factsOf(id)
  const venue = venueOf(id)
  const { pairs } = PAIRS.venues[venue]
  const connecting = CONNECTING[slug]

  const cards: Array<Card> = [
    {
      span: 7,
      hue: 'gold',
      title:
        leverage && leverage >= 100 && !desktopOnly
          ? `Up to ${leverage}x. Use less.`
          : 'Leverage, with the brakes on',
      text: 'Set limits on position size, daily losses and trades per day. Choose when Pairlens should block new orders.',
      tags: [
        'Largest position',
        'Loss per day',
        'Trades per day',
        'Kill switch',
      ],
    },
    connecting
      ? {
          span: 5,
          hue: 'magenta',
          title: 'What does it cost to hold?',
          text: 'Every few hours one side pays the other. The funding belt counts down to the next payment and says what yours will be.',
        }
      : {
          span: 5,
          hue: 'magenta',
          title: 'Who is buying, who is selling',
          text: 'The live order book, and every trade as it happens.',
          photo: photo(
            `${slug}-book`,
            `The order book of ${pair} on ${name}`,
            [840, 747],
          ),
        },
    {
      span: 4,
      hue: 'green',
      title: `${capital(timeframe(timeframes[0]))} to ${timeframe(timeframes.at(-1) ?? '')}`,
      text: 'The candles you can choose from.',
      tags: timeframes,
    },
    {
      span: 4,
      hue: 'iris',
      title: 'A way out, set early',
      text: `Market, limit, stop-loss and take-profit, and orders that can only make a position smaller. Stops wait at the exchange, so they work while your computer is off.`,
    },
    practice
      ? { span: 4, hue: 'cyan', title: 'Practise first', text: practice }
      : {
          span: 4,
          hue: 'cyan',
          title: 'Real money only',
          text: `${name} has no practice mode, so every contract counts. The other five futures exchanges here let you practise first.`,
        },
    { span: 5, hue: 'gold', title: quirk.name, text: quirk.text },
    {
      span: 7,
      hue: 'green',
      title: 'All your perps on one board',
      text: 'The funding matrix puts every contract on every exchange you connect in one grid. Click a rate and its chart opens.',
      photo: photo(
        'funding-matrix',
        'The funding matrix: what holding each perpetual costs on every exchange',
        [1200, 698],
      ),
    },
  ]

  return {
    id,
    slug,
    name,
    logo: plugin.logo,
    kind: family.kind,
    on: 'orange',
    desktopOnly,
    launch: `/perp/${venue}/${pair}`,
    ask,
    lead,
    title: `${name} terminal: perps, funding and risk | Pairlens`,
    description: `Trade ${name} from a free terminal: ${count(pairs)} perps, live charts, funding rates${practice ? ', paper trading' : ''} and risk limits that hold. Your API key stays with you.`,
    shown: connecting
      ? photo(
          connecting === 'ByBit' ? 'bybit' : 'binance-connect',
          `The connect window in Pairlens: Connect ${connecting}, paper or live`,
          WINDOW,
          `The real terminal: connecting a ${connecting} account.`,
        )
      : photo(
          slug,
          `${pair} on ${name} in Pairlens: the chart, the order book and the trades`,
          WINDOW,
          `The real terminal: ${pair.split('-').slice(0, 2).join('-')} on ${name}, ${shot ? day(shot) : taken}.`,
        ),
    gives: {
      question: `What can I trade on ${name}?`,
      answer: `${count(pairs)} perpetuals.`,
      lead: `Perpetual contracts, settled in ${settled}, counted on ${day(PAIRS.day)}. They follow the price of a coin without you owning it, and you can lose everything you put in.`,
      cards,
    },
    steps: (id === 'hyperliquid-market-connector' ? apiWallet : oneKey)({
      id,
      name: name.replace(key?.of ? ' Futures' : '', ''),
      practice: Boolean(practice),
      permission: 'read your account and trade futures',
      photo: connecting
        ? photo(
            `${connecting.toLowerCase()}-form`,
            `Where the ${connecting} key goes: a name, the key and its secret`,
            [1290, 962],
          )
        : photo(
            `${slug}-key`,
            `The order ticket before an account is connected: Connect your ${name} account to trade`,
            [840, 1092],
          ),
      guide: { label: 'Read about perps first', href: '/docs/cex-futures' },
    }),
    promises: onlyThem(name, 'green'),
    maker: maker(id),
    faq: [
      ...faq,
      {
        question: 'What is a perpetual?',
        answer:
          'A contract that follows the price of a coin and never ends. You can bet on the price going down as well as up, and you can borrow to make the bet bigger. If the price goes far enough against you, the exchange closes the position and your money in it is gone.',
      },
      noFee(name),
      whereItRuns(name, desktopOnly),
      notTheirs(name),
    ],
    near,
  }
}
