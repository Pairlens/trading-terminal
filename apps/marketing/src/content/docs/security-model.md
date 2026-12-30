---
title: Security model
searchTitle: 'Security model: keys stay on your device'
description: Nine security guarantees, each with the mechanism that enforces it and where to verify it in the source. Written for a security review rather than for a brochure.
group: institutions
order: 2
eyebrow: For institutions
updated: 30 DEC 2026
readTime: 10 min read
---

Pairlens is designed so the sensitive parts of a trading setup, keys and order
flow, never leave the operator's machine. This page states each guarantee and
how it is enforced, so a security review has something concrete to check against
the source rather than a marketing claim to take on faith.

| Guarantee                                       | Where to check                              |
| ----------------------------------------------- | ------------------------------------------- |
| Credentials never reach a Pairlens server       | [Credentials](#credentials)                 |
| No script that arrives as text runs in the page | [Scripts](#scripts-in-the-browser)          |
| No order routes through Pairlens infrastructure | [Order flow](#order-flow)                   |
| Third-party code cannot read keys or trade      | [Plugin isolation](#plugin-isolation)       |
| An AI agent from outside trades only by your OK | [Agents from outside](#agents-from-outside) |
| Only signed packages load                       | [Package integrity](#package-integrity)     |
| The app can only reach hosts you consented to   | [Network egress](#network-egress)           |
| User scripts cannot reach the network           | [Python execution](#python-execution)       |
| Nothing needs to leave your perimeter           | [Data residency](#data-residency)           |

Everything below is in the public repository except the optional App Server,
which by design holds no credentials and touches no exchange.

## Credentials

**Guarantee.** Exchange API keys and wallet private keys are never transmitted
to or stored on a Pairlens server, in any deployment, signed in or not.

**Enforcement.** On desktop they are written to the OS keychain (macOS
Keychain, Windows Credential Manager, Linux Secret Service) through Tauri
commands. From desktop 0.11, on macOS that is the data protection keychain,
which opens an item only to apps signed by us for that purpose. In a browser
they live in the credential vault: AES-256-GCM ciphertext in localStorage under a single data
key, which every protector the user enrolls (a vault password, a passkey via
PRF, or Touch ID on macOS) wraps a copy of. Enrolling a protector is a
precondition for storing the first credential, and a sealed vault throws
rather than reporting a value as absent.

The App Server has no schema for user exchange credentials, encrypted or
otherwise. There is no server-side credential store to audit, rotate, or
breach.

**Residual risk.** The browser vault resists reading secrets off disk, but not
code that runs inside the terminal's own page. The
[script policy](#scripts-in-the-browser) is there to keep such code out. It is a
second layer, not a proof. Desktop remains the strongest home for live-trading
secrets.

## Scripts in the browser

**Guarantee.** In a browser, the page that holds your vault runs the code of its
own build and the plugins you installed, and no script that arrives as text.

**Enforcement.** Every build writes a Content-Security-Policy into the page. It
allows the files of that build, names each script written into the page by its
SHA-256 hash, and allows the `blob:` addresses that verified plugin packages are
loaded from. The one outside address on the list is Cloudflare's, for the check on
a sign-in code. Suppose a display name or a news headline contained a script and a
bug in the terminal drew it as markup: the browser would still refuse to run it.
An automated test on every change tries the usual ways of getting a script in, in
Chromium and in WebKit, and expects all of them to fail. See
`apps/terminal/scripts/script-policy.ts`.

No other site can show the hosted terminal inside its own page either: it is sent
with `frame-ancestors 'none'`. If you host the build yourself, the script policy
comes with it, but that header has to come from your server. See
[self-hosting](/docs/self-hosting#serving-the-browser-build).

**Residual risk.** The policy decides what may run, not where the terminal may
connect. A plugin with full trust runs in the page and can do what the page can.
On desktop the list of hosts is enforced as well, see
[Network egress](#network-egress).

## Order flow

**Guarantee.** No order routes through Pairlens infrastructure.

**Enforcement.** Connector plugins hold the venue connections and sign requests
locally. The App Server has no exchange client and no venue credentials. The
market-data path is the same: WebSockets run from the operator's machine
directly to the exchange, with no relay.

## Plugin isolation

**Guarantee.** A third-party plugin cannot read credentials, place trades, or
reach the network beyond what it declared.

**Enforcement.** Non-bootstrap plugins run inside a Worker sandbox with a
network allowlist derived from their manifest. Full trust is an explicit,
per-plugin grant a user makes, never a default.

Community-tier plugins are clamped to the sandbox permanently. A community
plugin that requests main-app privileges is refused at install rather than
presented as a choice. Their code also loads under a stricter policy: `eval`,
the `Function` constructors, string timers and blob URLs are locked before the
module runs, and the terminal refuses to load the module unless the worker
confirms the locks hold. Dynamic `import()` is syntax and cannot be locked, so
the registry refuses any bundle that still contains one.

**Plugin panes.** A community plugin can bring panes without leaving the
sandbox. The pane renders in the worker with `@pairlens/plugin-ui` and streams
a tree of elements to the terminal, which validates every element, property
and URL against a closed schema and draws it with host components. Commit
rate, size, node count and depth are budgeted, a heartbeat catches a hung
worker, and actions such as opening a link need a recent user gesture and a
confirmation that shows the domain. See
[how plugin panes are sandboxed](/docs/plugin-pane-security) for the full
design.

**Consent.** The user approves a community plugin's hosts, panes and context
at install. The sandbox enforces the intersection of what the manifest
declares and what the user approved, so an update that asks for more runs
inside the old grant until the user reviews it.

**Build integrity.** The registry builds community source itself, and the
build cannot run that source. It is parsed with the TypeScript compiler first:
no import attributes (a bundler macro would execute at build time), no
`require`, no value imports from outside the submission folder other than
`@pairlens/plugin-ui`, and no `package.json`, nested `tsconfig.json` or
symlinks that could steer resolution. The bundler then runs in a child process
with an empty environment, so the signing keys are not in reach, and the
registry refuses any bundle that still imports something at run time. See
`apps/registry/src/community-policy.ts`.

**Residual risk.** Structure bounds what a community plugin can reach, not what
it does with what it is given: the pair a pane follows and the plugin's own
settings can go to any host the user approved for it. Delisting a plugin stops
new installs and updates, but copies already installed keep running in their
sandbox until the user removes them. Submissions require AI-agent-assisted security code review and a maintainer
acceptance decision under the [community plugin guidelines](/docs/community-plugin-guidelines).
This does not certify the plugin or replace the enforced boundaries.
[Community plugin security](/docs/community-plugin-security) walks the whole
path from pull request to pane.

The Python indicator runtime carries the same guard with a fixed allowlist
instead of a manifest-derived one. See [Python execution](#python-execution).

## Websites in the Web panel

**Guarantee.** A website opened in the [Web panel](/docs/web-panel) cannot call
the application, read its storage, or reach a credential.

**Enforcement.** Each page is a separate system webview with its own storage
profile. The desktop shell grants native commands to its own pages only: no
capability names a remote address, so every command a website sends is refused.
Reading goes one way. The shell runs scripts fixed at build time in the page and
gets text back, and the terminal treats that text as untrusted input.

Addresses that imitate an exchange or a wallet are stopped before they load.
macOS 13 and older offers no separate profile, so there websites and the terminal
share one. They remain separate origins, and the native commands stay refused.

## Agents from outside

**Guarantee.** An AI agent connected to the desktop app
([how it works](/docs/use-pairlens-from-your-agent)) cannot place an order that a
person has not allowed, one by one or ahead of time. It cannot read a credential, and
it cannot use a tool its switches do not allow. Nobody without a token gets an answer.

**Enforcement.** The listener starts with the first connected agent and binds
`127.0.0.1` only. It accepts one path and one method. A request that carries an
`Origin`, or a `Host` other than this computer, is refused before its token is
looked at, which shuts out web pages and DNS rebinding. Tokens are 256 random bits.
The app stores their SHA-256 and compares in constant time, and it logs nothing a
request carries.

The tools an agent may use are an allowlist in the code, and a tool that is new to
the assistant is not offered until it is filed there. An order leaves through the
same guarded path as every other, after a gesture on a card or under a permission
that names one agent, paper or one exchange, and how long. Only the card and
Settings can write that permission. No tool can, and a test reads the source to
keep it so. It counts for nothing until **Before you trade** is done, and what you
allowed the assistant does not count for an agent.

**Limits.** The agent stores its token in its own settings as plain text, so a
program that can read your files can use the terminal as that agent. It gets what
the switches allow, and the orders you let it place without asking. What an agent
reads leaves your computer for the company that runs its model.

## Package integrity

**Guarantee.** Only packages signed by a pinned key will load.

**Enforcement.** Plugin packages are Ed25519-signed and verified against
publisher keys pinned in the terminal before any code is evaluated. Keys carry
a tier, and the tier determines the maximum privilege a package signed with it
can ever be granted. The community tier has its own signing key and its own
ceiling.

## Network egress

**Guarantee.** On desktop, the application can only reach hosts that are either
part of the baseline or explicitly consented to.

**Enforcement.** The desktop shell builds a Content-Security-Policy at runtime
from the bundled connector baseline plus the hosts declared by installed
plugins, and injects it per web resource request. A user consents before a
plugin's hosts are added. A plugin declaring one API host cannot call a
different one.

For an air-gapped or tightly-controlled deployment, this is the layer to
inspect: the effective `connect-src` is the complete list of destinations the
application can reach.

In a browser there is no such list for the whole application. Sandboxed plugins
and Python scripts keep their own allowlists there, which their workers enforce.

## Data residency

Run standalone and nothing leaves the perimeter. Build with
`VITE_APP_SERVER_URL` explicitly empty, or set `PAIRLENS_STANDALONE=1` in dev,
and auth is off, cloud panels are hidden, and all persistence is local to the
machine.

With an App Server, what syncs is preferences, watchlists, workspaces, chart
layouts, alerts, workflows, the trade journal, and plugin settings. Assistant conversations, the notes you give
it about how you trade, and what you let it remember can join them, but only after
you turn that domain on: it is the one switch that ships off, and until you flip it
all three are written to the device they were typed on and nowhere else. Credentials never sync, under any switch.
The complete list is what the account data export returns, which is itself a
useful audit artifact: it is the definition of what is held.

AI features run on a provider the user connects, in standalone mode and
everywhere else, with inference calls going directly from the terminal to that
provider. AI provider keys are stored like exchange keys (OS keychain on
desktop, the vault in a browser) and are never synced. The one difference: a
browser profile with no vault yet may hold an AI key unencrypted, which the
terminal states where the key is entered. See
[Connect your AI](/docs/ai-providers#where-the-key-is-kept).

## Python execution

**Guarantee.** An indicator script can reach the candles it is given and the
package registries the runtime installs from, and nothing else on the network.

**Enforcement.** Scripts run in Pyodide inside a dedicated Web Worker with no
filesystem access outside their own script directory. That worker installs the
same network guard as the plugin sandbox, before Pyodide boots, over a fixed
allowlist: the terminal's own origin for the runtime assets, the pyodide CDN,
and PyPI's two hosts. Pyodide deliberately exposes the browser's APIs to Python
through its `js` module, so `js.fetch` is an ordinary call from a script and
has to be answered at this layer. There is no way to widen the list from a
script and no setting that opens it. Storage globals are removed on the same
pass, and sub-workers cannot be spawned, since a nested worker would start with
fresh unguarded globals.

This matters because indicators travel: a plugin can contribute them through
the `chart:indicator` capability, and a script exported from the workbench is
an installable plugin package. The code in that worker is not necessarily code
the operator wrote.

The desktop CSP is a second layer here, not the first one. `connect-src` is a
single list for the whole webview, so it necessarily contains every venue,
provider, and API the terminal talks to. It bounds the application; only the
worker's own allowlist bounds the worker.

Compute is capped at 10 seconds and package installs at 60. A runaway script
terminates the worker, which respawns. An environment that must not fetch
wheels at all should block the registries at the network layer and rely on the
packages built into the runtime.

## Auditability

The terminal, the connectors, the plugin system, the CLI, the registry, and the
desktop shell are all in the public repository under FSL-1.1-Apache-2.0, which
permits internal use of any kind, and every release converts to Apache 2.0 two
years after it ships. The chart engine is a separate MIT package.

The one component whose source is not yet published is the optional App Server,
which by design holds no credentials and touches no exchange. A deployment that
does not run it has nothing unpublished in its trust boundary.

## Related

- [Self-hosting and standalone mode](/docs/self-hosting)
- [How Pairlens works](/docs/architecture)
- [Publish to the registry](/docs/publish-to-registry) for the publisher side
  of the trust model
- [Community plugin security](/docs/community-plugin-security) for the
  community tier, check by check
