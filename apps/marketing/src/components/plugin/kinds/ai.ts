// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The AI you bring, and the two services that let it read the web.
import { AI } from '../stories/ai'
import { colorOf } from '../../plugins/catalog'
import { factsOf, maker, notTheirs, whereItRuns } from './common'
import type { Card, Drawn } from '../page'
import type { Kin } from './common'

export function ai({ plugin, family, slug }: Kin): Drawn {
  const { id, name, desktopOnly = false } = plugin
  const {
    who,
    ask,
    lead,
    title,
    description,
    cost,
    quirk,
    steps,
    seen,
    faq,
    near,
  } = AI[id]
  const { can, model: usual } = factsOf(id)
  const search = can.includes('ai:web-search')

  const model: Card = search
    ? {
        span: 12,
        hue: 'cyan',
        title: 'Answers that say where they come from',
        text: 'The assistant searches when your question needs it, reads what it finds, and lists the pages under the answer, so you can check.',
      }
    : {
        span: 12,
        hue: 'cyan',
        title: 'Pick the model, and how hard it thinks',
        text: `The list comes straight from ${id === 'local-inference' ? 'your server' : who}, so a new model shows up the day it is out. Change it in the middle of a chat, and the next answer uses it.`,
        tags: usual ? [`Starts with ${usual}`] : undefined,
      }

  return {
    id,
    slug,
    name,
    logo: plugin.logo,
    kind: family.kind,
    on: colorOf(plugin, family),
    desktopOnly,
    launch: '/',
    ask,
    lead,
    title,
    description,
    shown: {
      clip: 'trading-wide',
      label:
        'The assistant in Pairlens is asked for useful indicators and adds five of them to an XRP chart, one by one',
      caption: 'The real terminal, with the assistant at work.',
    },
    asks: !search,
    gives: {
      question: search ? 'What changes?' : `What is ${name} like in here?`,
      answer: search ? 'It reads the news.' : 'You decide.',
      cards: [
        model,
        { span: 6, hue: 'gold', title: cost.name, text: cost.text },
        { span: 6, hue: 'magenta', title: quirk.name, text: quirk.text },
      ],
    },
    steps,
    promises: {
      question: search ? 'Who sees the searches?' : 'Who sees my questions?',
      answer: seen ?? `Only ${who}.`,
      on: colorOf(plugin, family) === 'green' ? 'iris' : 'green',
      facts: [
        {
          name: 'No stop at our place',
          text:
            id === 'local-inference'
              ? 'The question goes from the terminal to your model and back. It never touches the internet, unless the address you typed is somewhere else.'
              : `Your device talks to ${who} directly. No Pairlens server sees a question, an answer or your ${id === 'chatgpt-inference' ? 'sign-in' : 'key'}.`,
        },
        {
          name: 'Chats stay where you typed them',
          text: 'The history is on your own device. If you want it on another one too, you can switch that on.',
        },
        {
          name: 'It cannot trade alone',
          text: 'An order from the assistant is a card that you hold to confirm. Your risk limits apply to it, like to your own.',
        },
      ],
    },
    maker: maker(id),
    faq: [
      ...faq,
      ...(search
        ? []
        : [
            {
              question: `Can ${name === 'Local model' ? 'my model' : name} trade by itself?`,
              answer:
                'Not unless you allow it. Every order starts as a card with paper money preselected, and nothing goes out until you hold the button. You can give a standing yes for paper trades or for one exchange, and take it back in Settings.',
            },
          ]),
      ...(desktopOnly || name === 'Local model' ? [] : [whereItRuns(name)]),
      ...(name === 'Local model' ? [] : [notTheirs(name)]),
    ],
    near,
  }
}
