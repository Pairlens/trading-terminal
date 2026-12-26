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
  /** Overrides the destination when there is a routing service or local model. */
  seen?: string
  faq: ReadonlyArray<Question>
  near: ReadonlyArray<string>
}

const guide = { label: 'All the ways to connect', href: '/docs/ai-providers' }

const pasted = (who: string, where: string, extra = ''): Steps => ({
  question: 'How do I connect it?',
  answer: 'Add an API key.',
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
  text: `${who} bills you directly. Cost depends on the model and how much you use it. Pairlens adds no markup.`,
})

export const AI: Record<string, AiStory> = {
  'chatgpt-inference': {
    who: 'OpenAI',
    ask: 'Which subscription can I use?',
    lead: 'Sign in with an eligible ChatGPT plan in the desktop app. Ask it to read your chart or mark price levels without setting up an API key.',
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
      answer: 'Sign in with ChatGPT.',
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
    ask: 'Who offers a GPT API key?',
    lead: 'Connect an OpenAI API key to use GPT in Pairlens. Ask what changed in the order book or have it add an indicator to your chart.',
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
    ask: 'Who provides the key for Claude?',
    lead: 'Connect Claude with an Anthropic API key. Ask it to mark yesterday’s high and low, explain a price move or draft an order for review.',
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
    lead: 'Connect a Gemini API key from Google AI Studio. Try asking about a chart or comparing two markets within the free tier’s limits.',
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
    ask: 'Which AI comes from xAI?',
    lead: 'Connect Grok with your xAI API key. Ask it to read the order book, compare candles or explain an indicator on your chart.',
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
    ask: 'Which AI can I also run locally?',
    lead: 'Connect your DeepSeek API key to compare markets, check a price move or draft an order. You pay DeepSeek for the requests you make.',
    title: 'DeepSeek for trading, with your own key | Pairlens',
    description:
      'Use DeepSeek in Pairlens to compare markets, read charts and draft orders for review. Connect an API key or run a supported model locally.',
    cost: PER_USE('DeepSeek'),
    quirk: {
      name: 'Where your data goes',
      text: 'DeepSeek says it stores personal data in China. To keep model requests on your computer, use the Local model plugin with a compatible DeepSeek model.',
    },
    steps: pasted('DeepSeek', 'platform.deepseek.com'),
    faq: [
      {
        question: 'Can I run DeepSeek on my own computer?',
        answer:
          'Yes, if your computer can run the model. Load it in Ollama or LM Studio and connect it through the Local model plugin.',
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
    ask: 'Who runs open models for me?',
    lead: 'Use a Groq API key to try open models without running them on your computer. Ask what changed in the last few candles.',
    title: 'Use open AI models through Groq | Pairlens',
    description:
      'Connect a Groq API key and ask an open model to read your chart or explain a price move in Pairlens. Groq offers a free tier with usage limits.',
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
    lead: 'Connect one OpenRouter account to switch between GPT, Claude, Gemini and other models in the same conversation.',
    title: 'Switch AI models with OpenRouter | Pairlens',
    description:
      'Sign in with OpenRouter and run the Pairlens trading assistant on GPT, Claude, Gemini, Grok or hundreds of open models, free ones included. One click.',
    cost: {
      name: 'One balance for all of them',
      text: 'You top up OpenRouter once, and every model draws from it. Some models are free.',
    },
    quirk: {
      name: 'No key to copy',
      text: 'Choose Sign in with OpenRouter and approve the connection. Pairlens saves the key on your device.',
    },
    steps: {
      question: 'How do I connect it?',
      answer: 'Connect OpenRouter.',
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
    seen: 'OpenRouter forwards prompts.',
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
    ask: 'What can I run on my own computer?',
    lead: 'Start a model in Ollama or LM Studio and connect it to Pairlens. The model can analyze your charts on your own computer.',
    title: 'Trade with a local AI using Ollama or LM Studio | Pairlens',
    description:
      'Use Ollama, LM Studio, llama.cpp or vLLM to run your trading assistant locally. Connect Pairlens to a model on your computer and ask about your charts.',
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
      answer: 'Add your model server.',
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
    seen: 'Prompts go to your server.',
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
    lead: 'Connect Tavily so your assistant can look up market news and link to its sources. Try asking what happened after an earnings report.',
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
    lead: 'Ask your assistant to find similar events, such as other companies that cut their forecasts. Exa searches by meaning, even when the wording differs.',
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
