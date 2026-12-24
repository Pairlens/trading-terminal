# Example Indicators: Python indicators in a community plugin

Three chart indicators written in Python: Z-Score, EMA Ribbon and Volume Impulse. Install the plugin and all three appear in the chart's indicator picker under **Custom**, next to the built-in ones, with their own settings.

They work like any other indicator, but they were picked to teach. Between them they cover what a first indicator usually needs, and the folder is the template to copy for publishing your own pack.

## What each indicator does

**Z-Score** draws a line under the chart that says how far the price is from its recent average, measured in standard deviations. Zero is the average of the last 50 bars. Beyond the +2 or -2 line, the price is unusually stretched for that window.

**EMA Ribbon** draws four exponential moving averages on the price itself, 8, 13, 21 and 34 bars long. Lines fanned out in order mean a trend. Lines tangled together mean there isn't one.

**Volume Impulse** draws bars under the chart that compare each candle's volume with its recent average. Zero is average volume and +1 is double. A dashed line smooths the bars. Turn on **Sign by candle direction** and the bars point up on rising candles and down on falling ones, so a burst of selling looks different from a burst of buying.

## What each one demonstrates

| Indicator      | Draws                            | Inputs                       | Worth reading for                                                                            |
| -------------- | -------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------- |
| Z-Score        | One line in its own pane         | A length, a price source     | Reference levels with `hline`, and a rolling window computed in numpy with no loop over bars |
| EMA Ribbon     | Four lines over the price        | Four lengths, a price source | Several series from one script, and hiding the first bars until an average has settled       |
| Volume Impulse | A histogram and a line, own pane | A length, a choice, a switch | Reading `ctx.volume`, bars coloured by sign, and an input that changes what the numbers mean |

All three use colour tokens (`color.up`, `color.accent`, ...) instead of fixed colours, so they look right in every theme and both colour modes.

## How the plugin works

The plugin is one file, `src/index.ts`, and it computes nothing. When the terminal asks for `chart:indicator`, `execute()` returns three descriptors:

```ts
{ meta, language: 'python', source }
```

- **`source`** is the script, exactly as you would write it in the terminal's own editor: a `meta = indicator(...)` declaration and a `compute(ctx)` function that returns one array per series.
- **`meta`** repeats that declaration as plain data. The terminal builds the picker entry, the settings and the drawing from it, without starting Python first.
- **`modules`** is optional and unused here. It holds helper files, so a larger indicator can `import helpers`.

The terminal runs the scripts in its local Python runtime, on the user's machine. Candles never leave it. Scripts cannot reach the network, and the manifest declares no hosts, so the plugin cannot either.

## Keep `meta` and the script in step

You write the declaration twice, and nothing checks that the two copies agree. If they drift, the terminal believes `meta`: an input that is missing there never reaches your script, and a series that is missing there is never drawn.

Most names are the same in both. These are not:

| In Python             | In `meta`                                             |
| --------------------- | ----------------------------------------------------- |
| `pane='sub'`          | `pane: 'separate'`                                    |
| `min_bars=50`         | `minBars: 50`                                         |
| `up_down=True`        | `upDown: true`                                        |
| `style='dashed'`      | `lineStyle: 'dashed'` (`style` is the kind of series) |
| `color.accent`        | `'token:accent'`                                      |
| `input.int('length')` | `{ kind: 'int', key: 'length', ... }`                 |

You can skip writing it by hand. Build the script in **Indicators & Strategies** in the terminal, choose **Export as plugin**, and unzip the file: `module.js` holds the finished descriptor, `meta` included.

## Make your own

1. Copy this folder and rename it to `<your-github-user>-<name>`. Use the same string as `id` in `manifest.json`.
2. Set your username, tagline and description in `store.json`.
3. Replace the three descriptors with yours. The script sits inside a JavaScript template string, so a backslash, a backtick or a `${` in your Python needs a backslash in front.
4. Pick each `meta.id` once and keep it. Charts save an indicator by plugin id and `meta.id`, so renaming one breaks it on every chart that uses it.
5. [Try it in a local terminal](../README.md#try-it-locally), then run [the checks](../README.md#rules) and open a pull request.

## Where to go next

These three leave out markers, fills, alerts, higher timeframes and strategies. [Custom Python indicators](https://pairlens.finance/docs/custom-python-indicators) introduces them, and the [Python API reference](https://pairlens.finance/docs/python-api) lists every builder and the 82 ready-made functions in `pairlens.ta`, `ema` included. The scripts here spell their averages out so you can see how the arrays work.

The full walkthrough for publishing is in [submit a community plugin](https://pairlens.finance/docs/submit-a-community-plugin).
