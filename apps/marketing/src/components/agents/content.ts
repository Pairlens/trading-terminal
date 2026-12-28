// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What /agents says: what an order waits for, what each switch opens, how an
// agent is connected, what the command line answers, and the questions.
// `__tests__/content.test.ts` compares it with the terminal.
import type { FaqItem } from '@pairlens/design-system'
import type { Field } from '@pairlens/design-system/classes'

/** Who holds the button. */
export const HELD: ReadonlyArray<{ promise: string; proof: string }> = [
  {
    promise: 'Every order waits',
    proof:
      'A card comes down with the order on it. You hold the button or say no, and your agent hears which.',
  },
  {
    promise: 'No way around it',
    proof:
      '“Don’t ask again” is for the assistant inside Pairlens. It never covers an agent from outside.',
  },
  {
    promise: 'Your limits still count',
    proof:
      'A daily loss limit or a maximum size stops its order the way it stops yours.',
  },
]

export interface Heard {
  status: string
  message: string
}

/** What the agent is told about its order: the terminal's own words
 * (`lib/agents/orders.ts`), without the part about which tool to call next. */
export const HEARD: Record<'waiting' | 'paper' | 'live' | 'declined', Heard> = {
  waiting: {
    status: 'waiting_for_the_user',
    message:
      'Nothing was sent. The user has to approve this in Pairlens, by holding a button.',
  },
  paper: {
    status: 'placed',
    message: 'The user approved it on a paper account. No real money moved.',
  },
  live: {
    status: 'placed',
    message: 'The user approved it and the exchange took the order.',
  },
  declined: {
    status: 'declined',
    message:
      'The user said no. Do not ask for the same thing again unless they tell you to.',
  },
}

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
    name: 'Ask you for orders',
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

/** What the command line really answered on 28 December 2026, laid out so it
 * can be read. */
export const COMMANDS: ReadonlyArray<{
  id: string
  name: string
  command: string
  answer: string
}> = [
  {
    id: 'price',
    name: 'A price',
    command: 'pairlens ticker --pair SOL-USDT',
    answer: `{
  "market": "okx",
  "pair": "SOL-USDT",
  "last": 59.55,
  "bid": 59.54,
  "ask": 59.55,
  "high24h": 61.35,
  "low24h": 59.23,
  "volume24h": 383013.774581,
  "change24h": -0.1676445934618608,
  "ts": 1798424037667
}`,
  },
  {
    id: 'book',
    name: 'An order book',
    command: 'pairlens orderbook --pair SOL-USDT --levels 3',
    answer: `{
  "market": "okx",
  "pair": "SOL-USDT",
  "bids": [
    [59.55, 277.150738],
    [59.54, 253.265183],
    [59.53, 459.092934]
  ],
  "asks": [
    [59.56, 54.10279],
    [59.57, 144.552654],
    [59.58, 210.380283]
  ],
  "ts": 1798424039102
}`,
  },
  {
    id: 'signal',
    name: 'A signal',
    command: 'pairlens signals --pair SOL-USDT --timeframe 4h | jq .signal',
    answer: `{
  "strategy": "ema_pullback",
  "direction": "short",
  "confidence": 0.5,
  "regime": "chop",
  "fastEma": 60.20817427234844,
  "slowEma": 60.21463958148323,
  "emaGap": 0.00010737105095592959
}`,
  },
  {
    id: 'order',
    name: 'An order, too soon',
    command:
      'pairlens order --pair SOL-USDT --side buy --size 0.5 --mode paper',
    answer: `{
  "status": "setup-required",
  "error": "Run \`pairlens setup\` first, in a terminal of your own: orders, paper included, need a declared country and the accepted acknowledgments."
}`,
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
    question: 'Do I still need the assistant in Pairlens?',
    answer:
      'They do much the same things on your chart. The assistant sits in the terminal and works in the browser and on a phone. An agent from outside brings what it already knows: your notes, your files, the conversation you were having.',
  },
  {
    question: 'Can it build a bot that trades while I sleep?',
    answer:
      'It can write one and backtest it. The bot starts on paper and switched off, and only you can turn it on or let it trade real money.',
  },
  {
    question: 'How do I run it on a server?',
    answer:
      'With the pairlens command. It answers in JSON, has keys and limits of its own, and sends no live order until a person has allowed that on that machine. The MCP server needs the desktop app open.',
  },
]
