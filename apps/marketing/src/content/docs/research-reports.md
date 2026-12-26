---
title: Research reports
description: A full write-up on one coin, stock, token, prediction market or NFT collection, built from your own live market data and cited web pages. What is in it, what it costs, and why live data always wins a disagreement.
group: traders
parent: ai-copilot
order: 1
eyebrow: For traders
updated: 26 DEC 2026
readTime: 6 min read
---

Ask the assistant to research something and you get a proper write-up rather than
a chat reply: what the price did and where it turned, what is happening to the
asset with sources you can click, a trade setup with levels, and what would prove
the whole idea wrong.

"Research SOL" is enough. A question makes it better: "research NVDA, is the
export ban priced in?" is answered in the first section. Name an exchange if you
want a specific market; otherwise it uses whatever is on screen.

It takes one to three minutes, and the line in the chat says what it is doing.
You can minimize the window and keep working.

## How it is built

**It reads the market.** Two charts straight from your own connector, with the
highs, lows and turning points worked out by the terminal and not guessed by the
AI. What else it reads depends on what you asked about:

| You ask about     | It also reads                                                                                                    |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| Crypto, perps     | Order book, funding and open interest, liquidations of the last 72 hours, Fear & Greed, Bitcoin as the yardstick |
| Stocks            | Company figures, insider filings, the next earnings date, the trading session, SPY as the yardstick              |
| Tokens, memecoins | The pool, who holds it, and the same checks the [memecoin board](/docs/memecoins) runs                           |
| Predictions       | Every outcome with its price, the book, and the rule that settles it                                             |
| NFT collections   | Floor, offers, listings and sales                                                                                |

**It searches the web**, when your AI can or you connected a
[search provider](/docs/ai-providers#web-search). Without one, the report is built
from market data alone and says so.

**It follows up.** The AI reads all of that and goes after what is missing: the
filing behind a headline, the date of an unlock, what a prediction market says
about the thing everybody is waiting for. Up to five more searches, and up to five
whole pages when Tavily or Exa is connected.

**It writes**, from what was found and nothing else. The report is a tool result,
so the assistant sums it up in the chat and can act on it: draw the levels the
report named, set an alert where the idea fails, add the pair to your watchlist.

**Live data wins a disagreement.** Where a web page conflicts with the price
your connector is streaming, the report trusts the live data and says that they
differ. That is the failure mode a research tool most needs to get right: a
confident report built on a stale quote is worse than no report.

## What is in it

The report lands as a card in the conversation, collapsed, with the assistant's
own summary underneath it, which is often enough on its own. Expand it and each
section is laid out rather than dumped as text. It is written in the language you
asked in.

**Summary.** The verdict, bullish, bearish or neutral, as a badge, then the
strongest fact for it and the strongest one against it.

**Price and structure.** Trend, volume, moving averages and volatility, above a
small chart of the last few months with the support and resistance the report
named drawn across it. Every level is a price the chart really turned at, an
average, a high or a low. Those levels repeat as chips, so you can read them
without reading the paragraph.

**What moves it.** What happened and what is coming, each with its date, and
numbered citations wired to the pages they came from.

**What belongs to its kind.** Positioning for a perp, business and valuation for a
stock, token and liquidity for a coin, floor and offers for a collection. A
prediction gets the odds, the case for, the case against, and how it settles.

**Market context.** The releases that are due, the mood of the market, and how the
asset did against its yardstick.

**Trade setup.** A card rather than a paragraph: bias, entry, the price that
proves it wrong, targets, and reward against risk. When nothing looks attractive,
it says what would have to happen first instead of inventing levels, which is the
honest answer most of the time.

**What would prove it wrong.** Two to four things you can check without the AI: a
price and the bar it has to close beyond, a date, a figure and its limit. Read this
one first if you already like the idea.

**Risks and sources.** The sources are numbered to match the citations. The
terminal takes out every link to a page the report did not read, so a citation
always leads to something it really had in front of it.

Reports run 700 to 1,500 words and end with an explicit note that they are
informational and not financial advice.

The little chart inside the report is a picture of the report, not your chart. To
get the levels onto the real one, say "draw those levels" and the assistant puts
support, resistance, entry, stop and target on it as drawings you can drag or
delete.

## What it can not do

Research reads and never trades. The part that reads web pages has no order tool,
no account and none of your notes in reach, because a page can be written to steer
an AI. After a report, every order in that conversation waits for your tap, even if
you chose "Don't ask again" before. See
[risk guardrails](/docs/risk-guardrails).

Your note on [how you trade](/docs/ai-copilot) reaches only the part that writes.
It picks the timeframe and shapes the setup. The verdict comes from the evidence
alone.

## What it costs

Research is the most expensive thing the AI does: several rounds of reading, a
long text, and web searches. It runs on the AI you connected, so it costs whatever
that provider charges, and nothing on a local model. The answer shows what it took.
Free tiers are rate limited and can stall partway through a long report.

Ask for one per asset per session, not one per idle moment.

## Related

- [The AI assistant](/docs/ai-copilot)
- [AI providers](/docs/ai-providers)
- [Assistant tool reference](/docs/copilot-tools)
