---
title: How Pairlens works
description: Follow an order from your device to your exchange. See where Pairlens stores your keys, how a VPN fits in and what you can sync.
group: get-started
order: 6
eyebrow: Get started
updated: 27 DEC 2026
readTime: 5 min read
---

Pairlens runs on your device, whether you install the desktop app or open
the terminal in a browser.

## The shape of it

The terminal connects directly to your exchange or broker for live prices.
When you place an order, the connector signs the request on your device and
sends it to the exchange. No Pairlens server handles the order or receives
your exchange credentials.

```
   Your machine                          The exchange
   ────────────                          ────────────
   Pairlens  ──── live prices ──────────  Binance, Coinbase,
             ──── your orders ──────────  Alpaca, Kalshi, ...
   Your keys
   (never leave)
```

**Your keys stay on your device.** The desktop app uses your operating
system's keychain. The browser uses an encrypted vault. Keys stay out of
account sync. See [how credentials are stored](/docs/security-model#credentials).

**You can use your own VPN.** Pairlens uses your device's network connection.
Check your exchange's VPN policy and any IP restrictions on your API key.
If you route exchange traffic through a VPN, the exchange sees the VPN's
public IP address.

**A Pairlens account is optional.** You can chart prices and trade with the
optional services turned off.

## What each piece does

**The terminal.** The app itself, in your browser or on your desktop. It draws
everything, runs the AI assistant's logic, and hosts the plugins below.

**Connectors.** One small module per exchange, and the only code in the whole
system allowed to talk to a venue. Connecting an account means handing your key
to that one connector, which uses it to sign requests to that one exchange and
nothing else. Adding a venue means adding a connector, which is why the venue
list can grow without a new release. See [connectors](/docs/connectors).

**The strategy engine.** The maths behind signals and indicators. Pure
calculation over price history you already have, with no network access at all.

**The Python runtime.** If you write your own indicators or strategies, they run
inside the terminal on your machine, never on a server. See
[Python scripts](/docs/python-scripts).

**The App Server (optional).** A small backend that does three things: email
sign-in, syncing your layouts between devices, and serving reference data no
exchange publishes about itself, such as news, earnings and economic calendars,
insider filings and aggregated liquidation data. AI is not one of them: the
assistant talks to the [AI you connected](/docs/ai-providers) directly.

It never stores exchange credentials, and it never connects to an exchange on
your behalf. Every price you trade against reaches you from the venue directly.
You can run without it entirely.

## Where your data lives

| What                           | Where it is kept                                             |
| ------------------------------ | ------------------------------------------------------------ |
| Exchange keys and wallets      | Your OS keychain on desktop, an encrypted vault in a browser |
| Price history and order books  | In memory on your machine, rebuilt live from the exchange    |
| Workspaces, watchlists, alerts | Your device, plus your account if you sign in                |
| Trade journal                  | Your account, once you sign in                               |
| Python scripts                 | Your device                                                  |
| Bot activity logs              | The machine running the bot                                  |
| Assistant conversations, notes | Your device. Syncing them is off until you turn it on        |

The pattern: local by default, synced only when you ask, and credentials never
either way.

## Plugins, briefly

Almost everything in Pairlens arrives as a plugin: venues, AI providers, panels,
indicators, themes. Each one declares what it can do, and the terminal picks a
provider for each job at runtime. That is why installing a plugin can add a
whole exchange or a new panel without waiting for an app update.

Plugins you install yourself run in a sandbox with a network allowlist, and
every package is cryptographically signed. See
[plugins](/docs/plugins-for-traders) for the trader's view and the
[security model](/docs/security-model) for the guarantees.

## For builders

The technical version of this page lives in the repository's `CLAUDE.md` and in
the [Plugin SDK](/docs/plugin-sdk), the
[MarketAdapter API](/docs/marketadapter-api), and the
[security model](/docs/security-model).
