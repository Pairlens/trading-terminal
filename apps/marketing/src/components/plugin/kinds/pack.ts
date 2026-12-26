// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Our own packs of panels, and the plugins that run the terminal.
import { PACKS } from '../stories/families'
import { capital, factsOf, maker, spelled } from './common'
import type { Drawn } from '../page'
import type { Kin } from './common'

export function pack({ plugin, family, slug }: Kin): Drawn {
  const { id, name } = plugin
  const {
    gives,
    cards = [],
    boards: lines = {},
    off,
    faq,
    ...story
  } = PACKS[id]
  const { panels, boards } = factsOf(id)

  return {
    ...story,
    id,
    slug,
    name,
    logo: plugin.logo,
    kind: family.kind,
    on: family.on === 'cream' ? 'iris' : family.on,
    desktopOnly: false,
    gives: gives && { ...gives, cards },
    panels: panels && {
      question: 'What is in it?',
      answer: `${panels.length} panels.`,
      list: panels,
    },
    boards: boards && {
      question: 'Do I have to arrange them?',
      answer: `${capital(spelled(boards.length))} boards.`,
      list: boards.map((board) => {
        const text = lines[board.name]
        if (!text) throw new Error(`No line about the board ${board.name}`)
        return { ...board, text }
      }),
    },
    maker: maker(
      id,
      id === 'pairlens-core'
        ? {
            by: 'The people who make the terminal. This plugin is most of it, so it is always there, and it is free. The code is public: read how your order travels, line by line.',
          }
        : {},
    ),
    faq: [
      ...faq,
      {
        question:
          id === 'pairlens-core'
            ? 'Can I take it off?'
            : `Can I take ${name} off?`,
        answer: off,
      },
    ],
  }
}
