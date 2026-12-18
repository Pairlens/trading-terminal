---
title: Use your AI subscription
description: Whether a ChatGPT, Claude, Grok or Gemini plan can power the Pairlens assistant, vendor by vendor, with the route that works today for each.
group: traders
parent: ai-copilot
order: 3
eyebrow: For traders
updated: 18 DEC 2026
readTime: 4 min read
---

The short version: a chat subscription and an API account are different
products at most AI companies, and only some companies let a plan sign in to
another app. Here is where each one stands, and what works in Pairlens today.

Checked on 18 December 2026. These rules belong to the vendors and they change.
When one does, this page changes with it.

| You pay for            | Can the plan power Pairlens? | What works today                      |
| ---------------------- | ---------------------------- | ------------------------------------- |
| ChatGPT Plus or Pro    | Not yet                      | An OpenAI API key, or OpenRouter      |
| Claude Pro or Max      | No                           | An Anthropic API key, or OpenRouter   |
| SuperGrok or X Premium | Not yet                      | An xAI API key, or OpenRouter         |
| Google AI Pro or Ultra | No                           | A Gemini API key (it has a free tier) |
| OpenRouter credit      | Yes                          | Sign in with OpenRouter               |

Setup for every route in the right-hand column is in
[Connect your AI](/docs/ai-providers).

## ChatGPT

**Not yet.** OpenAI offers a ChatGPT sign-in to other apps, which lets a Plus or
Pro plan cover the usage. Pairlens does not have it yet. Adding it to the
desktop app is on our list.

Until then, GPT models work through an OpenAI API key. OpenAI bills API usage
separately from a ChatGPT plan, so this is a second, pay-as-you-go balance at
platform.openai.com. For ordinary questions on a small model it comes to cents.

## Claude

**No.** Anthropic does not allow signing in to a Claude plan from another app.
That is their rule, and there is no route for us to build inside it.

Claude models work through an Anthropic API key from console.anthropic.com,
billed by usage and separately from a Pro or Max plan.

## Grok

**Not yet.** xAI has a sign-in that some tools use, but it has published no
terms for using a Grok plan in other apps. We will not ship a route a vendor
has not put in writing.

Grok models work through an xAI API key from console.x.ai.

## Gemini

**No.** Google AI Pro and Ultra cover Google's own apps. The Gemini API is a
separate product, and it is the generous one: a key from Google AI Studio has a
free tier, which is enough to try the assistant without paying anyone.

## OpenRouter

**Yes.** OpenRouter is built for this. One sign-in, no key to copy, and one
balance that reaches GPT, Claude, Gemini, Grok and hundreds of open models,
including free ones. If you want several labs' models without an account at
each, this is the shortest path.

## Free ways in

You do not need to pay for any of this to use the assistant.

- **Gemini API.** Free tier, from Google AI Studio.
- **Groq.** Free plan with open models served very fast.
- **OpenRouter.** Free models in the catalog.
- **A local model.** Ollama or LM Studio on your own hardware. Nothing leaves
  the machine.

Free tiers are rate limited. They are fine for questions and thin for long
research runs.

## Why Pairlens does not just include an AI

It did, as a paid plan. We stopped selling it. A second AI bill on top of the
one you already pay is a worse deal than using the first one, and a relay in the
middle is one more party that could see your questions. Now there is none.

Pairlens earns nothing from AI. When someone opens a new exchange account
through the terminal, the exchange pays a referral fee. There is no inference to
buy and no commission on trades.
