---
title: Community plugin security
description: Anyone can submit a community plugin, and no review is an audit, so safety has to be structural. The AI review on every pull request, the seven checks between a pull request and a pane, and what each one means for the code you write.
group: builders
parent: plugin-sdk
order: 6
eyebrow: For builders
updated: 16 DEC 2026
readTime: 9 min read
---

Anyone with a GitHub account can submit a community plugin. Every submission
goes through an automated AI security review and a maintainer's read, and its
code stays public on GitHub for anyone to review. None of that is an audit, so
nothing about a user's safety rests on review. It rests on seven checks between
your pull request and the user's screen, each written on the assumption that
the one before it missed something.

This page walks that path in order: what each step stops, where it lives in the
source, and what it means for the code you write. The
[security model](/docs/security-model) covers the rest of the terminal.

## What a community plugin cannot do

Whatever its source says, a community plugin cannot:

- read exchange API keys, wallets, balances or positions
- place, cancel or route an order, or move funds between chains
- reach a host the user did not approve
- download code and run it
- put markup, styles or scripts on the page
- navigate the terminal or open a link unless the user just pressed something
  in its pane
- widen its own access in an update

## The review on your pull request

Every pull request that touches a community plugin folder gets an automated
security review. The **Community AI review** check sends the folder, and the
diff the pull request makes to it, to Claude. The model looks for data leaving
the user's machine that the listing does not explain, attempts to get around
the sandbox or the build checks, UI that impersonates an exchange or asks for
keys or seed phrases, a listing the code does not back up, and resource abuse.
It posts a verdict (pass, concerns or block) and its findings as a comment on
the pull request, and the check goes red on a block. A maintainer reads that
comment and the source before merging.

The review is built to read hostile code. It runs from the base branch, so a
pull request cannot change what the review does. Nothing from the pull request
is checked out, installed or run: the files are read through the GitHub API
and handed to the model as text, between delimiters the files cannot forge.
The model gets no tools, so text written to talk to it can at most bend its
verdict, never reach a secret, and the model is told to report any such text as
a high severity finding.

Bending the verdict is the risk that remains, which is why the review sits in
front of the seven checks below and not in place of any of them. Source:
`.github/workflows/community-ai-review.yml` and
`apps/registry/scripts/ai-review-community.ts`.

**For your code.** Ship readable source. Minified, encoded or obfuscated code
is one of the things the review is told to flag, and so is a comment addressed
to the reviewer.

## The path, step by step

| Step                                         | Runs in                   | What it stops                                                            |
| -------------------------------------------- | ------------------------- | ------------------------------------------------------------------------ |
| [1. Source checks](#1-source-checks)         | Pull request CI, registry | Code that runs at build time, imports from outside, refused capabilities |
| [2. Isolated build](#2-isolated-build)       | Registry                  | A build that reaches the signing keys or copies files into the output    |
| [3. Community signing](#3-community-signing) | Registry, terminal        | Bytes not built from the reviewed folder, and any route to full trust    |
| [4. Install sheet](#4-install-sheet)         | Terminal                  | Installing without knowing what the plugin sees and reaches              |
| [5. Sandbox](#5-sandbox)                     | The plugin's own worker   | Credentials, the page, unapproved hosts, code built from strings         |
| [6. Pane receiver](#6-pane-receiver)         | Terminal                  | Markup, runaway trees, actions nobody asked for                          |
| [7. Update consent](#7-update-consent)       | Terminal                  | Access that grows without the user saying yes                            |

## 1. Source checks

Before anything is built, the folder, the manifest and the source are checked,
and the source is parsed with the TypeScript compiler, a parser that executes
nothing. That order matters: `bun build` is not inert, and an import marked
`with { type: 'macro' }` runs the imported function on the machine doing the
build. Together the checks refuse:

- import attributes of any kind (`with { ... }`)
- `require`, `import.meta` and dynamic `import()`
- value imports from anywhere other than `@pairlens/plugin-ui` and files inside
  the submission folder
- `@jsx` and `// @bun` pragmas, which are bundler directives hiding in comments
- a `package.json`, a nested `tsconfig.json` or `bunfig.toml`, symlinks and
  dotfiles, any of which could steer where an import resolves
- `trading:*`, `rpc:solana`, `workflow:step-types` and `notification:channel`
  capabilities, and any pane not declared `"render": "remote"`

The same checks run on your pull request and again on the registry every time
it starts, so a folder that passed CI once is checked again before every build.
Source: `apps/registry/src/community-policy.ts`.

**For your code.** No npm dependencies. Put a helper you need in `src/`, or use
what `@pairlens/plugin-ui` exports.

## 2. Isolated build

The registry runs `bun build` in a child process with an empty environment and
macros off, writing into a fresh temporary folder. The signing keys are not in
that process. The build has to produce exactly one file: a second one would mean
a loader copied something in, and the plugin is refused.

The output is then scanned with es-module-lexer. A bundle that still imports
anything at run time, reads `import.meta` or contains a dynamic `import()` is
never signed. Size caps apply here too: 512 KB for any community plugin, and
64 KB compressed (brotli) for one with panes, runtime included.

## 3. Community signing

The registry signs the bytes it built with the Pairlens community key, and only
those: there is no upload endpoint, so it never serves community code it did
not build from the folder in the repo.

The public half of that key is pinned in the terminal as its own tier, and the
tier has a ceiling. A package signed with it is never offered the full-trust
grant, whatever its manifest asks for, so community code can never leave the
sandbox. The ceiling comes from the pinned key, not from anything the registry
says, so not even the registry can lift it.

The terminal also checks that the module declares the same id and version as
its listing, so one plugin cannot pass itself off as another.

## 4. Install sheet

Before a community plugin's code runs, the terminal shows a sheet: who
submitted it, the panes it adds, whether those panes can see the pair the user
is looking at, every host it can reach, and what it cannot do. The sheet says
that it comes from an outside developer, that it went through an automated AI
security review, that its code is public on GitHub, and that an automated
review is not a full audit.
The user's answer is recorded with the plugin.

The module the terminal then downloads must not ask for more than the listing
the user approved. If it does, nothing is installed.

**For your code.** Export the manifest you import from `manifest.json` rather
than a copy, so the listing and the module always agree.

## 5. Sandbox

Every community plugin runs in its own Web Worker, a separate JavaScript realm
from the page and from every other plugin. Before your module is imported, the
worker is stripped and locked:

- **Nothing to steal.** A worker has no DOM, no `localStorage` and no cookies,
  and the desktop app's keychain commands exist only on the page. `indexedDB`,
  `caches`, `BroadcastChannel`, `importScripts`, `WebTransport` and nested
  `Worker` and `SharedWorker` are removed, because a sub-worker would start
  with fresh, unguarded globals.
- **Guarded network.** `fetch`, `WebSocket`, `XMLHttpRequest` and `EventSource`
  are replaced with versions that only reach allowed hosts, and pinned so code
  cannot delete them to get the originals back. The allowed hosts are the
  intersection of `network.hosts` in your manifest and the hosts the user
  approved.
- **No code from strings.** `eval`, the `Function` constructor and its async and
  generator siblings, `setTimeout` and `setInterval` with a string body, and
  `URL.createObjectURL` are locked. The terminal refuses to load the module
  unless the worker confirms the locks hold. A literal `import()` cannot be
  locked, since it is syntax, which is why the registry refuses to sign a bundle
  that contains one. Neither stop depends on a Content-Security-Policy.

Source: `apps/terminal/src/lib/plugins/sandbox/`.

**For your code.**

- **Don't fetch at the top level of your module.** It runs with an empty
  allowlist, and your hosts apply only once the module has loaded. Fetch in
  `initialize`, in a capability call or in a pane.
- **Nothing persists in the worker.** State resets when the terminal reloads.
  Anything the user should keep belongs in manifest `config` fields.
- **Libraries that compile code from strings will throw `EvalError`.** Some
  template engines and code-generating schema validators do. Pick ones that
  don't.
- **There is no proxy.** Requests leave the user's machine from the worker, so
  the API has to answer cross-origin requests (an `Access-Control-Allow-Origin`
  header). An API that only works server to server will not work from a plugin.
- **A refused request throws `PluginNetworkDeniedError`** with the URL in the
  message. Usually the host is missing from `network.hosts`, or the user has not
  approved it yet.

## 6. Pane receiver

A pane renders in the worker with `@pairlens/plugin-ui` and streams a tree of
elements to the terminal. The terminal never loads the plugin's renderer. Its
own receiver parses every record field by field before anything is drawn:

- **A closed schema.** Every element has to be one of 25 Pairlens components.
  Anything else (a `div`, a `script`, a name it has never seen) stops the pane.
  Every property is rebuilt by its own check, and one the schema does not list,
  or that fails its check, is dropped. Links must be https with no credentials
  in them.
- **Budgets.** Node count, depth, update rate and update size are capped, and a
  heartbeat every 5 seconds catches a hung worker. A pane that breaks a budget
  stops and offers the user a retry, and the rest of the terminal carries on.
  The numbers are in [build a plugin pane](/docs/build-a-plugin-pane#budgets).
- **Actions need a press.** `openPair`, `openUrl` and `notify` go through only
  within 1.5 seconds of the user pressing something in the pane, one per press
  and 10 a minute. `openUrl` takes https links only and shows the user the
  domain before it opens anything.
- **Only the context it asked for.** A pane can learn the pair it follows (if
  it declared `workspace:active-pair` and the user approved it), the theme mode
  and the language. Never the wallet, never the account.
- **No secrets.** `TextField` has no password mode, because a plugin pane never
  asks for one.

Source: `apps/terminal/src/lib/plugins/remote-ui/` and
`packages/plugin-ui/src/schema.ts`.
[How plugin panes are sandboxed](/docs/plugin-pane-security) goes through this
step in depth: why panes render in the worker, every message that crosses the
boundary, and what the receiver does with each one.

## 7. Update consent

The sandbox enforces what the user approved, not what the latest manifest asks
for. An update that adds a host, a pane or access to the pair still installs,
but it runs inside the old grant: the new host gets no traffic and the new pane
does not mount. The Installed tab marks the plugin **Needs review**, and the new
access starts only after the user allows it and restarts.

Source: `apps/terminal/src/lib/plugins/plugin-consent.ts`.

## What this does not cover

Structure bounds what a plugin can reach. It cannot judge what the plugin does
with it, so these are worth knowing:

- **What a plugin sees, it can send.** The pair a pane follows, the plugin's own
  settings and the requests the terminal sends its capabilities can all go to
  any host the user approved for it. The install sheet lists both sides so the
  user can weigh them.
- **It can be wrong and look right.** A pane is drawn with Pairlens components,
  so it looks native, and its numbers are only as good as its source. The
  **Plugin** badge in the pane's header is the cue.
- **Delisting is not a kill switch.** Removing a plugin from the registry stops
  new installs and updates. Copies already installed keep running in their
  sandbox until each user uninstalls them.
- **Review is not an audit.** The AI review and the maintainer's read catch the
  obvious. A careful attacker can write code that looks harmless to both, which
  is why neither is what keeps users safe.

## Report a plugin

**It misbehaves inside the sandbox** (misleading data, a listing that lies,
spam): open an
[issue](https://github.com/Pairlens/trading-terminal/issues) on the repo.
Delisting is a revert away.

**It gets out of the sandbox** (reads something it should not, reaches a host
nobody approved, runs code on the page): that is a vulnerability in Pairlens,
not in the plugin. Report it privately through
[GitHub Security Advisories](https://github.com/Pairlens/trading-terminal/security/advisories/new),
not in a public issue.

## Related

- [Submit a community plugin](/docs/submit-a-community-plugin)
- [Build a plugin pane](/docs/build-a-plugin-pane)
- [How plugin panes are sandboxed](/docs/plugin-pane-security)
- [Security model](/docs/security-model)
