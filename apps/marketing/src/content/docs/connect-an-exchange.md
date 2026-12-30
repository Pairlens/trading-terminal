---
title: Connect an exchange
searchTitle: 'Exchange API keys: what to allow'
description: What an API key is, which permissions to grant and which to refuse, and where your key lives once Pairlens has it. Covers exchanges, brokers, wallets and prediction venues.
group: traders
parent: trading
order: 1
eyebrow: For traders
updated: 30 DEC 2026
readTime: 7 min read
---

## What you are actually connecting

To trade on an exchange from outside its website, you need an **API key**: a
long string the exchange issues you from its own settings page, which acts as a
password for programs rather than people.

Two things make it safer than handing over your login. You choose what the key
is allowed to do, and you can revoke it at any moment without touching your
account. A key scoped to "read balances and place spot trades" cannot withdraw
your funds, cannot change your email, and cannot be used to log in.

Pairlens uses your key to sign requests to that one exchange, and nothing else.

## Four kinds of account

**Crypto exchange.** A centralized venue like Binance, OKX or Kraken, connected
with an API key. Your funds stay on the exchange. Fourteen ship in the box, and
Hyperliquid next to them, which takes [an API wallet](/docs/cex-futures#hyperliquid)
in place of a key.

**Crypto wallet.** A private key you import so Pairlens can swap directly
on-chain. Covers Solana and five other chains. This is a different security
posture from an exchange key, because a wallet key can move funds. Only import
a wallet you are comfortable trading from, and keep the bulk of your holdings
elsewhere. See [DEX and wallets](/docs/dex-trading).

**Stock broker.** Alpaca today, for US stocks and ETFs. Alpaca hands out free
practice keys in minutes, which makes it the easiest place to rehearse the whole
flow.

**Prediction market.** Kalshi with an API key, or Polymarket with the Ethereum
wallet you sign in with there. See [prediction markets](/docs/prediction-markets).

## Connecting one

Open **Accounts** in the left rail. With nothing connected yet the page offers
the three kinds: exchange, wallet, broker. After that, **Connect Account** sits
in the top bar.

The first account on a device starts with a short **Before you trade** step:
the country you trade from, then eight acknowledgments, with the full
[Terms & Conditions](https://pairlens.finance/terms) linked beside them. It
applies to every key, paper and data-only included, and it only happens once.
Close it and nothing is saved; connecting simply waits until you finish it.

Connecting reads as one sentence that fills in as you answer: "Connect OKX with
real funds". Click a word in it to change your mind.

1. **Pick the venue.** Only venues with an installed connector appear. If yours
   is missing, install its plugin first. In a browser, venues that need the
   desktop app are marked as such.
2. **Say whether you already have an account there.** If you do not, the link
   takes you to the venue's signup, and you come back here with your key.
3. **Choose paper or live.** **Paper** points at the exchange's own practice
   environment, where one exists, so no real funds are involved. **Live** is the
   real thing.
4. **Enter credentials.** Usually a key and a secret. Some venues want a
   passphrase or an extra field; the form asks for exactly what that venue
   needs. Secrets are hidden as you type, and the eye beside the field shows them.
5. **Name it.** Useful once you run several accounts on one exchange.

## Which permissions to grant

**Grant:** read (balances, orders, history) and spot trading.

**Never grant:** withdrawals or transfers. Pairlens does not need them and will
never ask. A key without withdrawal rights cannot be used to move your money,
no matter who ends up holding it.

**If offered:** an IP allowlist, pinned to your machine. It means the key is
useless from anywhere else.

Keep your own copy of the key somewhere safe. Once it is in your keychain,
Pairlens cannot show it to you again.

If you do not have an account at the venue yet, the Accounts page links straight
to signup, and some links carry a [referral code](/docs/affiliate-program). The
desktop app may open them by way of terminal.pairlens.finance, where that code is
added. If that site is down, the app opens the venue's own page directly.

## Where the secret goes

**On the desktop app**, into your operating system's own credential store: macOS
Keychain, Windows Credential Manager, or Linux Secret Service. Same place your
system keeps its own passwords.

**In a browser**, into an encrypted vault on your device, unlocked by something
you set up first: a vault password, a passkey, or Touch ID on macOS. Nothing is
stored until you have a way to unlock it, so a browser profile either holds
encrypted secrets or holds nothing at all.

Either way it is never sent to a Pairlens server, not even while you are signed
in. The **Local Only** badge on the Accounts page explains this and links to the
source code so you can check for yourself.

## Alpaca needs its key just to show prices

Every crypto exchange publishes a free public price feed, so a missing key
costs you the order ticket and nothing else. You can chart Bitcoin all day
without connecting anything.

Alpaca is the exception. US stock data is not free, so there is no public feed,
and a stock chart stays empty until your key reaches the connector.

In a browser that has one consequence worth knowing: the vault locks on every
page reload, and a locked vault means a blank stock chart until you unlock it.
The panels say so and carry the unlock button.

If you use Alpaca in a browser, set up a passkey. It answers the lock screen and
the vault in one touch. Pairlens offers this once, right after you connect
Alpaca, and **Settings → Security** has it any time.

On the desktop app this never comes up, because keys load from the OS keychain
at startup.

## Regional endpoints

Your first connect sets your country, and **Settings → Country** changes it
later. Exchanges route users to different
servers by region, and some are [closed in some countries](#closed-where-you-live).
OKX sends US and Australian users to one address and EU users to another, for
example. Those two addresses let no web page in, so an OKX account from Europe, the
US or Australia trades from the desktop app. Its charts work in the browser too.
Binance, Bitget, Coinbase, Gate and Kraken let no web page into any account, so the same
goes for all of their traders.

A Coinbase key is made at
[portal.cdp.coinbase.com](https://portal.cdp.coinbase.com/api-keys/secret), under
**Secret API keys**, with the same sign-in as your Coinbase account. Allow it to view and
to trade, and leave transfers off. Its name or number goes in the first field and the
secret in the second. Both kinds of secret work: one long line that ends in `==`, and the
longer one between `BEGIN` and `END`, which you paste whole.

A Gate key is an **API v4 key**, made at gate.com under **API Management**. Allow it to read
and to trade spot, and leave withdrawals off. If your Gate account is a unified one, let the
key read that too, or your balance stays empty here. A key without an IP address runs out
after 90 days. Gate EU and Gate US are exchanges of their own, with other pairs and other
keys, and Pairlens does not connect to them.

A Bitget key is made at bitget.com under **API Key Management**, and you make up a
passphrase for it on the way. The form here asks for that one, and not for the password you
sign in with. Allow it to read and to trade spot. On a unified account that is **Unified
account trade** with read and write, and **Unified account management** with read, or your
balance stays empty here. Leave withdrawals and transfers off. Bitget EU is an exchange of
its own with other keys, and Pairlens does not connect to it.

A MEXC key is made at mexc.com under **API Management**. Allow it to read the account and
to trade spot, and leave withdrawals off. A key without an IP address runs out after 90
days. MEXC works in the desktop app only.

An HTX key is made at htx.com under **API Management**. Allow it to read and to trade, and
leave withdrawals off. A key without an IP address runs out after 90 days. For a paper
account, switch to **Demo Trading** at HTX first and make another key there. A real account
works in a browser too, except for an order that waits for a price, such as a stop loss.
That takes the desktop app, and so does a paper account.

A Crypto.com key is made at the Exchange, [crypto.com/exchange](https://crypto.com/exchange),
and not in the app on your phone. Look under **User Center**, then **API**. A new key may
only read, so allow it to trade and leave withdrawals off. Crypto.com takes orders only from
addresses that are on the key's list, so add the IP address of your computer there. When
your internet provider gives you another one, orders stop until you add that too. It works
in a browser as well, and there a wrong key looks the same as a lost connection: Pairlens
says so, and the desktop app tells you which it is.

A Bitfinex key is made at [setting.bitfinex.com/api](https://setting.bitfinex.com/api).
Switch on **Create and cancel orders**, **Get wallet balances and addresses** and **Get
historical balances and trade information**, and leave withdrawals off. Pairlens buys and
sells out of your exchange wallet, so money in the margin or funding wallet does not show
here. For a paper account, make a [paper trading
sub-account](https://support.bitfinex.com/hc/en-us/articles/900001525006-Paper-Trading) at
Bitfinex first, sign in to that one and make the key there. Bitfinex works in the desktop
app only.

Upbit is an exchange of its own in Singapore, in Indonesia and in Thailand, with other pairs
and other keys. Pairlens goes to the one of your country, and to Indonesia's from everywhere
else, because that one lists the most pairs. A key works only at the one it was made at. Make
it on the website and not on your phone, under **My Profile**, then **Open API**, with a
verified account. Tick **View Account**, **View Orders** and **Make Orders**, and leave
withdrawals off. Upbit takes orders only from IP addresses that are on the key's list, so add
the one of your computer there. Upbit works in a browser as well.

At Bitvavo you make a key under **Settings**, then **API**, with two-factor sign-in on. Tick
**View access** and **Trade digital assets**, and leave withdrawals off. Bitvavo then sends
you an email, and the key does nothing until you have confirmed it there. If you tie it to IP
addresses, put the one of your computer on the list. Bitvavo works in a browser as well,
stop losses included.

A ByBit account in the European Economic Area is with ByBit EU, so make the key at
[bybit.eu](https://www.bybit.eu), with **API Transaction** as what it is for and
**Spot Trading** among its permissions. A key without an IP address runs out there
after 90 days. ByBit EU has no futures, and no coins priced in USDT: open `BTC-USDC`
and not `BTC-USDT`.

A Kraken key needs the permission for the WebSocket API next to the ones for funds and
orders. The [list is here](/docs/cex-futures#kraken), and one key does for coins and
futures.

One KuCoin key does for coins and futures, and it needs **General**, **Spot** and
**Futures** among [its permissions](/docs/cex-futures#kucoin).

## Closed where you live

Pairlens keeps every connector for everybody, because people trade from all over
the world. Where one of them may not be used is decided by one thing: the country
you pick in **Before you trade**, or later in **Settings → Country**. An
exchange is closed there when:

- **the law says so.** The EU has sanctioned KuCoin and HTX, for example, and the
  authorities in Spain have blocked Polymarket and Kalshi
- **it has no licence there.** Since July 2026 an exchange without a licence under
  MiCA, the EU law for crypto, may take no new business in the European Economic
  Area. That goes for Binance, MEXC, Bitfinex and Upbit today
- **its own terms leave your country out**
- **people there have an exchange of its own.** Gate EU, Gate US and Bitget EU take
  other keys, and Pairlens does not connect to them yet

You see it before you run into it. The country step counts the exchanges that are
open to you and says why the others are not, and
[Settings → Country](/docs/settings#country) keeps that list. When you pick a
closed exchange while you connect an account, or open its ticket, the same reason
stands where the form would be.

What it changes and what it does not:

|                                   | At a closed exchange |
| --------------------------------- | -------------------- |
| Charts, prices and the order book | Keep working         |
| A new account, paper or live      | Not possible         |
| An order that buys or opens       | Not sent             |
| Selling, closing and cancelling   | Always works         |

So an account you already have there is never a trap. Two kinds of exchange go
a step apart. ByBit has coins and no futures in Europe, so there its futures
stay open on paper. And a few exchanges turn some
countries away at their own door, ByBit and KuCoin the US for example. They send no
prices there and take no order of any kind.

We read these lists in the exchanges' own terms and in what the authorities have
published, and we update them as things change. They are there to help and are no
legal advice. If your country is wrong on one of them,
[tell us](https://github.com/Pairlens/trading-terminal/issues).

## Checking it worked

Once a key is saved, your balances load and the order ticket unlocks for that
venue. Every account becomes a tile on the Accounts page, as big as its share of
the total, and paper accounts stay apart from that total. Click one to see what it
holds, when its key was last used, and where the secret is kept.

If the exchange rejects the key, its own error message is shown to you word for
word rather than hidden behind something generic.

OKX deletes keys that sit unused for 14 days, so its accounts carry a count of the
days since you last used them.

## Removing a key

Open the account and press **Disconnect**. The key is erased from your keychain
or vault. Because nothing was ever synced anywhere, there is nothing to revoke on
our side.

If you think a key may have been exposed, revoke it at the exchange itself. That
is the only action that truly invalidates it.

## Next

- [Place an order](/docs/place-an-order)
- [Risk guardrails](/docs/risk-guardrails)
- [Paper trading](/docs/paper-trading)
