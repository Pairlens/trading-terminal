# Aurora Borealis: a community theme

A dark, polar-night palette for the whole terminal: deep blue-green backgrounds, aurora green for buttons and rising candles, violet for falling ones. It has a light mode too, on a pale mint ground.

Find it in the Plugin Store and press **Apply theme**, which installs it too. You can switch themes later in **Settings → Appearance**. Light or dark follows your colour mode, not the theme. The plugin sees nothing from your terminal and has no network access.

## What it demonstrates

This is the smallest useful community plugin, and the one to copy for a theme of your own. It shows:

- **The plugin contract.** The module exports `manifest` and `createPlugin()`, and nothing else. There is no build setup, no dependency and no `tsconfig.json`.
- **The `theme:override` capability.** The terminal calls `execute()`, gets one plain object back, and repaints itself from it.
- **One theme, two modes.** `light` and `dark` hold the CSS variables for each colour mode.
- **Chart colours are separate.** The candles are drawn with WebGL, which reads no CSS, so the chart takes its own palette in hex and `rgba()`.
- **Store swatches.** `theme.previewColors` in the manifest draws the colour strip on the store card and in Settings, up to five colours per mode.

## The files

| File            | What is in it                                                    |
| --------------- | ---------------------------------------------------------------- |
| `manifest.json` | The id, the `theme:override` capability and the preview swatches |
| `store.json`    | The store listing: owner, category, tagline and description      |
| `src/index.ts`  | The palette, and the few lines that hand it to the terminal      |

## What the palette covers

`light` and `dark` set the same 38 variables:

| Variables                                                                                                | What they paint                                               |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `--background`, `--card`, `--popover`, `--secondary`, `--muted`, `--accent`, each with its `-foreground` | Surfaces, from the ground up, and the text on them            |
| `--primary`, `--ring`, `--destructive`                                                                   | Main buttons, focus rings, and anything that deletes or sells |
| `--border`, `--input`                                                                                    | Hairlines and field outlines                                  |
| `--chart-1` to `--chart-5`                                                                               | Series colours outside the main chart                         |
| `--sidebar` and its seven variants                                                                       | Sidebars                                                      |
| `--orb-bg`, `--orb-c1` to `--orb-c3`                                                                     | The assistant's orb                                           |
| `--radius`                                                                                               | How round the corners are                                     |

`chart` sets the candles, volume bars, grid, crosshair, axis text and the readout over the chart.

## Four things to know before you write yours

**Set the same variables in both modes.** A variable you leave out of both falls back to the Pairlens default. One you set only in `light` also applies in dark mode, because your light values are written to `:root`.

**Keep buys and sells apart.** Rising prices, buys and bids use `--up`; falling prices, sells and asks use `--down`. If you set neither, they follow `--chart-2` and `--destructive`. Here that gives teal buys and red sells, while falling candles are violet. Set `--up` and `--down` yourself if you want the order book to match your candles exactly.

**`chart` is the dark palette only.** Add a `chartLight` block with the same keys for light mode. This example leaves it out, so its light mode keeps the standard Pairlens candles. On desktop the plot always sits on your `--card` colour, and the `background` and `axisBackground` values are used on the phone.

**Values only.** A variable takes a colour, a size, a number, a font stack or another variable. Colour functions, `color-mix()` and `calc()` are fine. Files and anything beyond a single value are left out: that token keeps its default, and the browser console tells you which one it was.

## Make your own

1. Copy this folder and rename it to `<your-github-user>-<name>`.
2. Put that same string in `id` and `theme.entry` in `manifest.json`, and in the `id` of the theme object in `src/index.ts`.
3. Set your username, tagline and description in `store.json`.
4. Change the colours, then update `previewColors` to match.
5. [Try it in a local terminal](../README.md#try-it-locally), in both colour modes, then run [the checks](../README.md#rules) and open a pull request.

The full walkthrough is in [submit a community plugin](https://pairlens.finance/docs/submit-a-community-plugin).
