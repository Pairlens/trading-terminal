---
title: Publish to the registry
description: Sign your plugin, declare its network hosts, and publish it to the registry so anyone can install it.
group: builders
parent: plugin-sdk
order: 3
eyebrow: For builders
updated: 15 DEC 2026
readTime: 4 min read
---

Once your plugin passes conformance, publish it so it shows up in the in-app
Plugin Store.

## Sign your package

Plugins are Ed25519-signed. Generate a keypair, sign the package, and register
your public key. The terminal verifies the signature against pinned keys before
loading anything. An unsigned or tampered package will not run.

Keys carry a tier, and the tier caps the maximum privilege a package signed
with it can ever be granted. That is what makes the community tier safe to
install with one click: no key at that tier can produce a package that escapes
the sandbox, regardless of what its manifest asks for.

## Declare network hosts

Your manifest lists the exact hosts your plugin needs to reach. On desktop the
app builds a Content-Security-Policy from these declarations and the user
consents before any egress is permitted. Declare the minimum. A connector that
lists its exchange's API host is expected; one that lists a wildcard will be
treated with suspicion, and rightly.

## Publish

Push to the registry with your signing key. The listing carries your manifest,
capabilities, and declared hosts, so installers know exactly what they are
granting before they trust it.

## Or submit to the community tier

If your plugin does not need to place trades, the lower-friction route is a
pull request against
[Pairlens/trading-terminal](https://github.com/Pairlens/trading-terminal)
adding your source as a folder under
[`apps/registry/community/`](https://github.com/Pairlens/trading-terminal/tree/main/apps/registry/community).
There is no separate plugin repo and no upload: the PR is the submission and
the merge is the release. CI validates the submission and the registry builds
and signs it itself, so there is no key for you to manage. Community plugins
cannot declare `trading:*` capabilities (`trading:bridge` included) or
`rpc:solana`, which would hand them a node URL carrying the user's API key, and
they always run sandboxed.

This is the right path for indicators, themes, read-only data sources, and
panes. A community pane is a remote panel: you write it with
`@pairlens/plugin-ui`, it renders inside the sandbox, and the terminal draws it
from its own components. See [build a plugin pane](/docs/build-a-plugin-pane).
A React panel runs on the page and needs full trust, so it takes the
self-published path.

The registry parses your source before it builds it. Imports reach only
`@pairlens/plugin-ui` and files in your own folder, with no `require`, no
dynamic `import()` and no import attributes, and the build has to come out as
one module with nothing left to import. Check a submission locally with the
same script CI runs:

```bash
bun apps/registry/scripts/validate-community.ts <your-plugin-id>
```

Like any pull request to the terminal repo, a community submission needs a
signed Contributor License Agreement before it can be merged. The bot comments
on your first PR with a one-line instruction, you post it once, and the `cla`
check goes green. The
[contributing guide](https://github.com/Pairlens/trading-terminal/blob/main/CONTRIBUTING.md#contributor-license-agreement)
has the details, including the corporate route if your employer owns your work.

## Trust model

Non-bootstrap plugins install sandboxed. Full trust, meaning unrestricted
network and elevated APIs, is an explicit grant a user makes per plugin, never
the default. See the [security model](/docs/security-model) for how each layer
is enforced.
