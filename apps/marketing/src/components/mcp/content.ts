// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What /mcp says: how far an order may go, what each switch opens, how an agent
// is connected, and the questions.
// `__tests__/content.test.ts` compares it with the terminal.
import type { FaqItem } from '@pairlens/design-system'
import type { Field } from '@pairlens/design-system/classes'

/** How far an agent's orders may go. */
export const HELD: ReadonlyArray<{ promise: string; proof: string }> = [
  {
    promise: 'You say how far',
    proof:
      'It asks you before every order. Or let it go ahead for this session, for today or always, on paper or on one exchange with real money.',
  },
  {
    promise: 'You can take it back',
    proof:
      'Every order it places by itself leaves a message on your screen. Press “Ask me again” on it, and the next one waits for you.',
  },
  {
    promise: 'Your limits still count',
    proof:
      'A daily loss limit or a maximum size stops its order the way it stops yours.',
  },
  {
    promise: 'The checklist comes first',
    proof:
      'Nobody trades here before reading and accepting “Before you trade”. An agent cannot do that for you.',
  },
]

export type Lasts = 'session' | 'today' | 'always'
export type Account = 'paper' | 'live'

/** The chips on the card, in the terminal's own words, and what each of them
 * means there. */
export const ALLOW: ReadonlyArray<{ id: 'once' | Lasts; name: string }> = [
  { id: 'once', name: 'Just this one' },
  { id: 'session', name: 'This session' },
  { id: 'today', name: 'Today' },
  { id: 'always', name: 'Always' },
]
export const MEANS: Record<Account, Record<Lasts, string>> = {
  paper: {
    session:
      'Until you close Pairlens, its orders on your paper accounts go out without asking you.',
    today:
      'Until midnight, its orders on your paper accounts go out without asking you.',
    always:
      'From now on, its orders on your paper accounts go out without asking you.',
  },
  live: {
    session:
      'Until you close Pairlens, its orders on your live OKX account go out without asking you.',
    today:
      'Until midnight, its orders on your live OKX account go out without asking you.',
    always:
      'From now on, its orders on your live OKX account go out without asking you.',
  },
}
export const CAREFUL =
  'That is real money. Your risk limits still count, but an AI can be wrong, and a page it reads can trick it.'

export interface Heard {
  status: string
  message: string
}

/** What the agent is told about its order: the terminal's own words
 * (`lib/agents/orders.ts`), without the part about which tool to call next. */
const APPROVED = 'The user approved it.'
const ALLOWED = 'It went without a tap, as the user allowed.'
const TOOK = {
  paper:
    'The exchange took the order, on a paper account: no real money moved.',
  live: 'The exchange took the order.',
}
export const WAITING: Heard = {
  status: 'waiting_for_the_user',
  message:
    'Nothing was sent. The user has to approve this in Pairlens, by holding a button.',
}
export const DECLINED: Heard = {
  status: 'declined',
  message:
    'The user said no. Do not ask for the same thing again unless they tell you to.',
}
export const placed = (account: Account, alone: boolean): Heard => ({
  status: 'placed',
  message: `${alone ? ALLOWED : APPROVED} ${TOOK[account]}`,
})

/** More things to ask, each of them a tool or two away. */
export const ALSO_ASKED: ReadonlyArray<string> = [
  'What am I looking at?',
  'Where is ETH cheapest to buy right now?',
  'Which coins pay the most funding today?',
  'Backtest a 20 and 50 day crossover on Bitcoin',
  'Tell me when Bitcoin goes back above 50,000',
  'Which of my stocks report earnings this week?',
  'What keeps going wrong in my trade journal?',
]

export interface Reach {
  /** The switch in the terminal, under Settings, Agents. */
  id: 'look' | 'accounts' | 'screen' | 'build' | 'orders'
  /** Its name there. */
  name: string
  hue: Field
  /** How many tools come with it. */
  tools: number
  /** What an agent can then be asked. */
  asks: ReadonlyArray<string>
}

export const REACH: ReadonlyArray<Reach> = [
  {
    id: 'look',
    name: 'Read the markets and your screen',
    hue: 'cyan',
    tools: 37,
    asks: [
      'How is funding on ETH across exchanges?',
      'What am I looking at?',
      'Anything on the calendar today?',
    ],
  },
  {
    id: 'accounts',
    name: 'Read your accounts',
    hue: 'green',
    tools: 5,
    asks: ['How much of my account is in SOL?', 'Go through my trade journal'],
  },
  {
    id: 'screen',
    name: 'Work on your screen',
    hue: 'iris',
    tools: 34,
    asks: ['Draw the range since Monday', 'Put RSI under the chart'],
  },
  {
    id: 'build',
    name: 'Build for you',
    hue: 'gold',
    tools: 31,
    asks: ['Backtest that idea', 'Make a bot from it, on paper'],
  },
  {
    id: 'orders',
    name: 'Place orders',
    hue: 'orange',
    tools: 3,
    asks: ['Buy half a SOL at 57', 'Cancel my ETH order'],
  },
]

/** What is on for an agent that has just been connected. */
export const FIRST_ON: ReadonlyArray<Reach['id']> = ['look', 'screen']

/** What no switch lets it do. */
export const NEVER: ReadonlyArray<string> = [
  'See your keys',
  'Change your risk limits',
  'Touch a live bot',
  'Read your web panel',
  'Pass the lock screen',
]

/** What takes the place of the token here. Pairlens makes a real one. */
export const TOKEN = 'your-token'
export const PORT = 47630

export interface Client {
  id: 'claude-code' | 'codex' | 'grok-build' | 'other'
  name: string
  logo?: string
  /** Where the text goes. */
  where: string
}

export const CLIENTS: ReadonlyArray<Client> = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    logo: 'anthropic',
    where: 'One line in a terminal',
  },
  {
    id: 'codex',
    name: 'Codex',
    logo: 'openai',
    where: 'Three lines in ~/.codex/config.toml',
  },
  {
    id: 'grok-build',
    name: 'Grok Build (Cursor)',
    logo: 'xai',
    where: 'A few lines in ~/.cursor/mcp.json',
  },
  {
    id: 'other',
    name: 'Another agent',
    where: 'An address and a header, for anything that speaks MCP over HTTP',
  },
]

const address = `http://127.0.0.1:${PORT}/mcp`
const asJson = JSON.stringify(
  {
    mcpServers: {
      pairlens: {
        url: address,
        headers: { Authorization: `Bearer ${TOKEN}` },
      },
    },
  },
  null,
  2,
)

/** The same words `agentSetup` in the terminal hands over. */
export const SETUP: Record<Client['id'], string> = {
  'claude-code': `claude mcp add --transport http --scope user pairlens ${address} --header "Authorization: Bearer ${TOKEN}"`,
  codex: [
    '[mcp_servers.pairlens]',
    `url = "${address}"`,
    `http_headers = { Authorization = "Bearer ${TOKEN}" }`,
  ].join('\n'),
  'grok-build': asJson,
  other: asJson,
}

export const STEPS: ReadonlyArray<{ title: string; text: string }> = [
  {
    title: 'Pick yours',
    text: 'Open Settings, then Agents, in Pairlens for desktop.',
  },
  {
    title: 'Say what it may do',
    text: 'Five switches. Reading the markets and working on your screen are on, the rest is up to you.',
  },
  {
    title: 'Paste',
    text: 'Pairlens writes the setup, with a token for this agent alone. Start a new session and ask it something.',
  },
]

export const FAQ: ReadonlyArray<FaqItem & { answer: string }> = [
  {
    question: 'Which AI agents work with it?',
    answer:
      'Claude Code, Codex and Grok Build, which was called Cursor, each have a setup of their own in the app. Any other agent works when it runs on the same computer and can reach an MCP server over HTTP with a header.',
  },
  {
    question: 'Can I use it from claude.ai or ChatGPT in the browser?',
    answer:
      'No. They reach MCP servers through the internet, and Pairlens only listens on your own computer. The assistant built into Pairlens works with both companies’ models, in the browser and on your phone too.',
  },
  {
    question: 'What does it cost?',
    answer:
      'Nothing from us. Pairlens is free, and the MCP server is part of the desktop app. Your agent keeps its own plan and its own bill.',
  },
  {
    question: 'What does the company behind my agent see?',
    answer:
      'What your agent reads in Pairlens goes to the AI it runs on, like everything else you show it. That is why reading your accounts is switched off until you turn it on. Your exchange keys are out of reach either way.',
  },
  {
    question: 'Can a website or another program get in?',
    answer:
      'Pairlens listens on your own computer only, turns websites away and answers nobody without a token. Each agent has one of its own. Remove the agent in Settings and its token stops working at once.',
  },
  {
    question: 'Can it trade while I am away?',
    answer:
      'Yes, for as long as you allow it and Pairlens is open. Orders it may not place by itself wait five minutes for you, and then they are taken off the screen. It can also write and backtest a bot, which only you can switch on.',
  },
  {
    question: 'What is the difference to Your AI in Pairlens?',
    answer:
      'Your AI is the assistant inside the terminal: you connect a model and talk to it there, in the browser and on a phone too. MCP is the other direction. An agent you already use comes to Pairlens and brings what it knows: your notes, your files, the conversation you were having.',
  },
  {
    question: 'Can I use it without the desktop app?',
    answer:
      'The MCP server needs the app open. Headless does not: the pairlens command runs in any shell, on a server too, with keys and limits of its own.',
  },
]
