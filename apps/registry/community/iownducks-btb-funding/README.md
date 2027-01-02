# BTB Funding History

A read-only pane that shows what a funding spread between two perp venues really earned after fees, next to its rate right now. A spread can look very high at this moment and still have lost money over the last day.

It follows the coin of the active pair and lists venue pairs: long on one venue, short on the other. Choose 24 hours, 7 days or 30 days. Press a row to see the payments as bars, the fees and warnings. **All coins** ranks the best pair of each coin instead.

## Data source

Everything comes from the public [BTB Finance API](https://btb.finance/developers), read-only and without a key. The plugin reaches one host, `btb.finance`, with two calls:

| Call                             | Used for                                        |
| -------------------------------- | ----------------------------------------------- |
| `GET /api/v1/perps/funding_arb`  | The list: past result, fees, rate now, warnings |
| `GET /api/v1/perps/funding_past` | The bars of the chosen pair                     |

BTB Finance reads the public market data of about 20 perp venues. Which venues answer can change; the pane shows the number that did. Past funding comes from the payments a venue publishes, or from hourly notes BTB Finance took itself where a venue publishes none.

The requests carry the coin, the two venue names and the range. As with any web request, the API also sees the IP address. The plugin sends nothing else and uses no wallet, account or trading credentials.

## How the numbers are worked out

- **Before fees**: the funding the short side received less the funding the long side paid over the range, in % of the size of **one** side.
- **Est. fees**: taker fees for opening and closing both sides once, at each venue's standard rate. Your own fee tier can differ.
- **Net**: before fees less estimated fees.
- **Now / year**: the spread of this moment as a simple yearly rate. It is not a forecast.
- **n/a**: less than 95% of the range is known for both sides. Unknown is never shown as zero.
- The bars are before fees. A gap is a time we do not fully know.

Not counted: the change in the gap between the two prices, slippage, borrowing cost, and liquidation of one side. **All coins** leaves out markets under $1,000,000 and pairs whose prices are more than 1% apart. A coin is matched by its ticker, so two different coins with the same ticker can meet; a large price gap gives a warning.

Past results only. This is not financial advice.

## Usage rights

BTB Finance runs the API and wrote this plugin. It allows anyone to use, show and store the data it serves through the API, at no cost for normal use; see the [terms](https://btb.finance/terms). The rates themselves are published by the venues, and their names belong to them.

## Limits

- The free API allows 20 calls a minute for each IP address. Answers are kept for one minute, and the list reloads every five minutes while the pane is open.
- Data older than 20 minutes is marked as old.
- At most 40 pairs are listed.
- Warnings come from the API in English.

Questions: hello@btb.finance
