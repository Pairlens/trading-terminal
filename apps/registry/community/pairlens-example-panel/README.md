# Mentions Example: a community plugin with its own pane

This folder is the template for a community plugin that brings a pane. It shows Hacker News stories that mention the pair the pane follows: a count, a chart of mentions over time and the latest stories. Press a story and the terminal asks before it opens the link.

You can switch the range between 24 hours, 7 days and 30 days, and hide stories with fewer than 10 points. The plugin sees one thing from the terminal, the pair, and reaches one host, `hn.algolia.com`.

## What it demonstrates

- **A pane that follows the pair.** `usePanePair()` in `src/mentions-panel.tsx` hands over the pair, because the manifest asks for it and the user approved it.
- **A plugin that is only a pane.** `capabilities` is empty and `execute()` returns null. A pane needs no capability behind it.
- **Fetching from one declared host.** `src/hn.ts` calls the Hacker News search API, keeps each answer for a minute, and checks every field before the pane sees it.
- **Every state a pane can be in.** No pair yet, a ticker too short to search for, loading, an error with a retry, and an empty list all have their own look.
- **A full layout from stock components.** A number in the pane header, a range switch, stats, a bar chart and a table, with no CSS.
- **Leaving the terminal safely.** Pressing a story calls `openUrl()`, and the terminal shows the user the domain first.
- **Following the user's language.** Numbers and ages are formatted with `useLocale()`, and the pane's name has a Spanish version in the manifest.

## Make your own

Copy the folder, rename it to `<your-github-user>-<name>`, and change the data source. Everything below is what you need to know to get it through review and onto users' boards. The public docs cover the same ground at more length: [build a plugin pane](https://pairlens.finance/docs/build-a-plugin-pane), [submit a community plugin](https://pairlens.finance/docs/submit-a-community-plugin), [community plugin security](https://pairlens.finance/docs/community-plugin-security) and, for the security design of panes in depth, [how plugin panes are sandboxed](https://pairlens.finance/docs/plugin-pane-security).

## How a plugin pane works

Your pane never runs on the page. It is a Preact component that runs in your plugin's sandbox worker, built only from the components in `@pairlens/plugin-ui`. Each render produces a small tree of Pairlens elements (`pl-stack`, `pl-table`, `pl-button` and so on), which is streamed to the terminal. The terminal checks every element and every property against a closed list, then draws it with its own design system.

What that buys you and your users:

- **It looks native.** Your pane uses the same type, spacing, tables and controls as every other pane, in all 18 themes and both colour modes, with no CSS of your own.
- **It cannot reach the page.** No DOM, no script tags, no iframes, no styles. A property the terminal does not know is dropped. A tree that breaks the rules stops the pane, not the terminal.
- **It stays small.** The runtime is about 23 KB compressed and the cap is 64 KB, so there is room for your code and none for a UI framework of your own.

## The three files that matter

**`manifest.json`** declares the pane. `render` must be `"remote"`:

```json
"contributes": {
  "panels": [
    {
      "id": "mentions",
      "render": "remote",
      "label": { "en": "HN mentions", "es": "Menciones en HN" },
      "icon": "MessagesSquare",
      "category": "ai-research",
      "requires": ["workspace:active-pair"]
    }
  ]
}
```

`requires: ["workspace:active-pair"]` is how the pane learns which pair it follows. Leave it out and the pane gets no pair. The install sheet tells the user about it either way. `category` is one of `discovery`, `charting`, `trading` or `ai-research`. Labels carry their own translations, since a community plugin cannot add entries to the terminal's catalog.

**`tsconfig.json`** points JSX at the plugin runtime:

```json
"jsx": "react-jsx",
"jsxImportSource": "@pairlens/plugin-ui"
```

**`src/index.tsx`** maps each pane id to a component:

```tsx
import { definePanels } from '@pairlens/plugin-ui'

export function createPlugin() {
  return {
    manifest: manifestJson,
    status: 'installed' as const,
    config: {},
    execute: async () => null,
    ui: definePanels({ mentions: MentionsPanel }),
  }
}
```

## Writing the component

Import everything from `@pairlens/plugin-ui`: components, hooks (`useState`, `useEffect`, `useMemo`, ...) and the Pairlens hooks below. You cannot import React, `@pairlens/ui` or any other package at run time.

| Hook                 | What it gives you                                                    |
| -------------------- | -------------------------------------------------------------------- |
| `usePanePair()`      | The pair the pane follows (`key`, `base`, `quote`, `venue`), or null |
| `useThemeMode()`     | `light` or `dark`. Colours always come from the terminal             |
| `useLocale()`        | The terminal's language, for `Intl` formatting and your own strings  |
| `usePluginConfig()`  | Your manifest `config` values, as the user saved them                |
| `useActions()`       | `openPair(pair)`, `openUrl(url)` and `notify(message)`               |
| `useAsync(fn, deps)` | Runs an async function, drops stale results, gives you `reload`      |

### Components

| Group      | Components                                                              |
| ---------- | ----------------------------------------------------------------------- |
| Layout     | `Stack`, `Row`, `Grid`, `Separator`                                     |
| Text       | `Text`, `SectionHeader`, `Footnote`, `HeaderMetric`                     |
| Data       | `Stat`, `Badge`, `Progress`, `KeyValues`, `Table`, `Chart`, `Sparkline` |
| Controls   | `Button`, `SegmentedControl`, `Select`, `Switch`, `TextField`           |
| States     | `Empty`, `ErrorBanner`, `Skeleton`, `Spinner`                           |
| Navigation | `Link`, `PairLink`                                                      |

Callbacks keep their usual names (`onPress`, `onChange`, `onRowPress`). `Table` takes up to 500 rows, `Chart` up to 1,000 points. `TextField` has no password mode on purpose: a plugin pane never asks for a secret.

### Actions need a user action

`openPair`, `openUrl` and `notify` only go through within 1.5 seconds of a press, one per press, and at most 10 a minute. `openUrl` takes https links only, and the terminal shows the user the domain before it opens anything. A pane cannot navigate the terminal on its own.

### Network

`fetch` reaches only the hosts in `manifest.network.hosts`, and only the ones the user approved at install. There is no proxy, so the API has to answer cross-origin requests, and module top-level code gets no network at all: fetch from the component, with `useAsync`. Treat every response as untrusted input, the way `src/hn.ts` does.

### Budgets

A pane that breaks these is stopped and shows the user a retry button:

- 2,000 nodes and 32 levels of nesting in one pane, 4,000 characters per text node
- 30 updates a second sustained (bursts of 60), 256 KB per update
- the worker must answer a heartbeat every 5 seconds

The runtime batches renders for you, so an ordinary component never comes near the update budget. A `setInterval` that re-renders 100 times a second does.

## What the user sees

Installing a plugin with a pane shows a sheet that names the panes, says whether they can see the pair you are looking at, lists every host the plugin can reach, and says what it cannot do. Each pane carries a small Plugin badge in its header.

When an update asks for more (a new host, a new pane, the pair), it still installs, but it runs inside what the user approved before. The Installed tab marks the plugin as needing review, and the extra access starts only once the user allows it.

## Checks before you open the PR

[Try the plugin in a local terminal](../README.md#try-it-locally) first, then run:

```bash
export PR_AUTHOR=<your-github-user>
bun apps/registry/scripts/validate-community.ts <your-plugin-id>
bunx prettier --write apps/registry/community/<your-plugin-id>
bunx eslint apps/registry/community/<your-plugin-id>
```

The validator runs exactly what CI and the registry run, and the repo's CI also runs Prettier and ESLint over your folder. On top of the community rules in [`../README.md`](../README.md), a plugin with panes must:

- declare every pane with `"render": "remote"` (at most 8 panes)
- import values only from `@pairlens/plugin-ui` and from files in its own folder
- build to one module with no imports left in it, at most 64 KB compressed
- contribute no status bar items, settings pages, workflow steps or notification channels
