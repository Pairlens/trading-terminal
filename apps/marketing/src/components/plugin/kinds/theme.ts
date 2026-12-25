// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// A theme: its page wears its colour, and its photos are the real terminal.
import { LOOKS } from '../stories/themes'
import { colorOf } from '../../plugins/catalog'
import { themePhoto } from '../../plugins/themes'
import { maker } from './common'
import type { Drawn, Photo } from '../page'
import type { Kin } from './common'

export function theme({ plugin, family, slug }: Kin): Drawn {
  const { id, name } = plugin
  const { ask, lead, like } = LOOKS[id]
  const look = (light: boolean): Photo => ({
    src: themePhoto(id, light),
    alt: `The Pairlens terminal in ${name}, ${light ? 'light' : 'dark'}: BTC-USDT on OKX with its order book`,
    width: 2400,
    height: 1235,
  })

  return {
    id,
    slug,
    name,
    logo: plugin.logo,
    kind: family.kind,
    on: colorOf(plugin, family),
    desktopOnly: false,
    launch: `/plugins?manage=${id}`,
    ask,
    lead,
    title: `${name}${name === 'Pairlens' ? ', the default' : ''}: a trading terminal theme | Pairlens`,
    description: `${name} for the free Pairlens terminal, in dark and light. It colors the charts, the order book and every panel, on the computer and on the phone.`,
    looks: { dark: look(false), light: look(true) },
    gives: {
      question: 'What does it change?',
      answer: 'Every color.',
      cards: [
        {
          span: 7,
          hue: 'magenta',
          title: 'Down to the last candle',
          text: 'The charts, the order book, the buttons, the sidebar and the assistant. Your boards stay where they are.',
        },
        {
          span: 5,
          hue: 'cyan',
          title: 'Dark and light',
          text: 'Two looks in one. Pick one, or let it follow your computer from day to night.',
        },
        {
          span: 5,
          hue: 'gold',
          title: 'On your phone too',
          text: 'The mobile terminal wears it as well.',
        },
        {
          span: 7,
          hue: 'green',
          title: 'Not quite right?',
          text: 'A theme is a small plugin: a list of colors and a name. Make one of your own, and send it in so that others can wear it.',
        },
      ],
    },
    steps: {
      question: 'How do I put it on?',
      answer: 'One click.',
      steps: [
        {
          title: 'Open Plugins',
          text: 'It is the plug in the left bar. The themes are all there already, so there is nothing to download.',
        },
        {
          title: `Point at ${name}`,
          text: 'The preview changes while you point, so you can look through all 18 of them.',
        },
        {
          title: 'Press to keep it',
          text: 'The whole terminal changes at once. Press another one to change your mind.',
        },
      ],
      guide: { label: 'Make your own theme', href: '/docs/create-a-plugin' },
    },
    maker: maker(id, {
      by: 'The people who make the terminal. All 18 themes ship with every copy, and they are free. A theme is the easiest plugin to build, so the next one could be yours.',
    }),
    faq: [
      {
        question: 'Do green and red still mean up and down?',
        answer:
          'In most themes. A few use other colors for the candles that suit them better, and you see that in the photo above. You can also choose your own colors for candles in the settings of a chart.',
      },
      {
        question: 'Does a theme cost anything?',
        answer: 'No. All 18 come with the terminal, and the terminal is free.',
      },
      {
        question: 'Can I make my own?',
        answer:
          'Yes. The guide starts with a theme, because it is the easiest plugin there is. Keep it to yourself, share the file, or send it in for the Plugin Store.',
      },
    ],
    near: like,
  }
}
