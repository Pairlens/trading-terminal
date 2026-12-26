// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { DESKTOP_ONLY, TOTAL } from './catalog'
import type { FaqItem } from '@pairlens/design-system'

/** The community plugins that are ours, in a few words. Everybody else's are
 * listed with what their author wrote. */
export const EXAMPLES: Record<string, string> = {
  'pairlens-aurora-theme': 'A theme with green and violet candles',
  'pairlens-example-indicators': 'Three chart indicators written in Python',
  'pairlens-example-panel': 'A panel with Hacker News stories about your pair',
}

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
      'All listed plugins are free. Exchanges, data services and AI providers may charge for their services.',
  },
  {
    question: 'Do I need an account or a key first?',
    answer:
      'You can explore crypto prices, on-chain pools, prediction markets and NFT collections without an account. Some services, including Alpaca and Coinglass, require a key for data. To trade, connect your account or wallet.',
  },
  {
    question: 'Why do some need the desktop app?',
    answer: `${DESKTOP_ONLY} plugins require the desktop app because they need desktop features or connect to services that block browser requests. The other ${TOTAL - DESKTOP_ONLY} work in both.`,
  },
  {
    question: 'Can I install plugins from other people?',
    answer:
      'Yes. Install from the Plugin Store, a ZIP file or a URL. Check the author, panels and requested site access before you install a community plugin.',
  },
  {
    question: 'Can a plugin read my exchange keys?',
    answer:
      'Community plugins run in a sandbox without access to your keys, wallets or orders. For plugins from other developers, you decide whether to grant full access to each one.',
  },
]
