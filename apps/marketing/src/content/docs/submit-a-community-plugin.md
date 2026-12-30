---
title: Submit a community plugin
description: Get your plugin into every Pairlens Plugin Store with one pull request. No signing key and no upload, because the registry builds your source and signs it for you.
group: builders
parent: plugin-sdk
order: 5
eyebrow: For builders
updated: 30 DEC 2026
readTime: 9 min read
---

The community tier is the shortest way into the Plugin Store. You open a pull
request against
[Pairlens/trading-terminal](https://github.com/Pairlens/trading-terminal) that
adds your plugin's source as one folder under
[`apps/registry/community/`](https://github.com/Pairlens/trading-terminal/tree/main/apps/registry/community).
The PR is the submission and the merge is the release. There is no account to
create, no package to upload and no key to manage.

Your source stays in the open, so anyone deciding whether to install your
plugin can read exactly what ships. Before submitting, read the
[Community plugin guidelines](/docs/community-plugin-guidelines): they define
the quality, transparency, performance and review requirements for acceptance.

## Community or self-published

There are two ways to ship a plugin, and the difference is what it is allowed
to do.

|                     | Community tier                                    | Self-published                                   |
| ------------------- | ------------------------------------------------- | ------------------------------------------------ |
| You submit          | A pull request with your source                   | A package from your own registry                 |
| Built and signed by | The Pairlens registry, with the community key     | You, with your own publisher key                 |
| Trading             | Never                                             | Yes, once a user grants it full trust            |
| Panes               | Remote panels, drawn by the terminal              | Remote panels, or React panels with full trust   |
| Runs                | Always in the sandbox                             | In the sandbox unless the user grants full trust |
| Users get it from   | The official Plugin Store, after an install sheet | Your registry, after they trust your key         |

Pick the community tier for panes, indicators, themes, read-only data sources
and AI providers. Pick [self-published](/docs/publish-to-registry) when you need
to place orders, render on the page, or distribute privately.

## What goes in the folder

```
apps/registry/community/<github-user>-<name>/
  manifest.json   the plugin manifest
  store.json      how the Plugin Store lists it
  tsconfig.json   optional, only for JSX
  README.md       optional, recommended: the store links to your folder
  LICENSE         optional (or LICENSE.md)
  src/index.ts    the entry (or src/index.tsx, not both)
  src/...         more .ts, .tsx, .json, .md or .txt files
```

That list is the whole allowlist. No `package.json`, no `node_modules`, no
dotfiles, no symlinks, and no folder at the top other than `src`. A submission
holds at most 200 files and 2 MB, nested at most 8 levels deep.

There are no npm dependencies either. Your code can import values from
`@pairlens/plugin-ui` and from files in your own folder, nothing else. If you
need a small helper library, put its source in `src/`. Type-only imports
(`import type`) from any `@pairlens/*` package are fine, because types are
erased before the build.

The entry exports `manifest` and `createPlugin`. Import the manifest from
`manifest.json` rather than retyping it: the terminal compares what the module
declares with the listing the user approved, and refuses to install a module
that asks for more.

```ts
import manifestJson from '../manifest.json'

export const manifest = manifestJson

export function createPlugin() {
  return {
    manifest: manifestJson,
    status: 'installed' as const,
    config: {},
    execute: async () => null,
  }
}
```

A plugin with panes adds `ui: definePanels({ ... })` to that object. See
[build a plugin pane](/docs/build-a-plugin-pane).

### manifest.json

The same manifest every plugin uses. These are the fields a submission has to
get right:

| Field                                      | Rule                                                                                                                                           |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                       | Equals the folder name. 2 to 64 lowercase letters, digits and dashes, starting with your GitHub username and a dash: `janedoe-volume-profile`. |
| `name`, `version`, `author`, `description` | Required. Bump `version` on every update.                                                                                                      |
| `capabilities`                             | What the plugin provides. Empty is fine for a plugin that only brings panes. See [what it may declare](#what-a-community-plugin-may-declare).  |
| `config`                                   | Required, `{}` when there are no settings. Each field becomes a setting the user can change.                                                   |
| `network.hosts`                            | Every host the plugin calls. Exact hostnames or one leading `*.` wildcard, no scheme, port or path, at most 64.                                |
| `contributes.panels`                       | Panes, each with `"render": "remote"`, at most 8.                                                                                              |

Declare the fewest hosts you can. Each one is listed on the install sheet, and
a reviewer will ask why a theme needs the network.

### store.json

| Field             | Required | What it is                                                                                             |
| ----------------- | -------- | ------------------------------------------------------------------------------------------------------ |
| `githubUser`      | yes      | Your GitHub username, lowercase. It owns the plugin's namespace.                                       |
| `category`        | yes      | One of `platform`, `exchange`, `broker`, `predictions`, `ai`, `intelligence`, `discovery` or `themes`. |
| `tagline`         | yes      | At most 140 characters. Shown on the store card.                                                       |
| `longDescription` | no       | The text on the plugin's product page, in the store and [on this site](#your-plugins-page).            |
| `homepage`        | no       | Your project's URL.                                                                                    |
| `posterImage`     | no       | Absolute URL of a square-ish brand mark, at least 128 px.                                              |

### tsconfig.json

You only need one for JSX. It may hold `compilerOptions`, `include` and
`exclude`, and the compiler options are limited to ones that cannot change where
an import resolves: `paths`, `baseUrl` and `extends` are refused, and
`jsxImportSource` must be `@pairlens/plugin-ui`. Copy the one in the
[example](https://github.com/Pairlens/trading-terminal/blob/main/apps/registry/community/pairlens-example-panel/tsconfig.json).

## What a community plugin may declare

Market data, `ai:inference`, `ai:web-search`, `chart:indicator` and
`theme:override` are all open, and so are panes. Four things are refused, each
for a reason:

| Refused                                                                     | Why                                                                                      |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `trading:orders`, `trading:balances`, `trading:positions`, `trading:bridge` | Nothing submitted by pull request routes an order, reads a balance or moves funds.       |
| `rpc:solana`                                                                | Its consumer is handed a node URL with the user's own API key in it.                     |
| `workflow:step-types`, `notification:channel`                               | Their consumers draw the plugin's own components on the page, which needs full trust.    |
| React panels, `contributes.statusBarItems`, `contributes.settings`          | They run on the page too. Use a remote panel, and manifest `config` fields for settings. |

The full list of capability ids is on the [Plugin SDK](/docs/plugin-sdk) page.

## Submit it, step by step

1. **Fork and copy a reference.** Fork the repo and copy the submission closest
   to what you are building:
   [`pairlens-example-panel`](https://github.com/Pairlens/trading-terminal/tree/main/apps/registry/community/pairlens-example-panel)
   for a pane,
   [`pairlens-aurora-theme`](https://github.com/Pairlens/trading-terminal/tree/main/apps/registry/community/pairlens-aurora-theme)
   for a theme, or
   [`pairlens-example-indicators`](https://github.com/Pairlens/trading-terminal/tree/main/apps/registry/community/pairlens-example-indicators)
   for Python chart indicators. Each folder has a README that explains what the
   plugin does and what it demonstrates. Don't start from
   `create-pairlens-plugin`: it scaffolds a React panel for the self-published
   path, which this tier refuses.
2. **Claim your namespace.** Rename the folder to `<your-github-user>-<name>`,
   use the same string as `id` in `manifest.json`, and put your username in
   `store.json`. The `pairlens` namespace is reserved for maintainers.
3. **Build it.** Write your capability or your pane.
   [Build a plugin pane](/docs/build-a-plugin-pane) has the components, hooks
   and budgets. To see it in a terminal, run `bun run dev:registry` and
   `bun run dev`, then point **Settings → Plugins → Custom registry** at the
   address the registry prints. The
   [community README](https://github.com/Pairlens/trading-terminal/blob/main/apps/registry/community/README.md#try-it-locally)
   has the steps.
4. **Run what CI runs.** From the repo root, after `bun install`:

   ```bash
   export PR_AUTHOR=<your-github-user>
   bun apps/registry/scripts/validate-community.ts <your-plugin-id>
   bunx prettier --write apps/registry/community/<your-plugin-id>
   bunx eslint apps/registry/community/<your-plugin-id>
   ```

   The validator is the code the registry itself runs before it builds: it
   checks the folder, the manifest, `store.json` and every import, then builds
   the plugin and measures it. `PR_AUTHOR` makes it check the namespace the way
   CI does. Prettier and ESLint run because your folder is part of the repo,
   and the repo's CI checks every file in it.

5. **Open the pull request** from your fork against `main`. Three checks
   matter:
   - **Community plugins** validates and builds the folders your PR changed,
     and checks the namespace: the `githubUser` in `store.json` must be the
     account that opened the PR.
   - **CI** runs the repo's format, lint, type and test checks.
   - **cla** waits for the Contributor License Agreement. On your first PR the
     bot comments with a one-line instruction, you post it once, and the check
     goes green. The
     [contributing guide](https://github.com/Pairlens/trading-terminal/blob/main/CONTRIBUTING.md#contributor-license-agreement)
     covers the corporate route if your employer owns your work.

   On a first contribution, GitHub may hold the checks until a maintainer
   approves the run.

6. **Review.** Pairlens maintainers review the final submitted code with the
   help of AI agents and decide whether it meets the
   [community plugin guidelines](/docs/community-plugin-guidelines). Address
   blocking findings before merge. The guidelines describe expectations for
   functionality, error states, transparency and performance; contributors do
   not need to submit performance benchmarks or a separate security audit.
   This is not a formal independent security audit; the enforced protections
   remain structural, as described in
   [community plugin security](/docs/community-plugin-security).
7. **Merge.** That is the release. The next time the official registry deploys,
   it builds your folder from source, signs the result with the community key,
   and lists it in the Plugin Store with a **Community** badge, your GitHub
   username and a link to your folder. The next time this site deploys, your
   plugin also gets [a page of its own](#your-plugins-page) here.

## Your plugin's page

Every community plugin has a public page at
`pairlens.finance/plugins/community/<your-plugin-id>`. It is the link to share:
it works for people who do not have the terminal yet, search engines find it,
and its button opens your plugin in the Plugin Store.
[Mentions Example](/plugins/community/pairlens-example-panel) shows what one
looks like.

Nothing on it is written by hand. It is built from the two files in your folder:

| On the page           | Comes from                                              |
| --------------------- | ------------------------------------------------------- |
| The name and its line | `name` in `manifest.json`, `tagline` in `store.json`    |
| What it does          | `longDescription`. Without one, the section is left out |
| The panels it adds    | The English `label` and `description` of each pane      |
| The sites it talks to | `network.hosts`                                         |
| The colors of a theme | `theme.previewColors`                                   |
| Who made it           | `githubUser`, with a link to your folder                |

Your text is shown as plain text, so Markdown, HTML and links in it do nothing.

## Ship an update

Change the code, bump `version` in `manifest.json`, and open a new pull
request. It goes through the same checks. Once it is merged and the registry has
deployed, terminals find the new version on their next update check, and each
user's update setting decides whether it installs on its own or waits for them.
A version that throws while it starts is not kept: that terminal goes back to the
one before it, and tries again with your next release.

An update that asks for more (a new host, a new pane, access to the pair) still
installs, but it runs inside what the user approved before. The Installed tab
marks the plugin **Needs review**, and the new access starts only after the user
allows it and restarts. Ship updates that still work with the old grant, and
nobody's pane breaks while they decide.

## Withdraw a plugin

Open a pull request that removes your folder. Maintainers can also delist any
plugin at any time, for example after a report.

Delisting takes a plugin out of the store and stops new installs and updates.
It does not reach into terminals that already have it: those copies keep running
in their sandbox until each user uninstalls them.

## License

By submitting, you agree that your plugin is published under the repository's
license, [FSL-1.1-Apache-2.0](https://github.com/Pairlens/trading-terminal/blob/main/LICENSE.md),
and that the [CLA](https://github.com/Pairlens/trading-terminal/blob/main/CLA/individual-cla.md)
covers your submission. Your files do not need the Pairlens license header that
the rest of the repo carries.

## When the validator says no

| Message                                           | What to change                                                                                     |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `namespace "…" is not owned by PR author`         | `githubUser` in `store.json` must be the account that opened the PR.                               |
| `manifest "id" must start with "…-"`              | Prefix the id, and the folder name, with your username and a dash.                                 |
| `"react" cannot be imported`                      | Build panes with `@pairlens/plugin-ui` and set `jsxImportSource` to it in `tsconfig.json`.         |
| `dynamic import() is not allowed`                 | A plugin is one module. Import the file statically.                                                |
| `built bundle still imports "…" at run time`      | Something reached a package that is not bundled. Use `import type`, or bring the code into `src/`. |
| `a plugin with panes must be at most 65536 bytes` | Cut dependencies you copied in. The runtime is about 23 KB of the 64 KB.                           |
| `capability "…" is not allowed`                   | That capability needs the [self-published path](/docs/publish-to-registry).                        |
| `community panels must set "render": "remote"`    | Add `"render": "remote"` to the pane in `manifest.json`.                                           |
| `compilerOptions.… is not allowed`                | Drop that option from `tsconfig.json`. Start from the example's.                                   |

## Related

- [Community plugin guidelines](/docs/community-plugin-guidelines)
- [Build a plugin pane](/docs/build-a-plugin-pane)
- [Community plugin security](/docs/community-plugin-security)
- [Registry](/docs/registry)
