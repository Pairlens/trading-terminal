// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The 14 crypto exchanges.
import { PAIRS } from '../../plugins/facts'
import { FAMILIES } from '../../plugins/catalog'
import { EXCHANGES } from '../stories/exchanges'
import { noFee, oneKey, onlyThem } from './account'
import {
  BOOK,
  LADDER,
  TICKET,
  WINDOW,
  capital,
  count,
  day,
  factsOf,
  maker,
  notTheirs,
  photo,
  spelled,
  taken,
  timeframe,
  whereItRuns,
} from './common'
import type { Card, Drawn, Gives, Question } from '../page'
import type { Kin } from './common'

/** Its id at the terminal: "kraken-market-connector" -> "kraken". */
export const venueOf = (id: string) => id.replace('-market-connector', '')

const PRACTISING = FAMILIES.exchanges.plugins.filter(
  ({ id }) => factsOf(id).key?.paper,
).length

/** It does not answer the machine the photos were taken on, so its page opens on
 * the real connect window and its cards go without a close-up. */
const HIDDEN = 'bybit'

/** Three exchanges under one name, so there is no single number. */
const UPBIT = PAIRS.venues.upbit.sites

function money(
  id: string,
  words: string,
): Pick<Gives, 'answer' | 'lead'> & Card {
  const { pairs, quotes } = PAIRS.venues[venueOf(id)]
  const base = { span: 7, hue: 'cyan' as const, title: words }
  if (UPBIT && venueOf(id) === 'upbit') {
    return {
      ...base,
      answer: 'Pairs vary by country.',
      lead: 'Upbit lists different trading pairs in Singapore, Indonesia and Thailand.',
      text: 'You pay in Singapore dollars, rupiah or baht, or in USDT and Bitcoin.',
      tags: Object.entries(UPBIT).map(
        ([place, amount]) => `${place} ${count(amount)} pairs`,
      ),
    }
  }
  return {
    ...base,
    answer: `${count(pairs)} trading pairs.`,
    lead: `Counted on ${day(PAIRS.day)}. New ones appear in the terminal by themselves.`,
    tags: Object.entries(quotes).map(
      ([quote, amount]) => `${quote} ${count(amount)}`,
    ),
  }
}

export function exchange({ plugin, family, slug }: Kin): Drawn {
  const { id, name, desktopOnly = false } = plugin
  const {
    ask,
    lead,
    pair,
    money: words,
    practice,
    quirk,
    faq,
    near,
  } = EXCHANGES[id]
  const { timeframes = [], stops, can } = factsOf(id)
  const { answer, lead: counted, ...currencies } = money(id, words)
  const tape = can.includes('market-data:trades')
  const seen = slug !== HIDDEN

  const cards: Array<Card> = [
    currencies,
    {
      span: 5,
      hue: 'magenta',
      title: 'Who is buying, who is selling',
      text: tape
        ? 'The live order book, and every trade as it happens.'
        : 'The live order book, level by level.',
      photo: seen
        ? photo(`${slug}-book`, `The order book of ${pair} on ${name}`, BOOK)
        : undefined,
    },
    {
      span: 4,
      hue: 'green',
      title: `${capital(timeframe(timeframes[0]))} to ${timeframe(timeframes.at(-1) ?? '')}`,
      text: 'The candles you can choose from.',
      tags: timeframes,
    },
    stops
      ? {
          span: 4,
          hue: 'orange',
          title: 'Stops that stay awake',
          text: `Market, limit, stop-loss and take-profit. A stop waits at ${name}, so it works while your computer is off.`,
        }
      : {
          span: 4,
          hue: 'orange',
          title: 'Market and limit orders',
          text: `${name} takes no stop orders from outside its own site. A price alert can tell you when it is time.`,
        },
    practice
      ? { span: 4, hue: 'iris', title: 'Practise first', text: practice }
      : {
          span: 4,
          hue: 'iris',
          title: 'Real money only',
          text: `${name} has no practice mode, so every order counts. ${capital(spelled(PRACTISING))} other exchanges here let you practise first.`,
        },
    { span: 5, hue: 'gold', title: quirk.name, text: quirk.text },
    {
      span: 7,
      hue: 'cyan',
      title: 'Cheaper somewhere else?',
      text: `The venue ladder lines up a pair on every exchange that lists it, with the cheapest on top.`,
      photo: seen
        ? photo(
            `${slug}-ladder`,
            `The venue ladder: ${pair} on several exchanges, the cheapest first`,
            LADDER,
          )
        : undefined,
    },
  ]

  const common: ReadonlyArray<Question> = [
    noFee(name),
    whereItRuns(name, desktopOnly),
    notTheirs(name),
  ]

  return {
    id,
    slug,
    name,
    logo: plugin.logo,
    kind: family.kind,
    on: 'gold',
    desktopOnly,
    launch: `/spot/${venueOf(id)}/${pair}`,
    ask,
    lead,
    title: `${name} trading terminal: charts, orders and AI | Pairlens`,
    description: `Trade ${name} from a free terminal: ${UPBIT && venueOf(id) === 'upbit' ? 'Singapore, Indonesia and Thailand' : answer.slice(0, -1)}, live charts, the order book${stops ? ', stop orders' : ''}${practice ? ', paper trading' : ''} and your own AI. Your API key stays with you.`,
    shown: seen
      ? photo(
          slug,
          `${pair} on ${name} in Pairlens: the chart, the order book and the trades`,
          WINDOW,
          `The real terminal: ${pair} on ${name}, ${taken}.`,
        )
      : photo(
          slug,
          `The connect window in Pairlens: Connect ${name}, paper or live`,
          WINDOW,
          `The real terminal: connecting a ${name} account.`,
        ),
    gives: {
      question: `What can I trade on ${name}?`,
      answer,
      lead: counted,
      cards,
    },
    steps: oneKey({
      id,
      name,
      practice: Boolean(practice),
      permission: 'read your account and trade',
      photo: seen
        ? photo(
            `${slug}-key`,
            `The order ticket before an account is connected: Connect your ${name} account to trade`,
            TICKET,
          )
        : photo(
            `${slug}-form`,
            `Where the ${name} key goes: a name, the key and its secret`,
            [1290, 962],
          ),
    }),
    promises: onlyThem(name, 'cyan'),
    maker: maker(id),
    faq: [...faq, ...common],
    near,
  }
}
