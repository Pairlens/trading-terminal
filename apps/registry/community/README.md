# Community plugins

Publish a Pairlens plugin by opening a **pull request against [Pairlens/trading-terminal](https://github.com/Pairlens/trading-terminal) that adds a folder to this directory** (`apps/registry/community/`). No accounts, no upload API, no separate plugin repo: the PR is the submission, the merge is the release. Fork the repo, add your folder, open the PR.

The public docs carry the full guide, and this file is the short version of it:

- [Submit a community plugin](https://pairlens.finance/docs/submit-a-community-plugin): the folder, `store.json`, the checks on your PR, updates and delisting.
- [Community plugin guidelines](https://pairlens.finance/docs/community-plugin-guidelines): usefulness, user experience, data integrity, performance, CLA and security review.
- [Build a plugin pane](https://pairlens.finance/docs/build-a-plugin-pane): components, hooks and budgets for a plugin with its own pane.
- [Community plugin security](https://pairlens.finance/docs/community-plugin-security): every check between your PR and a user's screen, and what each one means for your code.
- [How plugin panes are sandboxed](https://pairlens.finance/docs/plugin-pane-security): the Remote DOM design from a security point of view, message by message.

## How it works

1. Your plugin's **source** lives here, in the open. Reviewers (and users) see exactly what ships.
2. On every PR, CI validates the submission: manifest schema, store metadata, capability policy, namespace ownership, and that the source builds under the size cap.
3. When merged, the official registry **builds your source itself** at startup and signs the resulting bundle with the Pairlens **community key**. The registry never serves bytes it didn't build from this directory.
4. Terminals install community plugins after the user approves an install sheet that lists what the plugin can see and reach, badged **Community**, and run them **permanently sandboxed**: a Web Worker with a network allowlist from your manifest, and no `eval`, `Function` or remote `import()`. Community plugins can never read credentials, touch other plugins' data, or place trades, and the full-trust grant is never offered.
5. Your plugin gets a public page at `pairlens.finance/plugins/community/<plugin-id>`, built from `manifest.json` and `store.json`. That is the link to share.

## Submission layout

```
community/<plugin-id>/
  manifest.json   # standard plugin manifest (id, capabilities, network, config…)
  store.json      # store metadata (see below)
  tsconfig.json   # optional; only needed for JSX (see the pane example)
  README.md       # optional, recommended: "View source" in the store opens your folder
  LICENSE         # optional (or LICENSE.md)
  src/index.ts    # module entry (or src/index.tsx); must export `manifest` and `createPlugin`
  src/…           # more .ts, .tsx, .json, .md or .txt files
```

Nothing else is accepted in the folder: no `package.json`, no `node_modules`, no symlinks, no dotfiles, and no folder at the top other than `src`. At most 200 files and 2 MB, nested at most 8 levels deep. Export the manifest you import from `manifest.json` rather than a copy: the terminal refuses to install a module that declares more than its listing.

Reference submissions to copy. Each has a README that explains what it does and what it demonstrates:

- [`pairlens-example-panel/`](./pairlens-example-panel): **a plugin with its own pane.** Start here if your plugin shows something. Its README covers the components, hooks, budgets and what the user sees.
- [`pairlens-aurora-theme/`](./pairlens-aurora-theme): a theme, and the smallest of the three. Its README covers the variables a theme sets and how the chart gets its colours.
- [`pairlens-example-indicators/`](./pairlens-example-indicators): a data capability that ships Python chart indicators (`chart:indicator`). Its README covers how a script and its description fit together.

### store.json

| Field             | Required | Notes                                                          |
| ----------------- | -------- | -------------------------------------------------------------- |
| `githubUser`      | yes      | Your GitHub username (lowercase). Owns the plugin's namespace. |
| `category`        | yes      | One of the registry category ids (`themes`, `exchange`, …)     |
| `tagline`         | yes      | ≤ 140 chars, shown on the store card                           |
| `longDescription` | no       | Shown on the product page, in the store and on the site        |
| `homepage`        | no       | Your project URL                                               |
| `posterImage`     | no       | Absolute URL to a ≥128px square-ish brand mark                 |

## Try it locally

A registry on your machine builds your folder the way the official one does, and a development terminal trusts the key it signs with:

1. Run `bun run dev:registry` and note the address it prints, usually `http://localhost:3005`.
2. In another shell, run `bun run dev` and open the terminal.
3. In **Settings → Plugins**, choose **Custom registry**, accept the warning and enter that address.

Your plugin is now in the Plugin Store, and it installs with the same sheet and the same sandbox your users get. After you change the source, restart the registry, then uninstall the plugin and install it again, because the terminal keeps the copy it installed. Switch back to the official registry when you are done.

## Rules

- **Naming**: the folder name is the plugin id, and the id must start with `<githubUser>-` (e.g. `janedoe-volume-profile`). CI verifies the PR author owns the namespace. The `pairlens` namespace is reserved for maintainers.
- **Capabilities**: `trading:*` (orders, balances, positions, bridge) and `rpc:solana` are **not allowed** in the community tier. `workflow:step-types` and `notification:channel` are refused too, because their consumers render your components on the page. Market data, AI providers, themes, indicators and the rest are fair game.
- **Panes**: yes, as **remote panels**. Declare each one with `"render": "remote"` and build it with `@pairlens/plugin-ui` (see [`pairlens-example-panel/`](./pairlens-example-panel)). React panels, status bar items and settings pages run on the page and need full trust, so they are refused here. At most 8 panes, and a pane can ask for one piece of context: `workspace:active-pair`.
- **Sandbox contract**: your module runs in a Web Worker. No DOM, no `eval` or `new Function`, no imports of anything at run time, and network access only to the hosts declared in `manifest.network.hosts` that the user approved at install.
- **Imports**: values come only from `@pairlens/plugin-ui` and from files inside your folder. `import type` from any `@pairlens/*` package is fine, since types are erased. No `require` or `module`, no `import.meta`, no dynamic `import()`, and no import attributes (`with { ... }`): a Bun macro would run code on the registry while it builds your plugin, so the source is parsed and refused before it is ever built.
- **tsconfig.json**: only `compilerOptions`, `include` and `exclude`, and only compiler options that cannot change where an import resolves (`paths`, `baseUrl` and `extends` are refused). `jsxImportSource` must be `@pairlens/plugin-ui`.
- **Self-contained source**: `src/` must build standalone with `bun build` (the validator runs exactly what the registry runs) into one module with no imports left in it.
- **Repo checks**: your folder is part of the repo, so the repo's CI runs Prettier and ESLint over it too.
- **License**: by submitting you agree your plugin is published under the repo's license (FSL-1.1-Apache-2.0, see [LICENSE.md](../../../LICENSE.md)) and that the [CLA](../../../CLA/individual-cla.md) covers your submission.
- **Size**: built bundle ≤ 512 KB. A plugin with panes must also be ≤ 64 KB compressed (brotli), runtime included.
- **Updates**: bump `version` in `manifest.json` in a new PR. An update that asks for more (a host, a pane, the pair) installs but runs inside the user's old grant until they approve the rest in the Installed tab.
- **Delisting**: a PR that removes the folder (maintainers may delist at any time). Delisting stops new installs and updates; copies already installed keep running in their sandbox until each user uninstalls them.

Run what CI runs before opening the PR (`PR_AUTHOR` makes the validator check your namespace the way CI does):

```bash
export PR_AUTHOR=<your-github-user>
bun apps/registry/scripts/validate-community.ts <your-plugin-id>
bunx prettier --write apps/registry/community/<your-plugin-id>
bunx eslint apps/registry/community/<your-plugin-id>
```

## What review does (and doesn't) promise

Before merge, submissions and updates must meet the [community plugin guidelines](https://pairlens.finance/docs/community-plugin-guidelines), pass the CLA and applicable automated checks, and receive a security code review carried out by Pairlens maintainers with the help of AI agents. Contributors do not need to provide performance benchmarks or a separate security audit. This is **not a formal independent security audit** or a guarantee of safety. The enforced protections are structural: the sandbox, the network allowlist, the capability policy, the closed list of components a pane is drawn from, and the fact that the registry only serves code built from the source in this folder. Users see a "Community" badge, the plugin's GitHub user, and everything it can see and reach before installing. An update that asks for more runs inside the old grant until the user approves the rest.

Found a plugin that misbehaves inside the sandbox (misleading data, a listing that lies)? [Open an issue](https://github.com/Pairlens/trading-terminal/issues): delisting is a revert away. Found one that gets out of the sandbox (reads something it should not, reaches a host nobody approved, runs code on the page)? That is a vulnerability in Pairlens: report it privately through [GitHub Security Advisories](https://github.com/Pairlens/trading-terminal/security/advisories/new), not in a public issue.

## Want more than the community tier allows?

Trading capabilities, full-trust UI plugins, or private distribution are all supported through **self-hosted registries** with your own publisher key; see [`apps/registry/README.md`](../README.md). Users explicitly trust your key, and your plugins get the same rights as any official one.
