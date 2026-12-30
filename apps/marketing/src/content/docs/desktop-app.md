---
title: Desktop app
searchTitle: Desktop app for Mac, Windows and Linux
description: The free desktop app for macOS, Windows and Linux. Why it is the safest place for live-trading keys, the venues only it can reach, and how updates work.
group: get-started
order: 4
eyebrow: Get started
updated: 30 DEC 2026
readTime: 4 min read
---

The desktop app is the same terminal you get in a browser, in a native window.
It is free, it updates itself, and it is where you should keep the keys to any
account holding real money.

## Why desktop for live trading

A browser is a shared, hostile place. Your terminal tab sits next to whatever
else you have open, and browser storage is only as safe as the browser.

The desktop app hands your credentials to your operating system instead. On
macOS they go into Keychain, on Windows into Credential Manager, on Linux into
the Secret Service. These are the same vaults your system uses for your Wi-Fi
passwords, protected by your login, and no web page can reach them.

The browser terminal is not unsafe. Your keys are encrypted there too, behind a
password, a passkey or Touch ID, and they never reach a Pairlens server either
way. Desktop is simply the stronger of the two, and the difference matters most
when the account is funded. See [connect an exchange](/docs/connect-an-exchange).

## What else desktop adds

**Six more venues.** KuCoin, MEXC, Bitfinex, Kalshi, KuCoin Futures and Kraken
Futures refuse connections from web pages as a security policy of their own. A
browser cannot reach them at all. The desktop app can, which takes you from 17
venues to all 23. If a venue looks greyed out in the browser terminal, this is
why. Binance, Bitget, Coinbase, Gate and Kraken show you their charts in a browser
and let you trade from the desktop app only. HTX takes your orders from a browser as well,
and a stop loss only from here.

**Websites next to your chart.** X, Reddit, YouTube or any other site as a panel
on your board. It follows the coin you are trading, and a video keeps playing in
the corner while you work. Most sites refuse to load inside a page in a browser
tab, so this one is desktop only. See [the Web panel](/docs/web-panel).

**Your own AI agent at the terminal.** Connect Claude Code, Codex or another agent
that speaks MCP. It reads the markets, draws on the chart in front of you, and asks
you before any order. See
[Use Pairlens from your own agent](/docs/use-pairlens-from-your-agent).

**Bots that keep running.** A browser tab throttles or suspends background work
when you switch away. The desktop app keeps a running bot alive and can stop the
machine going to sleep underneath it. See [bots](/docs/bots).

**Multiple windows.** Press <kbd>⌘N</kbd> to pull the current view into its own
window. Put your chart on one screen and your book and ticket on another. The
windows stay in sync, and alerts fire once rather than once per window.

**Real system notifications.** Alerts arrive in your operating system's
notification centre, so you see them with the terminal minimized.

**Screenshots that go where you expect.** Chart images save to a real folder you
choose.

## Updates

The app looks for new versions by itself, and you decide when to install one.
Every build is signed, and the app verifies that signature before installing
anything, so a tampered update cannot get in. You can also check by hand from
the app menu. There are two kinds of update.

**Recommended.** This is nearly every release. A message in the corner offers
**Restart & update**, which installs the newest version there is when you press
it, however long the message has been waiting. Close it and it stays away for a
day.

**Mandatory.** Now and then a version becomes too old for Pairlens accounts, for
example when sign-in gets a new security check that the old version cannot run.
Until you update, everything that needs your account is paused: signing in, cloud
sync, and sharing workspaces. Charts, exchanges and orders keep working, and so
does everything stored on your device.

Neither kind restarts the app by itself, so an update never interrupts an order.
The terminal in the browser works the same way, with a **Refresh** button.

If you installed the `.deb` or `.rpm` package on Linux, get the new version from
the [install page](/install).

## Get it

Download a build for macOS, Windows or Linux from the
[install page](/install). If you would rather build it yourself, the source is
public and `bun run dev:desktop` is the command. See the
[Quickstart](/docs/quickstart).
