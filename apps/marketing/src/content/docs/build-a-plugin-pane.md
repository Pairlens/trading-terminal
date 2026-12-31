---
title: Build a plugin pane
description: Give a community plugin a pane of its own. Write it with @pairlens/plugin-ui, and the terminal draws it from its own components while your code stays in the sandbox.
group: builders
parent: plugin-sdk
order: 4
eyebrow: For builders
updated: 31 DEC 2026
readTime: 5 min read
---

A community plugin can bring its own pane. You write a Preact component with
`@pairlens/plugin-ui`, and the terminal draws it next to the built-in panes,
in the same type, spacing and colours, in every theme.

Your code never runs on the page. That is what lets a plugin anyone can submit
show its own UI and still install with no trust grant.

## How it works

The pane renders inside your plugin's sandbox worker. Each render produces a
small tree of Pairlens elements (a stack, a table, a button) that streams to
the terminal. The terminal checks every element and every property against a
closed list of 25 components, then draws them with its own design system.

What that rules out is the point:

- **No CSS, markup or scripts of your own.** A property the terminal does not
  know is dropped. A tree that breaks the rules stops your pane, not the
  terminal.
- **No bloat.** The runtime is about 23 KB compressed and the whole plugin is
  capped at 64 KB, so there is no room for a UI framework of your own and no
  need for one.
- **No reach.** The pane sees what the user approved and nothing else: the
  pair it follows (if you ask), the theme mode and the language.

[How plugin panes are sandboxed](/docs/plugin-pane-security) explains this
design from a security point of view, message by message, and
[community plugin security](/docs/community-plugin-security) walks through
every check between your pull request and the pane on a user's board.

## Start from the example

[`pairlens-example-panel`](https://github.com/Pairlens/trading-terminal/tree/main/apps/registry/community/pairlens-example-panel)
is a working community plugin with one pane: Hacker News stories that mention
the pair on screen, with a count, a chart and a table. Copy the folder, rename
it to `<your-github-user>-<name>`, and change the data source. Its README is
the full reference.

## Declare the pane

Each pane goes in `contributes.panels` with `"render": "remote"`:

```json
{
  "id": "mentions",
  "render": "remote",
  "label": { "en": "HN mentions", "es": "Menciones en HN" },
  "icon": "MessagesSquare",
  "category": "ai-research",
  "requires": ["workspace:active-pair"]
}
```

`requires: ["workspace:active-pair"]` is the only context a pane can ask for,
and the install sheet tells the user about it. Labels carry their own
translations. A plugin can declare up to 8 panes.

## Write the component

Point JSX at the runtime in your `tsconfig.json`
(`"jsxImportSource": "@pairlens/plugin-ui"`), then map pane ids to components:

```tsx
import { definePanels, Stack, Stat, usePanePair } from '@pairlens/plugin-ui'

function Mentions() {
  const pair = usePanePair()
  return (
    <Stack gap="md">
      <Stat label="Following" value={pair ? pair.key : 'No pair'} />
    </Stack>
  )
}

export function createPlugin() {
  return {
    manifest,
    status: 'installed' as const,
    config: {},
    execute: async () => null,
    ui: definePanels({ mentions: Mentions }),
  }
}
```

**Components.** `Stack`, `Row`, `Grid`, `Separator`, `Text`, `SectionHeader`,
`Footnote`, `HeaderMetric`, `Stat`, `Badge`, `Progress`, `KeyValues`, `Table`
(up to 500 rows), `Chart` (bars, line or area, up to 1,000 points),
`Sparkline`, `Button`, `SegmentedControl`, `Select`, `Switch`, `TextField`,
`Empty`, `ErrorBanner`, `Skeleton`, `Spinner`, `Link` and `PairLink`.

In a `Table`, numbers, monospace text and centered or end-aligned columns
take the space they need. Other text columns share the remaining width.
Long labels and values in those columns truncate to fit.

Bars start at zero, even when every value is negative. A `null` in a `Chart`
or a `Sparkline` leaves a gap in the bars or breaks the line.

A `Stat`'s `hint` shows on hover only, so keep anything the reader needs in
visible text.

**Hooks.** `usePanePair`, `useThemeMode`, `useLocale`, `usePluginConfig`,
`useActions` and `useAsync`, plus the usual `useState`, `useEffect` and
friends, all from `@pairlens/plugin-ui`.

**Actions.** `openPair`, `openUrl` and `notify` work only right after the user
presses something in your pane: one action per press, ten a minute. A link
opens in the browser after the terminal shows the user its domain.

**Network.** `fetch` reaches the hosts in `network.hosts` that the user
approved at install, and nothing else. There is no proxy, so the API has to
answer cross-origin requests, and module top-level code gets no network at all:
fetch from the component, with `useAsync`.

## Budgets

A pane that goes over these stops and offers the user a retry:

| Limit             | Value                               |
| ----------------- | ----------------------------------- |
| Nodes in one pane | 2,000, nested at most 32 deep       |
| Text in one node  | 4,000 characters (cut, not refused) |
| Updates           | 30 a second, bursts of 60           |
| One update        | 256 KB                              |
| Heartbeat         | answered within 5 seconds           |
| Plugin size       | 64 KB compressed, 512 KB raw        |

The runtime batches renders, so an ordinary component never comes near the
update budget.

## Publish it

A pane ships through the community tier: a pull request against
[Pairlens/trading-terminal](https://github.com/Pairlens/trading-terminal) that
adds your folder under `apps/registry/community/`. Run the same check CI runs
first:

```bash
bun apps/registry/scripts/validate-community.ts <your-plugin-id>
```

On top of the community rules, a plugin with panes imports values only from
`@pairlens/plugin-ui` and its own files, builds to one module with no imports
left in it, and contributes no status bar items, settings pages, workflow steps
or notification channels.
[Submit a community plugin](/docs/submit-a-community-plugin) has the rest: the
folder layout, `store.json`, the checks on the pull request, and how updates
and delisting work.

## What users see

Installing shows a sheet with your panes, what they can see, every host the
plugin can reach, and what a community plugin cannot do. Each of your panes
carries a small Plugin badge in its header.

An update that asks for more (a new host, a new pane, the pair) still
installs, but it runs inside what the user approved before. The Installed tab
marks it for review, and the new access starts only once the user allows it.
