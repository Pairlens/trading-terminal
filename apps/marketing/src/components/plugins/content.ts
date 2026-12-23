// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { DESKTOP_ONLY, TOTAL } from './catalog'
import type { FaqItem } from '@pairlens/design-system'
import { SITE } from '@/lib/site'

/** The community plugins that are ours, written to be copied. */
export const COMMUNITY = [
  {
    name: 'Aurora Borealis',
    text: 'A theme with green and violet candles',
    folder: 'pairlens-aurora-theme',
  },
  {
    name: 'Example Indicators',
    text: 'Three chart indicators written in Python',
    folder: 'pairlens-example-indicators',
  },
  {
    name: 'Mentions Example',
    text: 'A panel with Hacker News stories about your pair',
    folder: 'pairlens-example-panel',
  },
].map(({ folder, ...rest }) => ({
  ...rest,
  href: `${SITE.repo}/tree/main/apps/registry/community/${folder}`,
}))

export const FILES = [
  { name: 'manifest.json', what: 'What it does, and the sites it connects to' },
  { name: 'store.json', what: 'How it looks in the Plugin Store' },
  { name: 'src/index.ts', what: 'The code, open for anyone to read' },
]

export const NEVER = [
  'Place an order or move your money',
  'See your keys, wallets, balances or positions',
  'Connect to a site you did not approve',
  'Give itself more access in an update',
]

export const FAQ: ReadonlyArray<FaqItem & { answer: string }> = [
  {
    question: 'Do plugins cost anything?',
    answer:
      'No. Every plugin on this page is free, like the terminal. Some of them connect to a service with prices of its own: an exchange still charges its trading fees, and an AI provider bills you for what you use.',
  },
  {
    question: 'Do I need an account or a key first?',
    answer:
      'Not to look around. Crypto prices, on-chain pools, prediction markets and NFT collections load without one. Alpaca and Coinglass ask for your key before they show data, and the AI plugins run on the account you already have. To trade, you connect your own exchange account or wallet, and those keys stay on your device.',
  },
  {
    question: 'Why do some need the desktop app?',
    answer: `${DESKTOP_ONLY} of the ${TOTAL} run only there, mostly because the service on the other end does not answer requests that come from a web page. The desktop app talks to it directly. The other ${TOTAL - DESKTOP_ONLY} work in both.`,
  },
  {
    question: 'Can I install plugins from other people?',
    answer:
      'Yes: from the Plugin Store, from a zip file or from a URL. Before a community plugin installs, a sheet shows who made it, the panels it adds and every site it can connect to.',
  },
  {
    question: 'Can a plugin read my exchange keys?',
    answer:
      'A community plugin never can. It runs in a sandbox, away from your keys, your wallets and your orders. Plugins you install straight from another developer start out sandboxed too, and full access is something you grant to one plugin at a time.',
  },
]
