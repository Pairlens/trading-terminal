---
title: Self-hosting and standalone mode
searchTitle: Self-host a trading terminal
description: For teams evaluating Pairlens. No credential custody to review, nothing that has to leave your perimeter, asset classes you can remove at build time, and a licence that permits internal use.
group: institutions
order: 1
eyebrow: For institutions
updated: 28 DEC 2026
readTime: 8 min read
---

If you are evaluating Pairlens for a desk, a fund, or any team with a compliance
function, this is the page that matters. Four things are usually decisive:

**There is no credential custody to review.** Pairlens has no server-side store
of exchange keys, because keys never leave the machine that uses them. That
removes an entire category from your risk register rather than mitigating it.

**Nothing has to leave your perimeter.** The terminal is designed to run with
zero Pairlens infrastructure. Market data goes exchange to workstation; orders go
workstation to exchange.

**You can remove asset classes at build time.** A bank with no mandate to touch
memecoins can ship a build in which they do not exist and cannot be added back
by a user.

**The licence permits internal use of any kind.** Pairlens is source-available
under the Functional Source License, and every release converts to Apache 2.0
two years after it ships. You can read, audit, patch and build it yourself.

The rest of this page is how each of those works.

## What never leaves your machines

Regardless of how you deploy it:

**Exchange credentials** are stored on each machine, in the OS keychain on
desktop or the encrypted credential vault in a browser, and used only to sign
requests to the venue. There is no server-side credential store to secure,
audit, or breach.

**Market data** streams directly between each terminal and the exchange. No
Pairlens relay sits in the path.

**Orders** go straight from the machine to the venue over the venue's own API.

**Python strategies** execute in the local runtime. Your logic never leaves the
machine that runs it.

## Standalone mode

The optional App Server (Pairlens Cloud) provides sign-in, cross-device sync,
and the reference feeds no venue publishes about itself: news,
the economic and IPO calendars, insider filings, new listings, and the
aggregated liquidation clusters the futures risk board draws. None of it is
required. Build with `VITE_APP_SERVER_URL` explicitly empty, or set
`PAIRLENS_STANDALONE=1` in dev, and the terminal runs with auth off, cloud
panels hidden, and all persistence local to the machine. The panes that read
those feeds say the build has no server rather than reading as an empty week.

AI features work the same in standalone mode, because they never depended on a
server. Each user connects their own AI (a ChatGPT plan in the desktop app, an
OpenRouter sign-in, an API key from
OpenAI, Anthropic, Google Gemini, xAI, Groq or DeepSeek, or a model on a local
or internal server; Tavily or Exa for search), and inference calls go directly
from the terminal to that provider. For a desk that must keep prompts inside the
perimeter, the local or custom model route points at any OpenAI-compatible
endpoint you run. See [Connect your AI](/docs/ai-providers).

**Hosted AI is off unless you turn it on.** The terminal can also send AI
requests through an App Server's inference proxy, gated by account and plan.
Stock builds do not: the bundled Pairlens Cloud plugin declares no AI
capability. A deployment that runs its own App Server with that proxy can build
with `VITE_PAIRLENS_HOSTED_AI=1` to bring the hosted route, its sign-in gate and
its plan screens back.

## Excluding plugin families

There are two levels of control here, and picking the right one matters.

**The trader's level is the Plugin Store.** Every plugin Pairlens ships can be
uninstalled from its store page and installed again later straight from the
binary. Dropping an asset class is uninstalling its plugins: prediction markets
are Pairlens Predictions, Kalshi and Polymarket, and with those three gone
there is no prediction surface left in the terminal. Nothing needs a rebuild,
and nothing is permanent. See
[plugins](/docs/plugins-for-traders#dropping-an-asset-class).

**The deployment's level is the build.** When the decision is the
organization's rather than the user's, exclude the family so it is not in the
product at all. Not every desk wants every asset class: a bank may have no
business showing memecoin surfaces, and a crypto fund has no use for an
equities broker. Set `VITE_PAIRLENS_DISABLED_FAMILIES` at build time to a
comma-separated list of family ids and those plugins are never seeded, never
installed, never listed in the Plugin Store, and cannot be reinstalled by
anyone using that build. A stale ledger row from an earlier build is skipped
too, so flipping the switch on an existing install takes effect on the next
boot.

| Id            | Family             |
| ------------- | ------------------ |
| `cex-spot`    | Crypto Exchanges   |
| `cex-futures` | Crypto Futures     |
| `dex`         | On-Chain DEX       |
| `equities`    | Equities           |
| `predictions` | Prediction Markets |
| `ai-byok`     | AI Providers       |
| `themes`      | Themes             |

```bash
VITE_PAIRLENS_DISABLED_FAMILIES=predictions,dex
```

Two limits are deliberate. Core and Pairlens Cloud (family ids `core` and
`intelligence`) cannot be excluded, and asking
for them logs a warning and is ignored, because the shell does not boot without
them. And exclusion applies only to the plugins we ship: a third-party plugin
that happens to share a family is never uninstalled by a deployment switch,
because it is the user's, not ours. See
[plugins](/docs/plugins-for-traders#families).

## Your own plugin registry

The plugin registry ships in the same repo (`apps/registry`). Run a private
instance to curate exactly which connectors, AI providers, indicators, and
themes your team can install, then point terminals at it with
`VITE_REGISTRY_URL`.

Packages are cryptographically signed and verified against keys you pin, and
third-party plugins run sandboxed with an explicit list of network hosts they
may reach. A private registry
plus a pinned key set is how you get a fixed, reviewed plugin surface across a
desk.

## Build and distribute internally

Build the desktop app from source (Rust toolchain required) and distribute it
through your own channels. Everything needed to audit, reproduce, and patch
the build is in the public repository.

Production desktop builds must set `VITE_APP_SERVER_URL` in the environment of
`tauri build`. A bare production build defaults to standalone, which is either
exactly what you want or a surprise, depending on your deployment.

## Serving the browser build

`bun run build:terminal` leaves a static site in `apps/terminal/dist/client`. Serve
`_shell.html` for every address that is not a file.

**Send the page as it was built.** It carries a policy that names each of its
scripts by a hash, so a proxy that adds a script of its own (an analytics tag, a
toolbar) finds that script refused, and one that rewrites the page can stop the
terminal from starting.

**Add one header yourself.** `Content-Security-Policy: frame-ancestors 'none'`
keeps other sites from showing your terminal inside their page. A page cannot set
that for itself. `apps/terminal/vercel.json` has the full set we send. What the
policy guards against is in the
[security model](/docs/security-model#scripts-in-the-browser).

## Shared strategies without a shared server

A desk that wants everyone running the same indicators and strategies can ship
them as a plugin: export a Python script from the workbench, or package several
together, sign with your own key, and serve it from your private registry. Each
trader installs it, and each trader's copy still runs locally against their own
credentials.

## Build-time environment

Everything that shapes a deployment is set when you build the terminal:

| Variable                          | What it does                                                                                                         |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `VITE_APP_SERVER_URL`             | The App Server to talk to. Explicitly empty means standalone                                                         |
| `VITE_REGISTRY_URL`               | The plugin registry terminals install from                                                                           |
| `VITE_PAIRLENS_DISABLED_FAMILIES` | Comma-separated plugin families this build refuses to ship                                                           |
| `PAIRLENS_STANDALONE`             | Set to `1` in dev for a fully offline terminal: no auth, no cloud panels, local only                                 |
| `VITE_TURNSTILE_SITE_KEY`         | Cloudflare Turnstile site key for the sign-in security check. Unset: on only against Pairlens Cloud. Empty: off      |
| `VITE_TURNSTILE_BRIDGE_URL`       | The page that solves the check for desktop and localhost builds. Defaults to the hosted terminal's `/turnstile.html` |

## Where to look next

- [Security model](/docs/security-model) for the guarantee-by-guarantee
  breakdown
- [How Pairlens works](/docs/architecture) for where each piece of data lives
- [Registry](/docs/registry) for the distribution mechanics
