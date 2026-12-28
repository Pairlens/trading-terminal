---
title: Publish to the registry
description: Sign your plugin, declare its network hosts, and publish it to the registry so anyone can install it.
group: builders
parent: plugin-sdk
order: 3
eyebrow: For builders
updated: 28 DEC 2026
readTime: 3 min read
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

## Bundle everything you run

Ship your code and its libraries in the package. Neither the desktop app nor the
terminal in a browser runs a script from another address. A panel that adds a
`<script src>` to the page, runs text through `eval` or shows another site in an
`<iframe>` is refused by the page's own policy. Requests to the hosts you declared
are fine: the rule is about code, not data.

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
and signs it itself, so there is no key for you to manage.

Community plugins always run sandboxed, and some capabilities are off limits.
`trading:*` is refused, `trading:bridge` included. So is `rpc:solana`, which
would hand the plugin a node URL carrying the user's API key, and so are
`workflow:step-types` and `notification:channel`, whose consumers draw the
plugin's components on the page.

Community plugins can bring panes as remote panels: you write them with
`@pairlens/plugin-ui` and the terminal draws them from its own components (see
[build a plugin pane](/docs/build-a-plugin-pane)). A React panel runs on the
page and needs full trust, so it takes the self-published path.

[Submit a community plugin](/docs/submit-a-community-plugin) has the folder
layout, `store.json`, the checks a pull request runs, the CLA, and how updates
and delisting work.

## Trust model

Non-bootstrap plugins install sandboxed. Full trust, meaning unrestricted
network and elevated APIs, is an explicit grant a user makes per plugin, never
the default, and never offered to a community-signed package. See the
[security model](/docs/security-model) for how each layer is enforced, and
[community plugin security](/docs/community-plugin-security) for the community
tier from pull request to pane.
