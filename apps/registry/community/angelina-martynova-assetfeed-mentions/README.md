# AssetFeed Mentions

A pane for the Pairlens terminal that follows the pair you are looking at. It shows how many posts were written about the asset each day, and a sentiment index from 0 to 100, as two charts and a table by day.

The numbers come from the AssetFeed API: https://assetfeed.com/market-data/api

## Set up

1. Install the plugin from the Plugin Store.
2. Open its settings and paste your AssetFeed API key. The terminal stores it. The pane never asks for it.
3. Add the pane to your board. It follows the active pair.

## Good to know

- The data is daily, one value per UTC day. Read it as background, not as something that moves with the market.
- The pane shows the last 3 or 7 days that AssetFeed has.
- The data is late: the latest day can be the day before yesterday. Do not expect a value for today or yesterday.
- If AssetFeed turns a request down, the pane shows the message it sent back, as it is.
- A day with too few posts has no index. The chart leaves a gap there instead of drawing zero.
- Known coins are looked up by name, everything else by ticker. The pane says what AssetFeed matched, so you can see if it picked the wrong asset. For a pair that is not a coin, switch the class in the selector.
- The plugin reaches one host: `api.assetfeed.com`.

## Files

- `src/assetfeed.ts` makes the request and checks the answer.
- `src/rows.ts` turns the two series into totals, rows and chart points.
- `src/mentions-panel.tsx` is the pane.
