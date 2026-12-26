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
    text: 'Sign in at OpenAI and your ChatGPT plan answers. No key and no separate API bill.',
    hue: 'cyan',
  },
  {
    title: 'Sign in with OpenRouter',
    effort: 'One click',
    text: 'One account reaches GPT, Claude, Gemini, Grok and hundreds of open models, free ones included.',
    hue: 'iris',
  },
  {
    title: 'Paste an API key',
    effort: 'About a minute',
    text: 'From OpenAI, Anthropic, Google, xAI, Groq or DeepSeek. Checked before it is saved, then kept on your device.',
    hue: 'magenta',
  },
  {
    title: 'Run a model yourself',
    effort: 'Free',
    text: 'Ollama, LM Studio, llama.cpp, vLLM or any OpenAI-compatible server. Nothing leaves the computer.',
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
    promise: 'You confirm every order.',
    proof:
      'A proposal is a card with paper preselected. It goes out when you hold to confirm, or under a standing approval you granted and can take back in Settings.',
  },
  {
    promise: 'Your risk limits hold.',
    proof:
      'The code that sends orders enforces them, below the AI. No prompt, and no web page it reads, can move them.',
  },
  {
    promise: 'Your keys stay out of reach.',
    proof:
      'They live in your system keychain or encrypted vault, and only the connector signing the order reads them.',
  },
]

export const PRIVACY = [
  {
    promise: 'No relay.',
    proof:
      'No Pairlens server sees a prompt, an answer or a key. Your device talks to your provider, and that is the whole trip.',
  },
  {
    promise: 'Keys stay put.',
    proof:
      'In the system keychain on desktop, in your encrypted vault in a browser. Never uploaded, never synced.',
  },
  {
    promise: 'Chats stay local.',
    proof:
      'History lives on the machine you typed it on. Cloud sync for it is off until you switch it on.',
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
      "If you pay for ChatGPT, start there: in the desktop app, choose Continue with ChatGPT and sign in. Otherwise the shortest setup is OpenRouter: one click reaches GPT, Claude, Gemini, Grok and hundreds of open models. To start free, take a Gemini or Groq key. To keep everything on your machine, run a model in Ollama or LM Studio. You can connect several and switch from the assistant's header at any time.",
  },
  {
    question: 'Can I use my ChatGPT, Claude or Grok subscription?',
    answer:
      'Your ChatGPT plan, yes, in the desktop app: choose Continue with ChatGPT and sign in at OpenAI. OpenAI sets the limits and decides which accounts qualify. Claude and Grok plans, not today: Anthropic does not let Claude plans sign in to other apps, and xAI has not published terms for Grok plans yet. The models themselves all work, in the browser too, with an API key from OpenAI, Anthropic or xAI, or through one OpenRouter sign-in.',
  },
  {
    question: 'Is there a free way to use the assistant?',
    answer:
      'Yes, several. Gemini and Groq both have free API tiers, OpenRouter lists free models, and a local model through Ollama or LM Studio costs nothing but your own hardware. Free tiers are rate limited, which is fine for questions and thin for long research runs.',
  },
  {
    question: 'Does it trade without asking?',
    answer:
      "Not unless you tell it to. Every order starts as a card you confirm with press and hold. Tick Don't ask again and that becomes a standing approval, for paper trades or for live trades on one exchange, listed and revocable in Settings. Either way your risk limits hold, because they are enforced by the code that sends orders, below the AI.",
  },
  {
    question: 'What can Pairlens see?',
    answer:
      'Not your prompts, not the answers and not your key. Requests go from your device to your provider with no Pairlens server in between. If you opted in to anonymous usage data, we see that a provider was connected and which one, never what was asked.',
  },
  {
    question: 'How does Pairlens make money, then?',
    answer:
      'Not from AI and not from your trades. When someone opens a new exchange account through Pairlens, the exchange pays us a referral fee. There is no inference to buy and no commission on trades.',
  },
  {
    question: 'What happened to Pairlens Intelligence?',
    answer:
      'It was a paid plan that ran the assistant on models we hosted. We stopped selling it, and the assistant now runs on your own AI for free. If you still have a plan, you can cancel it under Settings, Assistant.',
  },
]
