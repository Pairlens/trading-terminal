---
title: Connect your AI
searchTitle: Connect ChatGPT, Claude or a local AI
description: The assistant is free and runs on an AI you bring. Use your ChatGPT plan, sign in with OpenRouter, paste an API key, or point it at a model on your own machine. Setup, costs, choosing a model and its effort, and where the key is kept.
group: traders
parent: ai-copilot
order: 2
eyebrow: For traders
updated: 26 DEC 2026
readTime: 9 min read
---

Pairlens does not sell AI. The assistant, research reports and every other AI
feature run on a model you bring, and they cost nothing on our side. Requests go
from your device straight to the provider you picked. No Pairlens server is in
the path.

There are four ways to connect one. Pick whichever matches what you already
have.

| You have                                   | Use                         | Takes     |
| ------------------------------------------ | --------------------------- | --------- |
| A ChatGPT plan, and the desktop app        | Continue with ChatGPT       | A minute  |
| Nothing yet, or an OpenRouter account      | Sign in with OpenRouter     | One click |
| An API key from a model provider           | Paste an API key            | A minute  |
| Ollama, LM Studio or your own model server | Use a local or custom model | A minute  |

Wondering about a Claude, Grok or Gemini plan? That has its own page:
[Use your AI subscription](/docs/use-your-ai-subscription).

## Ask first, connect second

You do not have to set anything up before you open the assistant. Type a
question. With no AI connected it stays in the thread, marked **Waiting for an
AI**, with the choices under it. Connect one and the question sends
itself.

The same dialog opens from **Settings → Assistant → Connect your AI**, and from
**Connect AI** at the top of the assistant.

## Continue with ChatGPT

Desktop app only. Your ChatGPT plan answers, and there is no key and no separate
API bill.

1. Choose **Continue with ChatGPT**. Your browser opens OpenAI's page.
2. Sign in and allow plan usage for Pairlens.
3. Come back. The terminal connects by itself, picks a model and tells you which
   one answers from now on.

Your password and any verification code stay between you and OpenAI. The terminal
never sees them.

**Change the model.** The [chip at the top of the assistant](#choose-the-ai-its-model-and-its-effort)
lists the models OpenAI offers your account.

**See what you use.** OpenAI sets the limits, and they are shared with your other
apps that use the plan. **Manage usage**, in the dialog and in the panel where you
choose the model, opens that page in your ChatGPT settings.

**Sign out.** **Sign out** in the dialog ends the session at OpenAI and deletes it
from this computer. **Use a different account** replaces it.

If you signed in but left plan usage off, the dialog says so and offers to turn it
on. Some accounts and workspaces cannot use a plan in other apps. That is
OpenAI's decision, and an API key still works.

## Sign in with OpenRouter

[OpenRouter](https://openrouter.ai) is one account in front of hundreds of
models from every major lab, GPT, Claude, Gemini and Grok included. It bills
your own OpenRouter credit and lists free models too.

1. Choose **Sign in with OpenRouter**.
2. Approve the request on OpenRouter's page.
3. Come back. The key arrives by itself, and the terminal says which model
   answers from now on.

In a browser the approval opens in a new tab that closes when it is done. In the
desktop app it opens your browser and shows a short code to paste back. A code
lasts ten minutes and works once.

Nothing of Pairlens sits in that exchange: the key is issued to your device and
stored like one you pasted.

**You can start without paying.** An account that has never bought credit starts
on `openrouter/free`, which picks one of OpenRouter's free models for each
question. OpenRouter limits how many free requests you get per day, and free
models vary in how well they call tools. An account with credit starts on
`openrouter/auto`. Change the model at any time in the
[chip at the top of the assistant](#choose-the-ai-its-model-and-its-effort).

## Paste an API key

An API key is a string from a provider's dashboard that lets a program use your
account, billed to you by that provider. Choose **Paste an API key**, pick the
provider, paste.

| Provider                          | Get a key                           | Default model             | Free tier   |
| --------------------------------- | ----------------------------------- | ------------------------- | ----------- |
| [OpenAI](/plugins/openai)         | platform.openai.com/api-keys        | `gpt-6.2-sol`             | No          |
| [Anthropic](/plugins/anthropic)   | console.anthropic.com/settings/keys | `claude-opus-5-6`         | No          |
| [Google Gemini](/plugins/gemini)  | aistudio.google.com/apikey          | `gemini-3.8-flash`        | Yes         |
| [xAI (Grok)](/plugins/xai)        | console.x.ai                        | `grok-4.7`                | No          |
| [Groq](/plugins/groq)             | console.groq.com/keys               | `llama-3.3-70b-versatile` | Yes         |
| [DeepSeek](/plugins/deepseek)     | platform.deepseek.com/api_keys      | `deepseek-flash`          | No          |
| [OpenRouter](/plugins/openrouter) | openrouter.ai/keys                  | `openrouter/auto`         | Some models |

**The key is checked before it is saved.** A mistyped or revoked key is refused
on the spot with the provider's own message, instead of connecting and failing
on your first question.

**The model is yours to change.** Pick one from the provider's own list, in the
[chip at the top of the assistant](#choose-the-ai-its-model-and-its-effort). A
model that is not on the list can be typed in the provider's model field.

A chat subscription is not an API account. A ChatGPT or Claude plan does not
include API usage, so a key is billed separately, even next to a ChatGPT sign-in. See
[Use your AI subscription](/docs/use-your-ai-subscription).

## Use a local or custom model

Run the model yourself and nothing leaves your machine. Any server that speaks
the OpenAI chat API works: Ollama, LM Studio, llama.cpp, vLLM, a LiteLLM proxy,
a company gateway.

1. Choose **Use a local or custom model**.
2. Enter the server address. It ends in `/v1`.
3. Connect. The terminal reads the server's model list and starts with the first
   one unless you typed a name.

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

## Web search

OpenAI, Anthropic, OpenRouter, xAI and the ChatGPT plan can search the web
themselves, so with one of those connected the assistant and research reports
cite live sources with nothing else to set up. Nothing is searched until a
question needs it.

Pairlens sends the search as a request of its own, to the vendor's small model
(the model you picked, on a ChatGPT plan). That model reads the pages and hands
back short points with their sources. It sees the search and nothing else: not
your conversation, not your account, and it has no tools.

Searches are billed by the vendor. In December 2026 OpenAI and Anthropic ask $10
per 1,000 searches and xAI $5, plus the tokens of what is read. That is one or two
cents each time the assistant looks something up, and up to ten for a research
report at medium effort. OpenRouter passes on the price of whoever runs the search. On a ChatGPT plan it counts towards the
plan's usage.

Groq, Google Gemini, DeepSeek and local models have no search here. For those,
or if you prefer a dedicated search engine, connect [Tavily](/plugins/tavily) or
[Exa](/plugins/exa) from the web search button in **Settings → Assistant**, each
with its own key. Once one is connected, every search goes there. Without any search the
assistant works from market data and says so.

## Choose the AI, its model and its effort

The chip at the top of the assistant says who is answering: the provider's logo,
the model and how hard it thinks. Click it and the panel opens over the
conversation. The box you type in stays where it is.

- **The AI.** One tile for each AI you connected, and **+** to connect another.
- **The model.** The list comes from the provider, with the older models behind
  one row. OpenRouter has hundreds, so there you get a search, the ones you used
  lately, the newest, and the price per million tokens in and out.
- **The effort.** The steps inside the model you chose. Higher steps think longer
  before answering, take more time and cost more. Click a step, drag along them, or
  use the arrow keys. A model without this setting says so.

Every pick counts at once, for the conversation you are in and for new ones. Other
conversations keep the AI they had. Each AI remembers its last model, and each
model its last effort.

Changing mid-conversation is fine. The new AI reads the conversation so far to carry
on, and a line in the thread marks where it took over. If an answer is being
written, the change counts from your next question.

**Nothing here can leave you without an AI.** If a list does not load, the model in
use keeps answering. If a provider refuses your key, whoever answered before goes
on doing it until you fix the key.

These choices stay on the device you made them on.

## What a question costs

You pay your provider, so the terminal shows what each answer took. The figure is
under the answer, and a tap opens the tokens it read and wrote, how many of them
came from the cache, and how many requests it made. What the figure says depends on
the provider:

| Provider                 | What you see                                             |
| ------------------------ | -------------------------------------------------------- |
| OpenRouter, xAI          | The amount the provider reported                         |
| OpenAI, Anthropic        | An estimate from the prices they publish, marked "about" |
| ChatGPT plan             | Tokens. OpenAI does not tell other apps what is left     |
| Gemini, Groq, DeepSeek   | Tokens                                                   |
| A model on your computer | Tokens                                                   |

A model too new for our price list shows tokens as well, until we add it. Web
searches are billed on top, and so are the name each new conversation gets and a
[research](/docs/research-reports) report, which are work of their own.

The terminal also sends as little as it can. An answer can take up to 28 steps, and
every step sends the conversation again. Two things keep that small:

- **Only the tools the job needs.** About 40 everyday tools go along with every
  step. The other 70 or so wait until the screen or your question calls for them.
- **What was sent before is sent the same way.** Providers keep the beginning of a
  request for a few minutes and charge a fraction to read it again. Anthropic asks
  between a fortieth and a tenth of the normal input price, depending on the model.

Changing the AI, the model or the effort in the middle of a conversation makes the
provider read it once more from the start. So does a long pause. For a new subject,
a new conversation is the cheapest place to ask.

## When your provider says no

A failed answer names the reason instead of a generic error:

- **Rejected key.** Revoked, mistyped or expired. **Fix settings** opens the
  provider.
- **Out of credit or over a limit.** Top up at the provider, or **Switch AI**.
- **Rate limited.** Wait a moment and retry, or switch.
- **Unknown model.** The model id set for that provider does not exist there.
- **Declined.** The provider's own safety check stopped the answer. Ask it another
  way, or pick another model.
- **Usage limit reached.** Your ChatGPT plan has no room left for now. **Manage
  usage** opens your ChatGPT settings.
- **Sign-in ended.** A ChatGPT sign-in expired or was removed in ChatGPT. Sign in
  again and carry on.
- **Unreachable.** Your connection, or a local server that is not running.

## Where the key is kept

| Where you run Pairlens  | The key is stored                                              |
| ----------------------- | -------------------------------------------------------------- |
| Desktop app             | In the OS keychain, like an exchange key                       |
| Browser, with a vault   | Encrypted in your [vault](/docs/security-model) on this device |
| Browser, before a vault | In this browser without encryption, and the dialog says so     |

In the last case **Protect it with a vault** moves the key into an encrypted
vault in one step.

A ChatGPT sign-in is kept in the OS keychain too. It is renewed as you use it, and
its short-lived access token is never written to disk.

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
