---
title: How plugin panes are sandboxed
description: The Remote DOM design behind plugin panes, from a security point of view. Why plugin code never runs on the page, exactly what crosses the worker boundary, and how the terminal checks every message before it draws a pixel.
group: builders
parent: plugin-sdk
order: 7
eyebrow: For builders
updated: 16 DEC 2026
readTime: 9 min read
---

A pane is the riskiest thing a plugin can bring. Anything rendered on the
terminal's page shares the page's JavaScript realm: it can read the DOM, the
other panes, the auth token and the vault's ciphertext in `localStorage`, and on
desktop it can call the commands that reach the OS keychain. That is why a React
panel needs full trust, and why a community plugin can never have one.

A community plugin's pane takes a different route. **Its code never runs on the
page.** The plugin renders inside its own sandbox worker and sends the terminal
a description of what to draw, and the terminal draws it with its own
components after checking every part of it. This page explains that design,
which the terminal calls remote UI, piece by piece.

## The model

```
Plugin's sandbox worker: no DOM, no storage, guarded network, no eval

  your component       Preact and @pairlens/plugin-ui
  stand-in DOM         Remote DOM, custom pl-* elements only
  mutation records     batched by the runtime
        |
        |  worker to page: mutation records, intents
        |  page to worker: context, callback ids, plain values
        v
Terminal page: no plugin code, no Remote DOM

  session              budgets, heartbeat, gesture rules
  receiver             closed schema, every value rebuilt
  renderer             Pairlens components, text as text
```

The plugin writes JSX against `@pairlens/plugin-ui`. In the worker, Preact
renders it into a stand-in DOM from Shopify's
[Remote DOM](https://github.com/Shopify/remote-dom) library, made only of
custom elements such as `pl-table` and `pl-button`. Remote DOM turns each change
into a mutation record (insert a child, remove a child, update text, update a
property), and the runtime batches those records and posts them to the
terminal.

On the page, the terminal does not load Remote DOM or anything else from the
plugin. Its own receiver, written for hostile input, parses each record field by
field, keeps a copy of the tree, and hands it to a renderer that maps every
element to a Pairlens component. The plugin can say "a table with these rows".
It can never say "this pixel".

## Why not an iframe or a React panel

**A React panel on the page** is the model full-trust plugins use. It is fast
and flexible, and it puts the plugin in the same realm as everything worth
stealing. No sandbox survives that.

**An iframe**, the model VS Code uses for its webviews, isolates the plugin's
code but not its pixels. The plugin still writes its own HTML and CSS, so it can
draw a pixel-perfect copy of a Pairlens order ticket or a "re-enter your API
secret" form inside the frame, and every plugin ships its own UI framework and
styles that ignore the user's theme.

**Remote DOM** is the model Shopify uses for checkout extensions, and Raycast
runs its whole store on the same idea with its own renderer. The plugin
describes UI with the host's components and the host draws them. What a plugin
can show is a closed vocabulary the terminal chose, so the question "what can
a malicious pane draw?" has a short, fixed answer.

## What runs where

**In the worker:** your code, Preact, Remote DOM's stand-in DOM and the
`@pairlens/plugin-ui` runtime, all bundled into your plugin (the runtime is
about 23 KB compressed). The worker is the same sandbox every sandboxed plugin
gets: no real DOM, no storage, a network guard limited to the hosts the user
approved, and `eval` and the `Function` constructors locked before your module
loads. Drawing a pane gives a plugin no new powers.

**On the page:** no plugin code, and no Remote DOM either. A bug in a library
the plugin bundles cannot become a bug in the terminal, because the terminal
never runs that library. The contract between the two sides is one
dependency-free file, `packages/plugin-ui/src/schema.ts`, read by the worker
runtime, the registry's validator and the terminal alike.

## What crosses the boundary

Every message travels over `postMessage`, so only structured data crosses.
Functions, DOM nodes and event objects cannot.

**Worker to terminal**

| Message                    | What it carries                                       | Checked by                                                |
| -------------------------- | ----------------------------------------------------- | --------------------------------------------------------- |
| `ui-message` with `mutate` | A batch of Remote DOM mutation records                | The receiver, record by record                            |
| `ui-message` with `intent` | A request to open a pair, open a link or show a toast | The intent parser, then the gesture rules                 |
| `ui-message` with `error`  | The plugin's own error report                         | Cut to 240 characters, logged to the console, never drawn |
| `pong`                     | The answer to a heartbeat                             | The session's watchdog                                    |

A `ui-message` of any other kind stops the pane.

**Terminal to worker**

| Message      | What it carries                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `ui-mount`   | Which pane to render, and its context: the pair (only if approved), light or dark, the language, and the plugin's own settings |
| `ui-context` | The same context when it changes                                                                                               |
| `ui-invoke`  | A callback id and up to 4 plain values (strings, numbers, booleans or null; strings cut at 1,000 characters)                   |
| `ui-unmount` | The pane was closed                                                                                                            |
| `ping`       | The heartbeat                                                                                                                  |

**What never crosses:** the wallet you use (`workspace:active-wallet` is
deliberately not available to panes), your accounts, balances, positions or
orders, other panes' data, and anything from the page itself. Even callback
arguments, which come from the terminal's own components, are reduced to plain
values so an event object or a DOM node cannot leak into the worker by
accident.

A plugin does not have to use the runtime. It can call `self.postMessage` with
anything it likes, so the terminal treats every field of every message as
hostile, whoever built it.

## How the receiver checks a tree

The receiver is the single checkpoint. Nothing reaches React without passing
it.

- **A closed list of elements.** Every element must be one of 25 `pl-*` names.
  A `div`, a `script`, an `iframe` or a name the terminal has never heard of
  stops the pane.
- **A closed list of props, each with a kind.** Every element lists the props it
  takes and what each one is: one of a fixed set of words, a string with a
  maximum length, a finite number with a range, a boolean, an https URL, a pair
  key, or a capped array of rows, points or options. A prop that is not listed,
  or fails its check, is dropped.
- **Values are rebuilt, never passed through.** Every accepted value is a fresh
  copy built from the parts the check read, key by key. Getters, extra keys and
  objects shaped to look like something else never make it past the receiver.
  Attributes and event listeners in the records are ignored entirely.
- **Nothing that styles or positions.** There is no `style`, no `className`, no
  raw HTML or markdown, no images, no canvas, no SVG and no absolute
  positioning. Layout is chosen from tokens (`gap="sm"`, `tone="negative"`) and
  colours come from the active theme.
- **Text is text.** Strings render as React text nodes, never as markup, and a
  text node over 4,000 characters is cut.
- **Links are parsed.** A URL must be https with no user name or password in
  it, or it is dropped.
- **Structure is checked.** Node ids are unique, every parent exists and accepts
  children, every index is in range, and the tree stays under 2,000 nodes and 32
  levels deep.
- **Callbacks are ids.** In the worker, each function prop becomes a marker
  holding a slot id. The terminal keeps only the id and, when the user presses
  the control, posts the id back. No plugin function ever runs on the page.

## Budgets and failure

| Limit             | Value                               |
| ----------------- | ----------------------------------- |
| Nodes in one pane | 2,000, nested at most 32 deep       |
| Text in one node  | 4,000 characters (cut, not refused) |
| Updates           | 30 a second, bursts of 60           |
| One update        | 256 KB serialized                   |
| Heartbeat         | answered within 5 seconds           |
| Plugin size       | 64 KB compressed, runtime included  |

A pane that sends something invalid, updates too often, grows too large, stops
answering the heartbeat or crashes is stopped with a short message and a **Try
again** button. Only that pane stops. The board, the other panes and the
terminal carry on, and because the plugin runs off the main thread, a busy loop
in it cannot freeze the page.

## Actions need a press

A pane cannot act on the terminal on its own schedule. It can ask for three
things, and each request goes through only within 1.5 seconds of the user
acting on a control in that same pane, one request per action and at most 10 a
minute:

- **Open a pair** navigates the terminal to a pair the receiver parsed as a
  valid pair key.
- **Open a link** takes https links only, asks the user first with the domain
  on screen, and opens the system browser, never the terminal's own window.
- **Show a toast** is titled with the plugin's name, so it cannot pass for a
  message from the terminal, and is capped at 200 characters.

## Staying in its cell

The most realistic attack from a pane is not code, it is a convincing lie. The
design takes away the tools a lie needs:

- **The pane cannot draw outside its cell.** The vocabulary has no portals,
  overlays or positioned elements, so a pane cannot cover another pane or the
  terminal's own chrome.
- **The header is the terminal's.** The pane's title row is drawn by the board,
  and every plugin pane carries a **Plugin** badge there.
- **No secret inputs.** `TextField` is plain text capped at 200 characters,
  with no password mode, and there are no file pickers, so a pane cannot ask
  for a key in a field that looks like the real one.
- **No trading surfaces.** There is no order ticket component, and no intent
  that places or cancels an order. A community plugin cannot declare `trading:*`
  capabilities at all.

## What a pane can know

The context a pane receives is fixed and small: the pair it follows (only if
its manifest declares `workspace:active-pair` and the user approved it at
install), whether the theme is light or dark (never the colours themselves),
the language, and the plugin's own settings. Updates that ask for more context,
a new pane or a new host run inside the old grant until the user approves the
rest.

Anything a pane is given can be sent to the hosts the user approved for it. The
install sheet lists what each pane can see next to every host the plugin can
reach, so the user can weigh the two together.

## What this does not cover

- **Misleading content.** A pane drawn with Pairlens components looks native,
  and its numbers are only as good as its source. The **Plugin** badge is the
  cue, and delisting is the remedy.
- **Memory.** Browsers give no way to cap a worker's memory. The heartbeat
  catches a worker that stops answering, not one that is merely large.
- **Copies already installed.** Delisting stops new installs and updates, and
  does not reach copies already installed. See
  [community plugin security](/docs/community-plugin-security#what-this-does-not-cover).

## What it means for your code

- **Keep trees small.** Pass table rows and chart points as data to `Table` and
  `Chart` rather than building a node per cell.
- **Let the runtime batch.** It coalesces renders, so ordinary state updates
  never come near the update budget. A `setInterval` that re-renders 100 times
  a second does.
- **Actions belong in handlers.** Call `openPair`, `openUrl` and `notify` from
  an `onPress` or `onChange`, not from an effect: without a press, the terminal
  drops them.
- **Never ask for a secret in the pane.** Settings that hold one belong in
  manifest `config` fields, which the terminal draws itself.

## Where it lives in the source

| Part                                   | File                                                        |
| -------------------------------------- | ----------------------------------------------------------- |
| The contract: elements, props, budgets | `packages/plugin-ui/src/schema.ts`                          |
| Worker runtime (Preact and Remote DOM) | `packages/plugin-ui/src/runtime.ts`                         |
| Receiver                               | `apps/terminal/src/lib/plugins/remote-ui/remote-tree.ts`    |
| Session: budgets, heartbeat, intents   | `apps/terminal/src/lib/plugins/remote-ui/remote-session.ts` |
| Renderer                               | `apps/terminal/src/components/remote-ui/`                   |
| The worker sandbox                     | `apps/terminal/src/lib/plugins/sandbox/`                    |

## Related

- [Build a plugin pane](/docs/build-a-plugin-pane)
- [Community plugin security](/docs/community-plugin-security)
- [Security model](/docs/security-model)
