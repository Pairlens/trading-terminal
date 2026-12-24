# In the terminal

People visit the site for a minute and live in the terminal for a day. So the terminal speaks the same language at three volumes. Pick the volume from what the person is doing, never from how much space there is.

| Volume     | The person is                                        | What it looks like                                       |
| ---------- | ---------------------------------------------------- | -------------------------------------------------------- |
| **Loud**   | arriving, or looking at something for the first time | One field, a question or a huge line, one thing to press |
| **Medium** | deciding something                                   | A calm card, one big sentence, the facts, two buttons    |
| **Quiet**  | trading, reading, managing                           | The board, with better contrast and fewer outlines       |

**Loud**, seen once or once in a while: the welcome tour, the first run, "Before you trade", sign-in, a section nobody has used yet, the top of both stores, the lock screen, the assistant before its first message.

**Medium**: assistant approvals, connecting an AI or an account, the vault, search, every dialog that confirms something.

**Quiet**: every board and pane, settings, accounts, the builders once they hold something, the rail and the header bar, the phone's watchlist, ticket, chart and order book.

## What never bends

1. **Green and red mean money.** Nothing but a gain, a loss, a buy or a sell is green or red on a surface that shows a price. The green field stays out of the terminal: `fieldAt(index, { money: true })` skips it. The Stocks badge is the one exception, and it always carries its name.
2. **Live numbers sit on the page, a card or a well.** Never on a field, never beside something that moves on its own.
3. **Themes keep control of the product.** Backgrounds, `--primary` and `--radius` belong to the 18 themes. Fields, ink, cream and the asset classes do not.
4. **Density stays.** Table text at 11px, pane titles at 12.5px, rows at their height, gaps at 10px. The new look never costs a trader a row.
5. **Nothing larger than `Title` next to a live price.**
6. **An order looks like an order.** `buy` and `sell` buttons move money. A paper order or a dry run uses `solid`, so nobody mistakes one for the other.
7. **Risk text stays as it is**, word for word, at body size, on a calm ground.

## Who is asking

On the site the visitor asks and Pairlens answers. In the terminal it is often the other way round.

- **The person has the question:** a bubble and an answer. "What happens after I buy?" "Every order can bring its own plan."
- **The terminal has the question:** the question is the big line and there is no bubble. "Which country are you trading from?" Leave `question` out of `Answer`.
- **Nobody is asking:** a plain sentence. "Buy Bitcoin with both exits set."

A bubble replaces the small capitals above a heading. It never joins them.

## Colours a theme can break, and the ones it cannot

A theme sets `--muted`, `--muted-foreground`, `--chart-2` and `--destructive`, and many of the 18 set them too faint. Measured on their own card on 23 December 2026:

- `--muted` can barely be told from `--card` in 15 dark themes. In eye-comfort and crypto-gold it is as good as the same colour.
- `--muted-foreground` is under 4.5:1 in 15 dark themes, down to 3.6 in eye-comfort.
- `--up` is under 4.5:1 in 15 light themes, down to 1.9 in cyberpunk-neon. `--down` is in seven light and seven dark ones.
- `--primary-foreground` on `--primary` is under 4.5:1 in nine themes. In dark: royal-violet (2.9), arctic-blue (3.0), infrared and terminal-classic (3.4). In light: sakura-bloom (3.7), emerald-matrix (4.1), arctic-blue and midnight-ember (4.3), electric-lime (4.4) and burnt-orange (4.5, just under).

These names work the readable shade out from whatever the theme brought, so use them and leave the raw ones alone:

| For                                    | Use                          | Not                      |
| -------------------------------------- | ---------------------------- | ------------------------ |
| A surface inside a card                | `--well` (`bg-well`)         | `bg-muted/40`            |
| A chosen chip, a row under the pointer | `--raised`                   | `bg-accent`              |
| Second-level text                      | `--quiet` (`text-quiet`)     | `text-muted-foreground`  |
| A gain or a loss, as text              | `--up-text`, `--down-text`   | `text-up`, `text-down`   |
| Behind the rows of an order book       | `--up-wash`, `--down-wash`   | a percentage of your own |
| A buy or sell button                   | `button({ variant: 'buy' })` | `bg-up`                  |

They read at 4.5:1 or better in every theme. The main button's text is the one gap left: it takes `--primary` as the theme has it, so those nine themes need a new `--primary-foreground` in the terminal's first step.

## Seventeen languages

The site speaks English. The terminal speaks 17 languages, so every heading has to survive translation.

- Leave room for two lines and 40% more letters. German and Russian need it.
- Space Grotesk has no Cyrillic, Thai, Chinese, Japanese or Korean letters. For those languages the heading classes drop the tracking and open the lines by themselves, through `:lang()`. Never set either per screen.
- The terminal does the same for what it writes itself, in `apps/terminal/src/lib/writing-systems.css`. In a stylesheet, write a tight line as `line-height: max(0.92, var(--line-tight, 0))`, and give a big number `--figures` with its tracking, so it keeps it. Vietnamese has the letters but stacks its marks, so it gets the open lines too.
- English inside another language, such as a plugin's own description, says so: `lang="en"`.
- Look at a new heading in Japanese, Thai, Russian and German before calling it done.
- Translate the idea of a short answer, not its words. If a language cannot say it in four words, use the plain sentence.
- Never bake words into a picture.

## On the phone

The shell stamps `data-viewport="mobile"` on `<html>`, and everything a thumb hits grows to 44px, 48px for buy and sell. Type and colours stay.
