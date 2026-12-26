// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Nine ways to bring an AI, and two to let it read the web.
import type { Named, Question, Steps } from '../page'

export interface AiStory {
  /** Who gets the questions. */
  who: string
  ask: string
  lead: string
  title: string
  description: string
  /** What it costs to try. */
  cost: Named
  quirk: Named
  steps: Steps
  /** Where the answer to "Who sees my questions?" is not `Only ${who}.` */
  seen?: string
  faq: ReadonlyArray<Question>
  near: ReadonlyArray<string>
}

const guide = { label: 'All the ways to connect', href: '/docs/ai-providers' }

const pasted = (who: string, where: string, extra = ''): Steps => ({
  question: 'How do I connect it?',
  answer: 'One key.',
  steps: [
    {
      title: `Get a key from ${who}`,
      text: `You make it at ${where}. ${extra}`.trim(),
    },
    {
      title: 'Ask your question',
      text: 'Open the assistant and type. It keeps your question, and shows the ways to connect right under it.',
    },
    {
      title: 'Paste the key',
      text: 'It is tried before it is saved, so a wrong one is caught right away. Then your question sends itself.',
    },
  ],
  guide,
})

const PER_USE = (who: string): Named => ({
  name: 'You pay for what you use',
  text: `${who} bills you for each question, and most cost a few cents or less. Pairlens adds nothing and sells no plan.`,
})

export const AI: Record<string, AiStory> = {
  'chatgpt-inference': {
    who: 'OpenAI',
    ask: 'Which AI do I already pay for?',
    lead: 'If it is ChatGPT, you are done paying. Sign in, and your own plan reads the charts, draws the levels and answers the questions in your terminal.',
    title: 'Use your ChatGPT plan in a trading terminal | Pairlens',
    description:
      'Sign in with ChatGPT and let your own plan read charts, draw levels and research markets in the Pairlens desktop app. No API key and no second bill.',
    cost: {
      name: 'No second bill',
      text: 'It counts towards the limits of the plan you already have. OpenAI sets those, and the terminal links to the page that shows what is left.',
    },
    quirk: {
      name: 'Your password stays with OpenAI',
      text: 'You sign in on OpenAI’s own page, in your own browser. The terminal never sees your password or your codes.',
    },
    steps: {
      question: 'How do I connect it?',
      answer: 'Sign in.',
      steps: [
        {
          title: 'Get the desktop app',
          text: 'The sign-in comes back to your own computer, and a web page cannot receive that. The app is free.',
        },
        {
          title: 'Continue with ChatGPT',
          text: 'Your browser opens OpenAI’s page. Sign in, and allow Pairlens to use your plan.',
        },
        {
          title: 'Come back and ask',
          text: 'The terminal connects by itself and picks a model. You can change it above the chat.',
        },
      ],
      guide: {
        label: 'Which plans work',
        href: '/docs/use-your-ai-subscription',
      },
    },
    faq: [
      {
        question: 'Does every ChatGPT plan work?',
        answer:
          'OpenAI decides that. Some accounts and workspaces cannot use their plan in other apps. If yours is one of them, the terminal says so, and an OpenAI API key works instead.',
      },
      {
        question: 'Why not in the browser?',
        answer:
          'OpenAI sends you back to an address on your own computer after you sign in. An app can listen there, and a browser tab cannot. In the browser, use an OpenAI key or OpenRouter.',
      },
    ],
    near: [
      'openai-inference',
      'openrouter-inference',
      'tavily-search',
      'pairlens-core',
    ],
  },
  'openai-inference': {
    who: 'OpenAI',
    ask: 'Who makes GPT?',
    lead: 'OpenAI does, and with a key of your own its models work inside your terminal. They see your chart, your order book and your panels, and they can move them around.',
    title: 'OpenAI GPT models for trading, your own key | Pairlens',
    description:
      'Run the Pairlens trading assistant on GPT models with your own OpenAI API key. It reads charts, draws levels and researches. Your key stays on your device.',
    cost: PER_USE('OpenAI'),
    quirk: {
      name: 'A key is not a ChatGPT plan',
      text: 'OpenAI bills the two apart. If you have a plan and the desktop app, sign in with ChatGPT instead and skip the key.',
    },
    steps: pasted('OpenAI', 'platform.openai.com'),
    faq: [
      {
        question: 'Can I use my ChatGPT plan instead of a key?',
        answer:
          'Yes, in the desktop app. That is the ChatGPT plugin: you sign in at OpenAI, and there is no key to copy.',
      },
    ],
    near: [
      'chatgpt-inference',
      'anthropic-inference',
      'openrouter-inference',
      'exa-search',
    ],
  },
  'anthropic-inference': {
    who: 'Anthropic',
    ask: 'Who makes Claude?',
    lead: 'Anthropic does, and Claude is good company for a trader: it reads the whole screen, thinks before it speaks and shows you what it looked at.',
    title: 'Claude for trading, with your own Anthropic key | Pairlens',
    description:
      'Run the Pairlens trading assistant on Claude with your own Anthropic API key. It reads charts, draws levels and drafts orders you approve. Key stays local.',
    cost: PER_USE('Anthropic'),
    quirk: {
      name: 'Tell it how hard to think',
      text: 'A quick look at a chart needs no deep thought, and a plan for the week does. Set the effort above the chat, and change it in the middle.',
    },
    steps: pasted('Anthropic', 'console.anthropic.com'),
    faq: [
      {
        question: 'Can I use my Claude Pro or Max plan?',
        answer:
          'No. Anthropic keeps those plans to its own apps, so no other app can sign in to them. Claude works here with an Anthropic API key, or through OpenRouter.',
      },
    ],
    near: [
      'openrouter-inference',
      'openai-inference',
      'exa-search',
      'user-indicators',
    ],
  },
  'gemini-inference': {
    who: 'Google',
    ask: 'Which one is free to start?',
    lead: 'Google gives you a Gemini key without asking for a card. That is enough to find out if you like having an AI next to your charts.',
    title: 'Gemini for trading, free to start | Pairlens',
    description:
      'Run the Pairlens trading assistant on Google Gemini. The key from Google AI Studio has a free tier, it takes a minute, and it stays on your device.',
    cost: {
      name: 'Free, up to a point',
      text: 'The free tier has limits. They are fine for questions and tight for long research. After that you pay Google for what you use.',
    },
    quirk: {
      name: 'Mind the small print',
      text: 'On the free tier Google may use what you send to improve its products. On the paid one it does not.',
    },
    steps: pasted('Google', 'aistudio.google.com', 'No card needed.'),
    faq: [
      {
        question: 'Does Google AI Pro or Ultra work?',
        answer:
          'No. Those plans cover Google’s own apps. The key from Google AI Studio is a separate thing, and it is the one with the free tier.',
      },
    ],
    near: [
      'groq-inference',
      'openrouter-inference',
      'local-inference',
      'tavily-search',
    ],
  },
  'xai-inference': {
    who: 'xAI',
    ask: 'What is the one from X called?',
    lead: 'Grok, by xAI. Bring your key and it reads charts instead of posts: the candles, the book, your indicators, and whatever else is on the screen.',
    title: 'Grok for trading, with your own xAI key | Pairlens',
    description:
      'Run the Pairlens trading assistant on Grok with your own xAI API key. It reads charts, draws levels and researches markets. Your key stays on your device.',
    cost: PER_USE('xAI'),
    quirk: {
      name: 'Grok is not Groq',
      text: 'One letter apart, and two different companies. Groq runs open models very fast, and it has a plugin of its own.',
    },
    steps: pasted('xAI', 'console.x.ai'),
    faq: [
      {
        question: 'Can I use SuperGrok or X Premium?',
        answer:
          'Not yet. xAI has not published terms for using those plans in other apps, and we will not build on something that is not in writing. An xAI key works, and so does OpenRouter.',
      },
    ],
    near: [
      'groq-inference',
      'openrouter-inference',
      'anthropic-inference',
      'exa-search',
    ],
  },
  'deepseek-inference': {
    who: 'DeepSeek',
    ask: 'How cheap can an AI get?',
    lead: 'DeepSeek made its name by costing very little. If your assistant works all day, scanning and explaining, this is where the bill stays small.',
    title: 'DeepSeek for trading, with your own key | Pairlens',
    description:
      'Run the Pairlens trading assistant on DeepSeek with your own API key. Low cost for long research. It reads charts and drafts orders that you approve.',
    cost: PER_USE('DeepSeek'),
    quirk: {
      name: 'It lives in China',
      text: 'DeepSeek is a Chinese company, and its policy says that it keeps data there. If that matters to you, run one of its open models through another provider, or on your own computer.',
    },
    steps: pasted('DeepSeek', 'platform.deepseek.com'),
    faq: [
      {
        question: 'Can I run DeepSeek on my own computer?',
        answer:
          'The smaller versions, yes. Load one in Ollama or LM Studio and use the Local model plugin. Then nothing leaves your machine.',
      },
    ],
    near: [
      'local-inference',
      'openrouter-inference',
      'groq-inference',
      'tavily-search',
    ],
  },
  'groq-inference': {
    who: 'Groq',
    ask: 'Which one answers in a blink?',
    lead: 'Groq builds its own chips for one job: running open models fast. Ask what just happened on the chart, and the answer is there while it still matters.',
    title: 'Groq for trading: very fast AI answers | Pairlens',
    description:
      'Run the Pairlens trading assistant on Groq for very fast answers from open models. Free tier, your own key, and nothing stored on a server of ours.',
    cost: {
      name: 'Free, up to a point',
      text: 'Groq has a free tier with limits per minute and per day. After that you pay Groq for what you use.',
    },
    quirk: {
      name: 'Groq is not Grok',
      text: 'One letter apart, and two different companies. Grok is the model from xAI, and it has a plugin of its own.',
    },
    steps: pasted('Groq', 'console.groq.com', 'There is a free tier.'),
    faq: [
      {
        question: 'Which models does Groq run?',
        answer:
          'Open ones, such as Llama. The terminal reads the list from Groq, so new ones show up by themselves.',
      },
    ],
    near: [
      'gemini-inference',
      'xai-inference',
      'local-inference',
      'tavily-search',
    ],
  },
  'openrouter-inference': {
    who: 'OpenRouter',
    ask: 'What if I cannot choose one AI?',
    lead: 'Then take them all. One OpenRouter account reaches GPT, Claude, Gemini, Grok and hundreds of open models, and you switch between them in the middle of a chat.',
    title: 'OpenRouter in a trading terminal: hundreds of AIs | Pairlens',
    description:
      'Sign in with OpenRouter and run the Pairlens trading assistant on GPT, Claude, Gemini, Grok or hundreds of open models, free ones included. One click.',
    cost: {
      name: 'One balance for all of them',
      text: 'You top up OpenRouter once, and every model draws from it. Some models are free.',
    },
    quirk: {
      name: 'No key to copy',
      text: 'Press Sign in with OpenRouter and say yes. The key travels straight to your device, and nothing of ours sees it.',
    },
    steps: {
      question: 'How do I connect it?',
      answer: 'One click.',
      steps: [
        {
          title: 'Ask your question',
          text: 'Open the assistant and type. The ways to connect appear right under it.',
        },
        {
          title: 'Sign in with OpenRouter',
          text: 'Approve it on their page. In the desktop app you get a short code to paste back.',
        },
        {
          title: 'Pick a model, or do not',
          text: 'It starts on automatic, where OpenRouter chooses a model for each question.',
        },
      ],
      guide,
    },
    seen: 'Who you pick.',
    faq: [
      {
        question: 'Who gets my questions with OpenRouter?',
        answer:
          'OpenRouter, and the company behind the model you picked. No Pairlens server is involved.',
      },
    ],
    near: [
      'anthropic-inference',
      'openai-inference',
      'gemini-inference',
      'exa-search',
    ],
  },
  'local-inference': {
    who: 'your own computer',
    ask: 'What if nothing may leave my computer?',
    lead: 'Run the model yourself. Start Ollama or LM Studio, give Pairlens the address, and the whole conversation happens between two programs on your desk.',
    title: 'Trade with a local AI: Ollama, LM Studio | Pairlens',
    description:
      'Run the Pairlens trading assistant on a model on your own computer with Ollama, LM Studio, llama.cpp or vLLM. No key, no bill, and nothing leaves home.',
    cost: {
      name: 'Free, if your computer can take it',
      text: 'There is nobody to pay. A small model runs on a good laptop, and a clever one wants a strong graphics card.',
    },
    quirk: {
      name: 'Any server that speaks OpenAI',
      text: 'Ollama, LM Studio, llama.cpp, vLLM, LiteLLM, or the one at your company. If its address ends in /v1, it will probably work.',
    },
    steps: {
      question: 'How do I connect it?',
      answer: 'One address.',
      steps: [
        {
          title: 'Start your model',
          text: 'In Ollama or LM Studio. Pick one that can use tools, or it can talk about your chart but not touch it.',
        },
        {
          title: 'Give Pairlens the address',
          text: 'For Ollama that is http://localhost:11434/v1, and it is already filled in. For LM Studio, http://localhost:1234/v1.',
        },
        {
          title: 'Ask',
          text: 'The terminal reads the list of models and takes the first one. You can change it above the chat.',
        },
      ],
      guide,
    },
    seen: 'Nobody.',
    faq: [
      {
        question: 'Does it work in the browser?',
        answer:
          'Yes, if your server allows web pages to call it. The setup guide has the line for Ollama. The desktop app needs none of that.',
      },
      {
        question: 'Do prices and orders stay on my computer too?',
        answer:
          'Those go to your exchange, because that is where the market is. With a local model, nobody else gets the questions you ask about them.',
      },
    ],
    near: [
      'deepseek-inference',
      'groq-inference',
      'user-indicators',
      'pairlens-core',
    ],
  },
  'tavily-search': {
    who: 'Tavily',
    ask: 'Who looks it up for my AI?',
    lead: 'A model knows what it learned last year. With Tavily it can search the web before it answers, and tell you where it read it.',
    title: 'Tavily web search for your trading AI | Pairlens',
    description:
      'Give the Pairlens assistant web search with your own Tavily key. It looks up today’s news before it answers and shows its sources. Key stays on your device.',
    cost: {
      name: 'Some searches are free',
      text: 'Tavily gives every account 1,000 free credits a month, without a card. After that you pay Tavily for what you use.',
    },
    quirk: {
      name: 'Made for machines',
      text: 'It returns the part of a page that answers the question, instead of ten blue links. Your model reads less and answers sooner.',
    },
    steps: pasted('Tavily', 'app.tavily.com', 'No card needed.'),
    faq: [
      {
        question: 'Do I need this for the assistant?',
        answer:
          'Not if you connected ChatGPT, OpenAI, Claude, OpenRouter or Grok: they search the web themselves. It is for the AIs that cannot, such as Groq, Gemini, DeepSeek and local models, and for anyone who wants their own search engine.',
      },
    ],
    near: [
      'exa-search',
      'anthropic-inference',
      'openrouter-inference',
      'pairlens-intelligence',
    ],
  },
  'exa-search': {
    who: 'Exa',
    ask: 'Who searches by meaning?',
    lead: 'Exa finds pages that are about something, even when they use other words for it. Good for a question like “who else had this problem before?”.',
    title: 'Exa web search for your trading AI | Pairlens',
    description:
      'Give the Pairlens assistant web search by meaning with your own Exa key. It finds sources before it answers and lists them. Your key stays on your device.',
    cost: {
      name: 'Try it first',
      text: 'A new account at Exa starts with ten dollars of credit. After that you pay Exa for what you use.',
    },
    quirk: {
      name: 'Ask it the long way',
      text: 'It understands a sentence better than two keywords. That suits an AI, because an AI writes sentences.',
    },
    steps: pasted('Exa', 'dashboard.exa.ai'),
    faq: [
      {
        question: 'Tavily or Exa?',
        answer:
          'Either is enough. Tavily is good at today’s news, Exa at finding something you can only describe. You can have both and choose which one answers.',
      },
    ],
    near: [
      'tavily-search',
      'openai-inference',
      'anthropic-inference',
      'pairlens-intelligence',
    ],
  },
}
