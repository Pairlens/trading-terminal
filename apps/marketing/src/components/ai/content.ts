// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What /ai says about the providers and the questions people ask. The page
// leads with what the assistant does and treats "which AI" as the setup detail
// it is: every provider below works today with an API key.

import type { FaqItem } from '@pairlens/design-system'
import type { Field } from '@pairlens/design-system/classes'

/** The day the answers in the table were last checked against each vendor's own
 * terms. Bump it whenever a row changes. */
export const CHECKED = '18 December 2026'

export const WAYS: ReadonlyArray<{
  title: string
  effort: string
  text: string
  hue: Field
}> = [
  {
    title: 'Continue with ChatGPT',
    effort: 'In the desktop app',
    text: 'Sign in at OpenAI to use an eligible ChatGPT plan. Usage counts toward your plan limits.',
    hue: 'cyan',
  },
  {
    title: 'Sign in with OpenRouter',
    effort: 'One account',
    text: 'Switch between GPT, Claude, Gemini and other models. OpenRouter also offers free models.',
    hue: 'iris',
  },
  {
    title: 'Paste an API key',
    effort: 'About a minute',
    text: 'Use a key from OpenAI, Anthropic, Google, xAI, Groq or DeepSeek. Pairlens checks the key and saves it on your device.',
    hue: 'magenta',
  },
  {
    title: 'Run a model yourself',
    effort: 'On your hardware',
    text: 'Connect Ollama, LM Studio, llama.cpp, vLLM or another OpenAI-compatible server.',
    hue: 'green',
  },
]

/** One cell of the table: what it says, a smaller line under it, and whether it
 * deserves a tick. */
interface Cell {
  text: string
  note?: string
  yes?: boolean
}

export interface Provider {
  /** File in `public/logos`. Your own machine has none and gets a drawing. */
  logo?: string
  name: string
  models: string
  key: Cell
  signIn: Cell
  cost: Cell
}

const KEY: Cell = { text: 'Supported', yes: true }

export const PROVIDERS: ReadonlyArray<Provider> = [
  {
    logo: 'openai',
    name: 'OpenAI',
    models: 'GPT',
    key: KEY,
    signIn: {
      text: 'Sign in',
      note: 'With ChatGPT, in the desktop app',
      yes: true,
    },
    cost: { text: 'Pay per use', note: 'Or part of your ChatGPT plan' },
  },
  {
    logo: 'anthropic',
    name: 'Anthropic',
    models: 'Claude',
    key: KEY,
    signIn: {
      text: 'Use a key',
      note: 'Anthropic keeps Claude plans to its own apps',
    },
    cost: { text: 'Pay per use' },
  },
  {
    logo: 'gemini',
    name: 'Google',
    models: 'Gemini',
    key: KEY,
    signIn: {
      text: 'Use a key',
      note: "AI Pro and Ultra cover Google's own apps",
    },
    cost: { text: 'Free tier', note: 'From Google AI Studio' },
  },
  {
    logo: 'xai',
    name: 'xAI',
    models: 'Grok',
    key: KEY,
    signIn: {
      text: 'Use a key, for now',
      note: 'xAI has no published terms for Grok plans in other apps',
    },
    cost: { text: 'Pay per use' },
  },
  {
    logo: 'groq',
    name: 'Groq',
    models: 'Open models such as Llama, very fast',
    key: KEY,
    signIn: { text: 'No plan needed' },
    cost: { text: 'Free tier' },
  },
  {
    logo: 'deepseek',
    name: 'DeepSeek',
    models: 'Chat and reasoning models',
    key: KEY,
    signIn: { text: 'No plan needed' },
    cost: { text: 'Pay per use' },
  },
  {
    logo: 'openrouter',
    name: 'OpenRouter',
    models: 'Hundreds of models from every major lab',
    key: KEY,
    signIn: {
      text: 'Sign in',
      note: 'One click with your OpenRouter account',
      yes: true,
    },
    cost: { text: 'Free models', note: 'Or pay as you go from your credit' },
  },
  {
    name: 'Your own machine',
    models: 'Ollama, LM Studio, llama.cpp, vLLM, LiteLLM',
    key: { text: 'No key needed', yes: true },
    signIn: { text: 'No account needed' },
    cost: { text: 'Free', note: 'Runs on your hardware' },
  },
]

export const IN_CHARGE = [
  {
    promise: 'You approve orders by default.',
    proof:
      'Review the price, size and account, then hold to confirm. You can grant or revoke automatic approval in Settings.',
  },
  {
    promise: 'You set the limits.',
    proof:
      'Pairlens checks orders against your risk limits before sending them. The assistant cannot bypass those checks.',
  },
  {
    promise: 'The AI never gets your keys.',
    proof:
      'Your device uses your exchange keys to sign orders. The assistant gets the order details it needs.',
  },
]

export const PRIVACY = [
  {
    promise: 'You choose the provider.',
    proof:
      'Your device sends each prompt and relevant chart or account data directly to the AI provider you choose.',
  },
  {
    promise: 'Keys stay on your device.',
    proof:
      'Your keys stay in the system keychain on desktop or an encrypted vault in your browser. Pairlens never syncs them.',
  },
  {
    promise: 'You control chat sync.',
    proof:
      'Your conversation history stays on this device unless you turn on cloud sync for the assistant.',
  },
]

/** Said in bubbles under the six examples. */
export const ALSO_ASKED = [
  'Set an alert if ETH breaks 3,200',
  'Where are the liquidations stacked on BTC?',
  'When does NVDA report earnings?',
  'Find prediction markets on the next Fed decision',
  'What did I trade this week, and how did it go?',
  'Compare SOL and ETH over the last month',
  'Explain what the order book is showing',
  'Take me to the memecoin board',
]

export const FAQ: ReadonlyArray<FaqItem & { answer: string }> = [
  {
    question: 'Which AI should I start with?',
    answer:
      'In the browser, sign in with OpenRouter to try several models. On desktop, you can also use an eligible ChatGPT plan. To run a model on your computer, connect Ollama or LM Studio.',
  },
  {
    question: 'Can I use my ChatGPT, Claude or Grok subscription?',
    answer:
      'Choose Continue with ChatGPT in the desktop app. OpenAI sets eligibility and usage limits. To use Claude or Grok, connect an API key from Anthropic or xAI, or use OpenRouter.',
  },
  {
    question: 'Is there a free way to use the assistant?',
    answer:
      'Yes. Try a free model on OpenRouter, use a free Gemini or Groq API tier, or run a model locally. Providers set their own limits.',
  },
  {
    question: 'Does it trade without asking?',
    answer:
      'Only if you let it. An order comes as a card, and there you pick: just this one, this session, today or always, for practice orders or for live trades on one exchange. Change it in Settings → Risk management. After the assistant reads the web, it asks again in that conversation.',
  },
  {
    question: 'Does Pairlens collect my prompts?',
    answer:
      'Usage analytics can record which provider you connect if you opt in. They exclude prompts and replies. Chat history syncs to your Pairlens account only if you enable it.',
  },
  {
    question: 'How does Pairlens make money?',
    answer:
      'An exchange may pay us a referral fee when someone opens an account through Pairlens. We add no trading commission or AI fees.',
  },
  {
    question: 'What happened to Pairlens Intelligence?',
    answer:
      'We retired our hosted AI plan. The assistant now uses the provider or local model you connect. If you still have a plan, you can cancel it in Settings → Assistant.',
  },
]
