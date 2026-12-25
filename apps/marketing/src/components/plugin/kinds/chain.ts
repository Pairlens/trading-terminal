// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The six chains with swaps from your own wallet.
import { CHAINS } from '../stories/chains'
import { WINDOW, maker, notTheirs, photo, taken, whereItRuns } from './common'
import type { Card, Drawn, Promises, Steps } from '../page'
import type { Kin } from './common'

export const oneWallet = (
  what: string,
  guide = '/docs/dex-trading',
): Steps => ({
  question: 'What do I connect?',
  answer: 'One wallet.',
  steps: [
    {
      title: 'Make a small one',
      text: `Create a new wallet for trading and put in what you plan to use. Never import the one that holds everything you own.`,
    },
    {
      title: 'Add it in Accounts',
      text: 'Paste its private key. It goes into the keychain of your computer, or into an encrypted vault in your browser, and never to us.',
    },
    {
      title: what,
      text: 'The ticket shows what you get and what it costs. Then you hold the button until it is full, and your device signs.',
    },
  ],
  photo: photo(
    'wallet',
    'Adding a wallet in Pairlens: its name, the chain and the private key',
    [1290, 841],
  ),
  guide: { label: 'The whole guide', href: guide },
})

export const yourWallet = (
  on: Promises['on'],
  costs = 'You pay the network its gas and the pool its fee. Pairlens adds nothing to a swap.',
): Promises => ({
  question: 'Who holds my coins?',
  answer: 'You do.',
  on,
  facts: [
    {
      name: 'You sign',
      text: 'Every transaction is signed on your own device. Nobody can freeze your coins, and nobody can bring them back either.',
    },
    {
      name: 'Tried out first',
      text: 'Risky moves, like changing a pool position, are simulated on the chain before they are sent. If that fails, nothing goes out.',
    },
    { name: 'Nothing on top', text: costs },
  ],
})

export function chain({ plugin, family, slug }: Kin): Drawn {
  const { id, name } = plugin
  const {
    chain: on,
    token,
    coin,
    gas,
    router,
    ask,
    lead,
    quirk,
    faq,
    near,
  } = CHAINS[id]
  const solana = on === 'Solana'

  const cards: Array<Card> = [
    {
      span: 7,
      hue: 'magenta',
      title: 'The best road, not the first',
      text: `${router} compares the pools on ${on} and splits your swap where that gives you more. The Route panel shows every turn it takes.`,
      tags: ['Route', 'Fee tier', 'Price impact', 'Gas'],
    },
    {
      span: 5,
      hue: 'gold',
      title: 'Is the pool deep enough?',
      text: 'See what a swap of $1,000, $10,000 or $100,000 would do to the price, before yours does it.',
    },
    {
      span: 4,
      hue: 'green',
      title: 'A limit on bad luck',
      text: 'Set how far the price may slip while your swap is on its way. Past that it fails, and you keep your coins.',
    },
    {
      span: 4,
      hue: 'orange',
      title: `Bring some ${gas}`,
      text: `Every swap on ${on} pays the network a fee in ${gas}. Without a little of it in the wallet, nothing can be sent.`,
    },
    {
      span: 4,
      hue: 'iris',
      title: 'Every swap, live',
      text: 'The tape shows each trade in the pool as it confirms, with the wallet behind it and a link to the block explorer.',
    },
    { span: 5, hue: 'cyan', title: quirk.name, text: quirk.text },
    solana
      ? {
          span: 7,
          hue: 'magenta',
          title: 'Your pool positions too',
          text: 'Supplying a pool on Orca or Raydium? See if the price is still inside your range, and the fees you could collect right now.',
        }
      : {
          span: 7,
          hue: 'magenta',
          title: 'Be the pool',
          text: 'Supplying a Uniswap or PancakeSwap pool? See if the price is still inside your range, collect the fees, add more or take it out.',
        },
  ]

  return {
    id,
    slug,
    name,
    logo: plugin.logo,
    kind: family.kind,
    on: 'cyan',
    desktopOnly: false,
    launch: `/dex/${slug === 'bnb-chain' ? 'bsc' : slug}/${token}`,
    ask,
    lead,
    title: solana
      ? 'Jupiter terminal for Solana: charts and swaps | Pairlens'
      : `${on} DEX terminal: charts and swaps | Pairlens`,
    description: `Swap any token on ${on} from your own wallet: live charts, price impact, ${solana ? 'private lanes' : 'KyberSwap routing'} and every trade in the pool. Free, and your key stays with you.`,
    shown: photo(
      slug,
      `${coin} on ${on} in Pairlens: the chart, the trades in its pool and the swap ticket`,
      WINDOW,
      `The real terminal: ${coin} on ${on}, ${taken}.`,
    ),
    gives: {
      question: `What can I swap on ${on}?`,
      answer: 'Any token.',
      lead: `If there is a pool for it on ${on}, you can trade it. That includes copies and traps, so check the address of a token before you buy it.`,
      cards,
    },
    steps: oneWallet('Swap from the chart'),
    promises: yourWallet('orange'),
    maker: maker(id),
    faq: [
      ...faq,
      {
        question: 'Does Pairlens take a fee on swaps?',
        answer: `No. You pay the network its gas and the pool its fee, like in any wallet. Pairlens adds nothing to it.`,
      },
      whereItRuns(name),
      notTheirs(name),
    ],
    near,
  }
}
