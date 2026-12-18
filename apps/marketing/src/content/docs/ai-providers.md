---
title: Connect your AI
description: The assistant is free and runs on an AI you bring. Sign in with OpenRouter, paste an API key, or point it at a model on your own machine. Setup, costs, and where the key is kept.
group: traders
parent: ai-copilot
order: 2
eyebrow: For traders
updated: 18 DEC 2026
readTime: 6 min read
---

Pairlens does not sell AI. The assistant, research reports and every other AI
feature run on a model you bring, and they cost nothing on our side. Requests go
from your device straight to the provider you picked. No Pairlens server is in
the path.

There are three ways to connect one. Pick whichever matches what you already
have.

| You have                                   | Use                         | Takes     |
| ------------------------------------------ | --------------------------- | --------- |
| Nothing yet, or an OpenRouter account      | Sign in with OpenRouter     | One click |
| An API key from a model provider           | Paste an API key            | A minute  |
| Ollama, LM Studio or your own model server | Use a local or custom model | A minute  |

Wondering about a ChatGPT, Claude or Grok plan? That has its own page:
[Use your AI subscription](/docs/use-your-ai-subscription).

## Ask first, connect second

You do not have to set anything up before you open the assistant. Type a
question. With no AI connected it stays in the thread, marked **Waiting for an
AI**, with the three choices under it. Connect one and the question sends
itself.

The same dialog opens from **Settings → Assistant → Connect your AI**, and from
the chip in the assistant's header.

## Sign in with OpenRouter

[OpenRouter](https://openrouter.ai) is one account in front of hundreds of
models from every major lab, GPT, Claude, Gemini and Grok included. It bills
your own OpenRouter credit and lists free models too.

1. Choose **Sign in with OpenRouter**.
2. Approve the request on OpenRouter's page.
3. Come back. The key arrives by itself and the assistant is ready.

In a browser the approval opens in a new tab that closes when it is done. In the
desktop app it opens your browser and shows a short code to paste back. A code
lasts ten minutes and works once.

Nothing of Pairlens sits in that exchange: the key is issued to your device and
stored like one you pasted.

## Paste an API key

An API key is a string from a provider's dashboard that lets a program use your
account, billed to you by that provider. Choose **Paste an API key**, pick the
provider, paste.

| Provider      | Get a key                           | Default model             | Free tier   |
| ------------- | ----------------------------------- | ------------------------- | ----------- |
| OpenAI        | platform.openai.com/api-keys        | `gpt-4o-mini`             | No          |
| Anthropic     | console.anthropic.com/settings/keys | `claude-sonnet-4-6`       | No          |
| Google Gemini | aistudio.google.com/apikey          | `gemini-3.8-flash`        | Yes         |
| xAI (Grok)    | console.x.ai                        | `grok-4.7`                | No          |
| Groq          | console.groq.com/keys               | `llama-3.3-70b-versatile` | Yes         |
| DeepSeek      | platform.deepseek.com/api_keys      | `deepseek-v4-flash`       | No          |
| OpenRouter    | openrouter.ai/keys                  | `openrouter/auto`         | Some models |

**The key is checked before it is saved.** A mistyped or revoked key is refused
on the spot with the provider's own message, instead of connecting and failing
on your first question.

**The model is yours to change.** Each provider has a model field. Type any
model id that provider offers.

A chat subscription is not an API account. A ChatGPT or Claude plan does not
include API usage, so a key is billed separately. See
[Use your AI subscription](/docs/use-your-ai-subscription).

## Use a local or custom model

Run the model yourself and nothing leaves your machine. Any server that speaks
the OpenAI chat API works: Ollama, LM Studio, llama.cpp, vLLM, a LiteLLM proxy,
a company gateway.

1. Choose **Use a local or custom model**.
2. Enter the server address. It ends in `/v1`.
3. Connect. The terminal reads the server's model list and picks the first one
   unless you typed a name.

| Server    | Address                     |
| --------- | --------------------------- |
| Ollama    | `http://localhost:11434/v1` |
| LM Studio | `http://localhost:1234/v1`  |

The API key field is optional. Leave it empty unless your server asks for one.

**Desktop app.** Works out of the box with a server on the same computer. A
server on another machine needs an `https://` address, and the first time you
add a new host the app asks you to restart once so the address is allowed.

**Browser.** A web page may only call a local server that allows it, so the
server has to accept the terminal's origin. For Ollama, start it with
`OLLAMA_ORIGINS=https://terminal.pairlens.finance`. In LM Studio, turn on CORS
in the server settings. Some browsers also ask before a page may reach your
local network, and a few refuse outright. If the browser cannot reach your
server, the connect dialog says so, and the desktop app is the reliable route.

Local models vary a lot in how well they call tools. The assistant drives the
chart and reads markets through tool calls, so pick a model that supports them.

## Web search, when you want it

Web search is optional and separate. Without it the assistant and research
reports work from market data. With it they can cite live sources.

Add one from **Settings → Assistant → Add web search**: Tavily or Exa, each with
its own key.

## Which AI is answering

The chip in the assistant's header names the provider in use. Click it to switch
between the ones you connected, or to manage them. You can connect several and
change mid-conversation.

## When your provider says no

A failed answer names the reason instead of a generic error:

- **Rejected key.** Revoked, mistyped or expired. **Fix settings** opens the
  provider.
- **Out of credit or over a limit.** Top up at the provider, or **Switch AI**.
- **Rate limited.** Wait a moment and retry, or switch.
- **Unknown model.** The model id set for that provider does not exist there.
- **Unreachable.** Your connection, or a local server that is not running.

## Where the key is kept

| Where you run Pairlens  | The key is stored                                              |
| ----------------------- | -------------------------------------------------------------- |
| Desktop app             | In the OS keychain, like an exchange key                       |
| Browser, with a vault   | Encrypted in your [vault](/docs/security-model) on this device |
| Browser, before a vault | In this browser without encryption, and the dialog says so     |

In the last case **Protect it with a vault** moves the key into an encrypted
vault in one step.

An AI key never leaves the device it was typed on. It is not part of
[cloud sync](/docs/settings#cloud-sync), so a second device asks for it again.
**Disconnect** deletes the stored key, and so does uninstalling the provider.

## Self-hosted and standalone

With no App Server configured, the terminal runs standalone: auth off, cloud
panels hidden, local persistence only. AI works exactly the same, because it
never depended on a server. See [self-hosting](/docs/self-hosting).

## If you had a Pairlens Intelligence plan

Pairlens used to sell a hosted AI plan under that name. It is no longer offered
and the terminal no longer routes questions through it. If your account still
has an active plan, **Settings → Assistant** shows it with a link to the billing
portal, where you can cancel.

## What is never sent

No AI request includes your exchange API keys or wallet private keys. Those live
in the OS keychain or your encrypted vault and are read only by the connector
signing an order.
