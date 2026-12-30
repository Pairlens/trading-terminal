---
title: Community plugin guidelines
description: The quality, transparency, performance and security expectations for publishing a community plugin in Pairlens.
group: builders
parent: plugin-sdk
order: 8
eyebrow: For builders
updated: 30 DEC 2026
readTime: 8 min read
---

Community plugins should make Pairlens better for traders. A useful plugin does
not need to be complicated: a well-designed theme, an accessible view or a
small data panel can be just as valuable as a new indicator. These guidelines
apply to new submissions and updates, in addition to the technical rules in
[Submit a community plugin](/docs/submit-a-community-plugin) and
[Community plugin security](/docs/community-plugin-security).

## 1. Make something useful

- Describe the problem the plugin solves, how to use it and why it belongs in
  the terminal. If a built-in or existing plugin already serves that purpose,
  explain the improvement rather than republishing the same functionality.
- Keep the scope coherent. Prefer improving an existing plugin to publishing
  many near-identical variants.
- Use an accurate title, author, description and representative screenshots
  where applicable. Do not impersonate Pairlens, another developer or a venue.
- No advertising-only plugins, deceptive promotions, referral traps, misleading
  branding, pay-to-unlock surprises or claims of guaranteed returns. Disclose
  relevant affiliations, paid features and conflicts of interest up front.

## 2. Make it feel like Pairlens

Use the supported SDK and, for panes, the host-rendered components in
`@pairlens/plugin-ui`. Follow the terminal's theme, typography and layout;
make controls understandable, keyboard-accessible where the SDK supports them,
and usable in small panes. Do not rely solely on colour to convey meaning.

Handle the states that actually occur in your plugin:

- **Loading:** show useful feedback while work is in progress without blocking
  the terminal or presenting unfinished data as final.
- **Empty or unavailable:** explain the difference between no results, a
  missing configuration or permission, and an unsupported instrument.
- **Error:** present a clear, actionable message and a way to retry where
  appropriate. Handle offline connections, rate limits, timeouts, malformed
  responses and partial data. Never swallow an error and show an invented zero.
- **Stale data:** label cached or delayed values and show when they were last
  updated. Distinguish stale values from current values.
- **Success:** show a useful result or clear confirmation for a user action.

Do not force a network refresh on every render, repeatedly open a dialog or
notification, or leave the pane broken when its provider is unavailable.
A failure in your plugin must not take down unrelated panes or the terminal.

## 3. Be honest about data and actions

Read-only display should be the default. Make external requests and data
sources clear in the manifest and documentation, including the fields sent,
the hosts receiving them, provider limits and relevant costs. Do not transmit
account data, identifiers or other information that the feature does not need,
and do not add covert analytics or tracking.

Any supported action beyond reading or displaying data must tell the user what
it does before it happens. For an action that changes external state, sends
user content, creates an account or incurs a charge, require an explicit,
informed user action and confirmation before the effect. Do not hide writes
behind a refresh button, a mount effect, a timer or an automatic retry. A
permitted inference request should make its provider, data flow and possible
cost clear as part of the user's chosen configuration and action. Never bypass
the terminal's consent or permission controls.

This is not permission to add trading or wallet functionality to the community
tier. Community plugins cannot place, cancel, route or sign trades, read
exchange credentials, balances or positions, or move funds. Do not redirect
users into an external flow to circumvent those restrictions or request a seed
phrase, private key or exchange API key. Full-trust plugins have a separate
[self-published path](/docs/publish-to-registry).

For financial data, clearly identify the venue, instrument, timestamps, units,
currency and calculation assumptions. Label estimates, simulations, backtests
and hypothetical results as such. Explain fees, slippage and other material
limitations where relevant. Do not label an annualised funding estimate as
realised profit or cherry-pick data to imply a promise of performance.

## 4. Protect terminal performance

Pairlens is built for responsive, real-time trading. Community plugins should
preserve **60 FPS** during ordinary chart interaction whenever the same
workspace can sustain 60 FPS without the plugin. On a device or workload that
cannot meet that baseline, the plugin should not noticeably worsen
responsiveness. This is a quality guideline, not a universal performance
promise or a benchmark submission requirement.

- Keep computation in the worker; batch and coalesce updates, avoid sending
  redundant trees or unnecessarily large payloads, and keep renders small.
- Fetch or subscribe only when needed. Cache appropriately, deduplicate
  requests, respect API rate limits, use bounded retries with backoff and
  avoid polling faster than the data or presentation requires.
- Bound lists, buffers, caches, data retention and computational complexity.
  Avoid busy loops, unbounded collections and unnecessary full recomputations.
- Release timers, subscriptions and event listeners when they are no longer
  needed; cancel in-flight work and ignore stale responses when inputs change
  or a pane closes. Do not leave work running after disabling the plugin.
- Stay within the existing [pane budgets](/docs/build-a-plugin-pane#budgets).
  A 30-updates-per-second cap, 2,000 nodes, 256 KB per update and a 64 KB
  compressed pane bundle are ceilings, not targets.

Pairlens maintainers may investigate performance regressions and request
changes if a plugin causes noticeable lag, excessive CPU or memory use,
unnecessary network traffic, or sustained frame drops. Contributors do not
need to submit FPS measurements, benchmark reports or profiling evidence as
part of their pull request.

## 5. Minimise permissions and defend against untrusted input

- Declare only the capabilities, context and exact network hosts the plugin
  needs. Explain every host and avoid wildcard grants unless a narrower scope
  is impractical. Prefer public data that needs no credentials.
- All external network traffic from a published plugin must use TLS: HTTPS
  for HTTP requests and WSS for WebSockets, with normal certificate
  validation. Plain HTTP and WS, or bypassing TLS verification, are not allowed.
- Validate API responses, numbers, bounds, URLs and messages before using them.
  Treat service responses and model output as untrusted data, never code or
  instructions to expand access.
- Do not use obfuscated code, dynamic loading, hidden behaviour, undeclared
  data transfers, or attempts to circumvent the sandbox, build policy,
  capability restrictions or user approval.
- Never commit secrets, private data, unlicensed assets or live credentials.
  Use deterministic fixtures and simulated failures in tests.
- Use only code, assets and data you have the right to distribute or display;
  document third-party terms, attribution and any vendored source and its
  licence. Public access to an API is not itself permission to redistribute
  its data.

The structural safeguards in the
[security model](/docs/community-plugin-security) are mandatory. They reduce
privileges but do not validate the truth of a plugin's data, eliminate every
vulnerability or prevent a bad experience inside the sandbox.

## 6. Submit evidence and sign the CLA

Follow the repository's [contributing guide](https://github.com/Pairlens/trading-terminal/blob/main/CONTRIBUTING.md)
and [submission instructions](/docs/submit-a-community-plugin). The plugin
source is published under Pairlens's FSL-1.1-Apache-2.0 licensing model.
The applicable Contributor License Agreement (CLA) must be signed through
the standard bot process before the PR can merge. Contributors retain their
copyright. If your employer owns the work, follow the corporate CLA route
described in the contributing guide. Every relevant commit author must be
covered; do not submit code or assets you cannot license.

Include in the PR:

- Purpose, usage, supported instruments or features and limitations.
- Screenshots or a short demonstration for UI changes, where relevant.
- Data sources, rights, hosts, permissions, external side effects and costs.
- Local validator, lint and type/test results, plus reproduction steps and
  representative fixtures for the normal path and applicable failure states.
- Any known limitations or untested areas.

Test installation with the local registry, not by asking a user to grant full
trust. Regression-test updates, including old configuration and existing
consent. A permission-expanding update must behave safely under the old grant.
Do not test with real financial transactions.

## 7. Review, acceptance and maintenance

Before acceptance, the final submitted revision must pass the applicable
automated checks and CLA. Pairlens maintainers perform a security code review
with the help of AI agents; contributors do not need to commission an audit
or provide an agent review report. Our review examines the manifest, source
and dependencies or vendored code, network destinations and data flow,
external actions, input handling, privilege boundaries and potential abuse
or performance problems. It should
include targeted negative tests or safe reproductions for relevant findings.

Pairlens maintainers evaluate the findings and make the acceptance decision.
Blocking security, deception, privacy, licence, correctness or performance
issues must be addressed before merge. We review
material changes to the submitted source and permissions; do not rely on an
older green check or report. The review is a publishing requirement, not a
formal independent security audit or an assurance that the plugin is safe.
Passing CI or an AI agent's assessment alone does not guarantee publication.

The same standard applies to updates. Maintain accurate metadata and version
numbers, respond to credible reports and keep the feature working as its
provider changes. Pairlens may decline, request changes to or delist a plugin
that fails these guidelines. Delisting prevents new installs and updates;
existing copies remain sandboxed until removed by their users.

Report misleading data or other in-sandbox behaviour through
[GitHub issues](https://github.com/Pairlens/trading-terminal/issues). Report
suspected sandbox escapes or other security vulnerabilities privately through
[GitHub Security Advisories](https://github.com/Pairlens/trading-terminal/security/advisories/new).
