---
title: The Web panel
searchTitle: A web browser beside your chart
description: X, Reddit, YouTube or any website next to your chart, on the coin you are trading. How it follows the chart, how to keep a video running, and what websites can and cannot see.
group: traders
parent: workspaces
order: 2
eyebrow: For traders
updated: 27 DEC 2026
readTime: 7 min read
---

Prices move on what people say, and what people say is on websites. The Web
panel is a real browser inside your board, so X, Reddit or a video analysis sits
next to the chart instead of in another window. It knows what you are trading:
change the pair, and the page moves to the new one.

It runs in the [desktop app](/docs/desktop-app) only. Most sites refuse to load
inside a page in a browser tab, and the desktop app gives each one a real window
of its own inside your layout. [A page on this site](/browser) shows it at work.
In the web terminal the panel is on the list too, with a button to get the app.

## Add one

Open **Panels** in the top bar. At the top of the list are the websites that fit
what is on your chart. Drag one onto the board, or click it and then click a
place, like [any other panel](/docs/workspaces). **Any other address** adds an
empty one, and you can also type an address straight into the search field of
that list.

What you are offered depends on what you trade:

| On the chart          | Websites                                                 |
| --------------------- | -------------------------------------------------------- |
| Coins and perps       | X, Reddit, YouTube, Google News, TradingView, StockTwits |
| Memecoins             | X, DexScreener, pump.fun, Reddit, YouTube, Google News   |
| Other on-chain tokens | X, DexScreener, Reddit, YouTube, Google News, CoinGecko  |
| Stocks                | X, StockTwits, YouTube, Reddit, Google News, TradingView |
| Predictions           | X, Google News, Reddit, YouTube                          |
| NFTs                  | X, Reddit, YouTube, Google News                          |

Several pages can share one panel as tabs. The **+** next to the tabs opens
another. A tab is named after its site, or after the video that is on, and it
drags out into a panel of its own like any other tab.

## It follows your chart

The row above the page is a sentence: **X** about **DOGE**. Click a word to
change it.

- **The site** opens the list of places to read about the same coin.
- **The coin** is in the colour of your chart while the page follows it. Its menu
  has **Follow the chart** and **Stay on DOGE**. Staying is for the coin you keep
  an eye on while you trade others.
- **Look for**, in the same menu, chooses the words to search with: the ticker,
  the name, or for a token on a chain, its contract. X gets the contract and the
  ticker together, because fifty tokens can share a ticker.

Follow a link somewhere else and the page is yours: a new pair on the chart does
not take it away while you are reading.

To go anywhere, click the empty part of the row and type an address. Type words
instead, and it offers to search for them on X, YouTube, Google News, Reddit or
the web.

## Coins on the page

Pairlens looks for the coins a page is talking about and lists them under it with
their price and the day's move. Click one to put it on the chart. It only lists
coins it can open, and it does this on your computer: the text of the page is not
sent anywhere.

On X, Reddit and other sites that date their posts, a line on the chart marks the
moment the post you are reading was written, with how far the price has moved
since. It follows you as you scroll, and it is a quick way to see whether a post
came before the move or after it. The clock button under the page turns it off.

## Keep a video in sight

When a page plays a video and you switch to another tab or another page of the
terminal, the video moves to a corner and keeps playing. Drag it to any corner.
**Back to the board** returns you to the page it came from, and the cross stops
it. The small button under a page with a video sends it there by hand.

**Its own window**, in the menu at the end of the row, takes the page out of
Pairlens, for a second screen. The window's title shows the live price of the
coin the page is about, and it can stay on top of your other windows.

## The menu

| Item                        | What it does                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| **Ask about this page**     | Hands the page to [the assistant](/docs/ai-copilot), with a question about what is on your chart |
| **Save this page**          | Keeps it on the start page of every Web panel                                                    |
| **Its own window**          | See above                                                                                        |
| **Open in your browser**    | The same address in your usual browser                                                           |
| **Size**                    | Makes the page smaller or bigger. **Fits** is the normal size                                    |
| **Dark pages**              | Asks websites for their dark version. On macOS and Windows                                       |
| **Forget what sites saved** | Signs you out of every website in the panel and deletes their cookies                            |

## What a website can see

A website in the panel is a stranger's page, and it is treated like one.

- **It cannot reach Pairlens.** Your keys, balances, orders and boards are out of
  its reach. Whatever a page asks the app to do is refused, on every site.
- **Its sign-ins live apart.** Cookies and sessions are stored in a place of
  their own, separate from the terminal and from your usual browser, so you sign
  in once inside the panel. On macOS 13 and older the system has no separate
  place, so there **Forget what sites saved** is not offered.
- **Fakes are stopped.** An address that only looks like an exchange or a wallet,
  such as one with a letter swapped, does not open. You see what it imitates and
  a button to the real one.
- **What you read stays on your computer.** Pages you visited and saved are kept
  on the device. If you are signed in to Pairlens, your boards sync with the
  website or the address each panel was given, and nothing about where you went
  from there.

The assistant reads a page only when you ask about it. Then its text goes to the
AI provider you connected, like the rest of your question, and from that moment
[every order waits for your tap](/docs/ai-copilot#order-proposals-and-the-boundary)
in that conversation, because a page can be written to steer an AI.

## When a page does not work

**A site asks you to sign in again.** That is expected the first time: the panel
does not share sign-ins with your browser.

**Signing in with Google is refused.** Google sometimes blocks sign-in outside
the browsers it knows. Use the site's own email and password sign-in instead.

**A sign-in asks for a security key or a passkey.** Neither works in the panel on
macOS and Linux: a Mac lets only the apps that Apple approved as web browsers ask
for one. Google can give you a code instead. When it asks for your key, press
**Get a code** under the page. It opens g.co/sc in your usual browser, where you
are signed in already. Then choose another way to sign in, in the panel. An
account that accepts nothing but keys stays signed out there.

**A page went back to its start.** A page nobody has looked at for ten minutes is
put to sleep to save memory, and it loads again when you return to it. One that
is playing a video stays awake.

**A site does not show the coin.** Some have no page for a small token. The panel
offers the other places instead.
