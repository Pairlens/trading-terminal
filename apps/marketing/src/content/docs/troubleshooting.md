---
title: Troubleshooting
description: 'Fixes for the problems people actually hit: a venue that will not connect, frozen market data, gaps in a stock chart, a missing panel, a sealed vault, macOS asking for your password, orders that will not submit, and indicators that will not run.'
group: reference
order: 2
eyebrow: Reference
updated: 30 DEC 2026
readTime: 9 min read
---

Most problems in Pairlens have one of five causes: the wrong country is set,
the venue needs the desktop app, an account is not connected, an App Server is
not configured, or a socket went quiet. This page is ordered by symptom.

## A venue will not connect

**Check your country first.** Connectors route to regional endpoints, and the
wrong country sends requests to a host that will not answer for you. OKX sends
US and Australian traffic to `us.okx.com` and EU traffic to `eea.okx.com`. ByBit
sends the European Economic Area to `api.bybit.eu`, which only knows keys made at
bybit.eu. Set it under [Settings → Country](/docs/settings#country).

**"Closed where you live".** Some venues may not be used in some countries, because
of the law there, a licence they do not have, or their own terms. In place of the
ticket or the key form you then read which of these it is. Charts keep working, and
you can still sell, close and cancel what you have there. **Settings → Country**
lists every venue that is closed to you.
[What decides it](/docs/connect-an-exchange#closed-where-you-live).

**A few send no prices to some countries either.** ByBit and KuCoin do not in the US,
and Bitvavo serves Europe only. Their charts say so and offer venues that will
serve you.

**Six venues need the desktop app.** KuCoin, MEXC, Bitfinex, Kalshi, KuCoin
Futures and Kraken Futures refuse connections coming from a web
page, as a policy of their own. No browser can reach them. In a browser they refuse with a clear message
rather than presenting a dead chart, and on the futures and predictions
discovery boards the venue's own row says so instead of going blank.
[Install the desktop app](/docs/desktop-app) or use one of the other seventeen.

OKX, Binance, Bitget, Coinbase, Gate and Kraken are in between. Their charts work in every
browser. Binance, Bitget, Coinbase, Gate and Kraken let no web page into an account, and
OKX none into one from Europe, the US or Australia, so those trade from the desktop app.
HTX takes orders from a browser, but a stop loss and a paper account need the desktop app.

**Gate says it does not know your key.** Pairlens connects to the exchange at gate.com.
Gate EU and Gate US are exchanges of their own, and their keys do not work here. A key for
practising is a third kind. [What to do](/docs/connect-an-exchange#regional-endpoints).

**Bitget says that your key does not exist.** Pairlens connects to the exchange at
bitget.com. Bitget EU is an exchange of its own, and its keys do not work here. A Demo API
key works for a paper account only, and a normal one for a live account only.
[What to do](/docs/connect-an-exchange#regional-endpoints).

**HTX says that your key is wrong.** A key from its Demo Trading works for a paper account
only, and a normal one for a live account only. A key that you made without an IP address
stops working after 90 days. [What to do](/docs/connect-an-exchange#regional-endpoints).

**Crypto.com says no to your key.** Pairlens connects to the Exchange, and the app on your
phone has no keys. The key needs the permission to trade, and the IP address you are at now
has to be on its list. In a browser Pairlens cannot see what Crypto.com says to a wrong key.
Try the same key in the desktop app and you get the reason.
[What to do](/docs/connect-an-exchange#regional-endpoints).

**Bitfinex says no to your key.** Pairlens names the permission that is missing. When
Bitfinex does not know the key at all, it says the same to a wrong secret, so paste both
again. A key from a paper trading sub-account works for a paper account only, and a normal
one for a live account only. [What to do](/docs/connect-an-exchange#regional-endpoints).

**Upbit does not know your key, or not your IP address.** Its exchanges in Singapore,
Indonesia and Thailand each have keys of their own. Pairlens picks one by the country in
**Settings → Country**, and takes Indonesia's when yours is none of the three. A key that
places orders has a list of IP addresses, and the one you are at now has to be on it.
[What to do](/docs/connect-an-exchange#regional-endpoints).

**Kraken Futures says it does not know your key.** It takes your normal Kraken key now,
and the ones from futures.kraken.com no longer work.
[What to do](/docs/cex-futures#kraken).

**Read the signal next to the venue.** Rest on the bars and a card says whether
data is arriving, how long ago the last update came in, how long a round trip to
the exchange takes, and which country you have set.

## Market data looks frozen

The signal next to the venue is the source of truth, and it carries two warnings
rather than one, both in amber. Rest on it for the reason and for how long it has
been since anything arrived.

**Delayed** means the socket is still open but the feed has fallen behind the
rhythm it had been keeping. Every stream is judged against its own cadence, so
a book that normally ticks several times a second is called late after five,
while a thin pair that prints once a minute is left alone. This is what a weak
mobile connection looks like from the inside: frames keep arriving, just late
enough that the price you are reading is not the price.

**Reconnecting** means a socket went quiet altogether and the terminal is
already rebuilding it. The usual trigger is a laptop waking from sleep, which
the terminal detects and recovers from on its own. Give it a few seconds. If it
stays reconnecting, the venue is likely having an incident.

If the signal is grey but nothing moves, check
[Data rate](/docs/settings#performance): Energy saver caps the book and ticker at
one update per second, which on a quiet pair genuinely looks static.

## The chart shows only the newest candle

A chart gets its history from a single request to the exchange, made the moment
you open a pair or change timeframe. The live price feed is separate, and it
starts arriving first. So if that one call is slow, or the venue rate limits
it because you have just switched a few times in a row, the terminal shows what
it has: the bar currently forming, moving on its own with nothing behind it.

It fills itself in. The request is retried on a widening schedule for about
twenty seconds, and the moment history arrives the chart redraws around it and
snaps back to the latest bars. Nothing to click, and no need to change
timeframe and change back.

If it is still a single bar a minute later, the venue is refusing the request
rather than delaying it. Check the signal next to the venue, then the country setting
under [Settings](/docs/settings): a venue serving a region you are not in
answers market data with a refusal, not with candles.

## A stock chart asks me to unlock or connect

Alpaca has no public price feed. Its candles, quotes, and order book are all
served from your own credentialed session, so unlike every crypto venue it
shows nothing at all until a key reaches the connector. The panes say which of
the two things is missing:

**Connect Alpaca to see prices** means no Alpaca key is stored on this device.
The button opens the wizard on Alpaca directly.

**Unlock to load Alpaca data** means a key is probably there but the credential
vault is sealed, which is what happens in a browser after every reload. One
unlock and the chart, the book, and the watchlist quotes fill in without a
refresh.

Account panels word it differently on purpose. **Your position** asks you to
connect Alpaca to see your account, because what a key unlocks there is your own
shares, cost basis and P&L rather than a price feed. Margin health does the same
on the futures boards.

In a browser you can make that unlock a single touch by enrolling a passkey in
**Settings → Security**. A passkey answers the lock screen and the vault in one
gesture, where a password answers them one at a time. Pairlens offers this once,
right after you connect Alpaca, because that is the moment a sealed vault starts
costing you a chart rather than just an order ticket.

On desktop none of this applies: keys live in the OS keychain and load at
startup.

## A stock chart has gaps in it

Blank stretches on a US stock chart are almost always the market being shut.
Equities trade 9:30am to 4:00pm Eastern on weekdays, so every intraday chart
has a hole across each night and a wider one across each weekend. Crypto never
closes, so the contrast is jarring the first time.

Shorter gaps inside a session are the feed rather than the clock. The free
Alpaca plan carries the IEX tape, which is a single exchange and a small slice
of total volume, so a quiet pre-market or after-hours bucket can pass with no
trade printing on it at all and no candle to draw. Regular hours are dense; the
edges of the day are patchy.

Neither is affected by whether the account is paper or live. Market data is the
same feed either way.

## A panel says it needs something

Panels declare requirements and say which one is unmet rather than rendering
blank.

| Message                           | Fix                                                                         |
| --------------------------------- | --------------------------------------------------------------------------- |
| Which market goes here?           | Pick one, or bind the [workspace variable](/docs/workspaces#variables)      |
| Connect a wallet                  | [Connect an account](/docs/connect-an-exchange) and select it               |
| Unlock to load Alpaca data        | The vault is locked. Unlock it and the panel fills in                       |
| Desktop only                      | The [Web panel](/docs/web-panel) needs the [desktop app](/docs/desktop-app) |
| BTC-USDT isn't available on Upbit | The pair is real, this venue does not carry it. Switch venue                |

## Panels are missing from the Add panel list

News, Top coins, Heatmap, and Fear & Greed read from the App Server. In
[standalone mode](/docs/self-hosting#standalone-mode), or with
`VITE_APP_SERVER_URL` explicitly empty, they are hidden rather than broken.

Everything else works standalone, including all market data, because that comes
from the venue directly.

## I cannot sign in

Sessions use bearer tokens, not cookies, which is what makes sign-in work from
the desktop app and from any origin. If sign-in fails with a bare network error,
the App Server URL is usually wrong or unreachable. Check it under
[self-hosting](/docs/self-hosting).

OTP codes are emailed. Check spam before assuming the send failed.

**A security check runs before each code is sent.** It is Cloudflare Turnstile,
and it is there because scripts once used the sign-in form to burn through the
day's email allowance. In the browser it runs inside the sign-in form and only
asks for a click when Cloudflare is unsure. The desktop app opens a small
Security check window that closes by itself. If the check cannot load, a content
blocker is the usual cause: allow `challenges.cloudflare.com` and try again.

**"Update to sign in"** means this version is too old for an account. Update with
the button on that page. If it says the new version is not out yet, try again in
a few minutes. You can keep charting and trading without an account meanwhile.
See [updates](/docs/desktop-app#updates).

## The vault will not open

**A sealed vault is not an empty one.** If the vault is locked, credential reads
throw rather than reporting your keys as absent, which is deliberate: silently
reporting "no keys" would make a locked vault look like a wiped one.

**Five wrong attempts arm a delay** that doubles up to five minutes, shared
between the vault and the lock screen and surviving a reload. Wait it out.

**There is no recovery.** If the password is gone, the only way past is
**Forgot your password?** on the lock screen, which erases this device: every
key, workspace, layout, and chat stored here. Synced settings return when you
sign in again. Keys never do, because they were only ever here. See
[settings](/docs/settings#if-you-forget-the-password).

**Touch ID stopped working on macOS.** macOS invalidates the key whenever the
fingerprints on the Mac change. Your password still works, and Touch ID can be
re-enrolled. This is why Touch ID can never be your only way in.

## macOS keeps asking for my login password

Desktop versions before 0.11 keep each key in the part of Keychain where every
item has its own list of apps that may read it. When Pairlens is not on an
item's list, macOS asks for your login password, once or twice for each key, and
again at the next start. The usual reason is that another copy of Pairlens saved
the key first, such as one built from source.

**Before 0.11,** click **Always Allow** with the mouse. Pressing Return chooses
**Allow**, which counts once.

**From 0.11 on,** your keys move to the part of Keychain that goes by the app's
signature and never asks. macOS may ask one last time for a key as it moves. If
you press **Deny**, nothing is lost: the key stays where it was, and the app asks
again the next time it starts.

The Keychain Access app does not list keys that have moved. You see them on the
[Accounts page](/docs/connect-an-exchange) in Pairlens. If you go back to a
version before 0.11, it does not see them either. They are still there when you
update again.

## My accounts are gone from my iPhone

Two things look like this, and neither is a fault in your account.

**You opened Pairlens from the Home Screen for the first time.** On an iPhone the app
has its own storage, apart from Safari's. Your accounts are still in Safari. Connect
them once more in the app.

**You had not opened Pairlens in Safari for a week or more.** Safari deletes what a
website saved after seven days of use without a visit. Pairlens keeps your keys only
on your device, so there is no copy to bring back. Connect the account again, and
[put Pairlens on your Home Screen](/docs/mobile-terminal#put-it-on-your-home-screen)
first: Apple leaves those apps out of that rule.

## My account could not be read

The notice **Couldn't read your account** means the exchange did not answer when
Pairlens asked for your orders or balances. What you see for that exchange may
be missing or out of date, so check the exchange itself before you trade on it.

Pairlens keeps asking by itself, after five seconds at first and then less and
less often, up to every five minutes. When the exchange answers, the same notice
says that it is back. A dropped connection is the usual cause. If it does not
clear, the API key is the likely one: it may have expired, or it may lack
permission to read the account. Create a new key and
[connect it again](/docs/connect-an-exchange).

## No live order updates

An exchange tells Pairlens about your orders the moment something happens to
them. The notice **No live order updates from** and the name of the exchange
means that this line is refused or cut off, and has been for about 20 seconds.
Shorter gaps pass without a notice.

You can go on trading. Until the line is back, Pairlens asks the exchange for
your orders every 30 seconds, so an order that filled can show up a little
late. Whatever filled in between is caught up on, and counts towards your
[risk limits](/docs/risk-guardrails#what-counts-as-a-loss) like any other trade.

If the notice stays, the API key is the usual reason here too.

## An order will not submit

Work down this list.

1. **Before you trade.** If a sheet asks for your country and the
   acknowledgments, that is the one-time step every device goes through before
   its first order or account. An order you did not place by hand (a bot, a
   workflow, a plugin) cannot open that sheet, so it fails with "Confirm your
   country and the acknowledgments before trading." until you finish it once.
   Clearing your country in [settings](/docs/settings#country) brings it back
2. **The exchange is closed where you live.** The ticket names the reason, and an
   order from a bot or a workflow fails with the same sentence. Selling and closing
   still work. [What decides it](/docs/connect-an-exchange#closed-where-you-live)
3. **Risk guardrails.** Check the Risk panel. If it reads Limit hit, Buys
   Locked, or Orders Locked, the cap you configured is doing its job. See
   [risk guardrails](/docs/risk-guardrails)
4. **Press and hold.** The default submit gesture is a hold, and live orders
   hold longer than paper. Switch it to a single click in
   [settings](/docs/settings#risk-management)
5. **The lock.** If you enabled lock-before-order, an order prompts for your
   password first
6. **API key permissions.** A read-only key streams data happily and rejects
   every order. Check the key's trade permission on the venue
7. **The venue rejected it.** Minimum notional, tick size, and lot size are
   venue rules. The rejection message comes straight from the venue

## Paper trading behaves oddly

"Paper" means three different things depending on where you are, and they
simulate different amounts of reality: venue demo environments, bot paper mode,
and assistant paper trades. Not every venue offers a demo environment. See
[paper trading](/docs/paper-trading).

## A Python indicator or strategy will not run

Python runs locally in a Pyodide worker, so failures are local too.

- **First run is slow.** The runtime and any wheels download once, then cache
- **A `pip` package will not install.** Only pure-Python wheels from PyPI and
  the compiled wheels bundled for Pyodide are reachable. A package with a C
  extension that Pyodide has not built will not install
- **Nothing renders.** Check that `compute` returns an array per declared
  series, matching the `series=[...]` in your `meta`

See [custom Python indicators](/docs/custom-python-indicators).

## Bots stopped trading

- **Hard lock seals the vault**, and live bots cannot sign without it. Paper
  bots keep running. Locking the _screen_ does not stop bots, only hard lock does
- **Bots run on your machine.** Close the terminal and they stop. This is an
  honest limit of a local-first design, and it is covered in [bots](/docs/bots)

## Something looks broken after an update

The web terminal ships new chunks on deploy. A tab left open across a deploy can
hold a stale reference. Reload the page.

On desktop, check for updates from the app menu. Updates are signed and verified
before they install. See [the desktop app](/docs/desktop-app).

## Still stuck

- [Open an issue](https://github.com/Pairlens/trading-terminal/issues) with what
  you did, what you expected, and what happened
- Every docs page has an **Edit on GitHub** link if the fix belongs here instead
