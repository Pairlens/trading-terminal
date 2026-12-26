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
        title: 'Check the sources',
        text: 'Ask about a price move or recent news. The assistant links to the pages it used so you can check the details.',
      }
    : {
        span: 12,
        hue: 'cyan',
        title: 'Switch models mid-chat',
        text: `Pairlens lists the models available from ${id === 'local-inference' ? 'your server' : who}. Choose a different one for the next reply.`,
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
      caption: 'The assistant adds five indicators to an XRP chart.',
    },
    asks: !search,
    gives: {
      question: search ? 'What can I look up?' : `How do I use ${name}?`,
      answer: search ? 'Market news.' : 'Pick an AI model.',
      cards: [
        model,
        { span: 6, hue: 'gold', title: cost.name, text: cost.text },
        { span: 6, hue: 'magenta', title: quirk.name, text: quirk.text },
      ],
    },
    steps,
    promises: {
      question: search ? 'Where do searches go?' : 'Where do prompts go?',
      answer: seen ?? `${search ? 'Searches' : 'Prompts'} go to ${who}.`,
      on: colorOf(plugin, family) === 'green' ? 'iris' : 'green',
      facts: [
        {
          name: 'How requests travel',
          text:
            id === 'local-inference'
              ? 'Pairlens sends prompts to the server you configure. Run it on this device to keep model requests local.'
              : id === 'openrouter-inference'
                ? 'OpenRouter forwards each prompt to the provider running your chosen model.'
                : `Your device sends ${search ? 'search queries' : 'prompts and relevant market or account data'} directly to ${who}.`,
        },
        {
          name: 'Chat sync is optional',
          text: 'Pairlens stores your chat history on this device unless you turn on sync for the assistant.',
        },
        {
          name: 'Review orders before trading',
          text: 'By default, the assistant drafts an order for you to review and confirm. Your risk limits still apply.',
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
                'Only if you enable automatic approval for paper trading or a specific exchange. By default, you hold the button to confirm each order. Change permissions in Settings under Risk management.',
            },
          ]),
      ...(desktopOnly || name === 'Local model' ? [] : [whereItRuns(name)]),
      ...(name === 'Local model' ? [] : [notTheirs(name)]),
    ],
    near,
  }
}
