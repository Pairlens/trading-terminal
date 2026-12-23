// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Hue } from '@pairlens/design-system/classes'
import { SITE } from '@/lib/site'

export interface Topic {
  /** Finishes the sentence "Help me …". */
  text: string
  /** Left out, it takes the plain white of a control. */
  hue?: Hue
  /** What the agent reads first. */
  source: string
}

const MAP = `${SITE.url}/llms.txt`

export const TOPICS: ReadonlyArray<Topic> = [
  { text: 'place my first order', hue: 'gold', source: MAP },
  { text: 'connect an exchange', hue: 'green', source: MAP },
  { text: 'set up my own AI', hue: 'iris', source: MAP },
  { text: 'write an indicator', hue: 'orange', source: MAP },
  { text: 'trade on my phone', hue: 'magenta', source: MAP },
  { text: 'set a loss limit', hue: 'cyan', source: MAP },
]

/** What an article offers first: help with what is on screen. */
export const thisPage = (href: string): Topic => ({
  text: 'with this page',
  source: `${SITE.url}${href}`,
})

export const promptFor = ({ source, text }: Topic): string =>
  `Read ${source} and help me ${text}`

export const AGENTS = [
  {
    id: 'claude',
    name: 'Claude',
    logo: '/logos/claude.svg',
    ask: 'https://claude.ai/new?q=',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    logo: '/logos/openai.webp',
    // Without the hint it answers from memory instead of opening the page.
    ask: 'https://chatgpt.com/?hints=search&q=',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    logo: '/logos/perplexity.svg',
    ask: 'https://www.perplexity.ai/search?q=',
  },
  {
    id: 'grok',
    name: 'Grok',
    logo: '/logos/xai.webp',
    ask: 'https://grok.com/?q=',
  },
] as const
