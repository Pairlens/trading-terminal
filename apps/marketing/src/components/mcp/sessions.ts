// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Three things an agent did in the real desktop app, on 28 December 2026, and
// when. The films are in public/screens. Every tool here was really called, and
// `at` is the second of the film in which its result can be seen.

export type Line =
  /** What the person types. It is typed while the film runs, up to `until`. */
  | { is: 'ask'; at: number; until: number; text: string }
  /** A tool of the MCP server, and what it is about. */
  | { is: 'tool'; at: number; text: string; about: string }
  /** The agent stands still, because the next step is a person's. */
  | { is: 'wait'; at: number; text: string }
  | { is: 'say'; at: number; text: string }

export interface AgentSession {
  id: 'order' | 'indicator' | 'board'
  /** What its chip says. */
  name: string
  lines: ReadonlyArray<Line>
  /** What can be seen in the film, for people who cannot. */
  label: string
}

export const ORDER: AgentSession = {
  id: 'order',
  name: 'Draw and order',
  lines: [
    {
      is: 'ask',
      at: 0.2,
      until: 1.4,
      text: 'Open Solana and draw the range it has been in since the 22nd',
    },
    { is: 'tool', at: 1.9, text: 'open_instrument', about: 'SOL-USDT' },
    { is: 'tool', at: 2.6, text: 'get_candles', about: 'one hour' },
    { is: 'tool', at: 3.3, text: 'draw_rectangle', about: '56.82 to 62.68' },
    {
      is: 'ask',
      at: 4.2,
      until: 5.3,
      text: 'Buy half a SOL near the bottom, on paper',
    },
    { is: 'tool', at: 5.9, text: 'draw_horizontal_line', about: '57.00' },
    { is: 'tool', at: 6.6, text: 'place_order', about: 'buy 0.5 SOL at 57.00' },
    { is: 'wait', at: 7, text: 'Waiting for your OK in Pairlens' },
    {
      is: 'say',
      at: 11.7,
      text: 'Your paper order is in. Until midnight I no longer have to ask for those.',
    },
    {
      is: 'ask',
      at: 13.2,
      until: 14.5,
      text: 'Then sell it again near the top',
    },
    { is: 'tool', at: 15.6, text: 'draw_horizontal_line', about: '62.00' },
    {
      is: 'tool',
      at: 16.4,
      text: 'place_order',
      about: 'sell 0.5 SOL at 62.00',
    },
    {
      is: 'say',
      at: 17,
      text: 'Done, without a tap: sell 0.5 SOL at 62.00.',
    },
  ],
  label:
    'Pairlens for desktop. A Solana chart opens, a box is drawn around the prices since 22 December and a line near the bottom at 57. Then a card comes down: Claude Code asks for your OK, buy 0.5 SOL at 57 USDT on a paper account. Somebody picks Today under Allow and holds the button, and the card says: Paper order placed. A second line lands at 62, and this time no card comes. A message says: Claude Code placed an order, sell 0.5 SOL, with a button called Ask me again.',
}

export const BUILDS: ReadonlyArray<AgentSession> = [
  {
    id: 'indicator',
    name: 'An indicator',
    lines: [
      {
        is: 'ask',
        at: 0.2,
        until: 1.3,
        text: 'Mark the days with twice the usual volume',
      },
      { is: 'tool', at: 2.5, text: 'create_script', about: 'Loud days' },
      { is: 'tool', at: 3.7, text: 'add_indicator', about: 'Loud days' },
      {
        is: 'say',
        at: 4.6,
        text: '“Loud days” is on your chart. Green days closed higher, red ones lower.',
      },
    ],
    label:
      'Pairlens for desktop with a daily chart. A new indicator called Loud days lands on it and marks the days on which twice as much was traded as usual.',
  },
  {
    id: 'board',
    name: 'A workspace',
    lines: [
      {
        is: 'ask',
        at: 0.2,
        until: 1.7,
        text: 'Make me a morning board: what moved, my watchlist and this week’s calendar',
      },
      { is: 'tool', at: 3.1, text: 'create_workspace', about: 'Morning' },
      {
        is: 'say',
        at: 4.6,
        text: '“Morning” is ready: movers, a heatmap, your watchlist, fear and greed, and this week’s calendar.',
      },
    ],
    label:
      'Pairlens for desktop. A workspace called Morning opens and fills with five panels: movers, a heatmap, a watchlist, fear and greed, and the calendar of the week.',
  },
]

/** How far a conversation has come at a second of its film: the lines that can
 * be seen, and the letters of the one that is being typed. */
export function progressAt(
  lines: ReadonlyArray<Line>,
  seconds: number,
): { shown: number; typed: number } {
  const shown = lines.filter(({ at }) => at <= seconds).length
  const last = lines[shown - 1]
  if (shown === 0 || last.is !== 'ask') return { shown, typed: Infinity }
  const share = (seconds - last.at) / (last.until - last.at)
  return {
    shown,
    typed: share >= 1 ? Infinity : Math.floor(share * last.text.length),
  }
}
