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

A theme sets `--muted`, `--muted-foreground`, `--chart-2` and `--destructive`, and many of the 18 set them too faint. On their own card:

- `--muted` can barely be told from `--card` in 15 dark themes. In eye-comfort and crypto-gold it is as good as the same colour.
- `--muted-foreground` is under 4.5:1 in 15 dark themes, down to 3.6 in eye-comfort.
- `--up` is under 4.5:1 in 15 light themes, down to 1.9 in cyberpunk-neon. `--down` is in seven light and seven dark ones.

So the readable shade is worked out from whatever the theme brought:

| For                                    | In a class                   | In a stylesheet            | Not                      |
| -------------------------------------- | ---------------------------- | -------------------------- | ------------------------ |
| A surface inside a card                | `bg-well`                    | `--well`                   | `--muted`, `bg-muted/40` |
| A chosen chip, a row under the pointer | `bg-raised`                  | `--raised`                 | `--accent`               |
| Second-level text                      | `text-quiet`                 | `--quiet`                  | `--muted-foreground`     |
| A gain or a loss, as text              | `text-up`, `text-down`       | `--up-text`, `--down-text` | `--up`, `--down`         |
| Behind the rows of an order book       | `bg-up-wash`, `bg-down-wash` | `--up-wash`, `--down-wash` | a percentage of your own |
| A buy or sell button                   | `button({ variant: 'buy' })` | `--up-fill`, `--down-fill` | `bg-up`                  |

They read at 4.5:1 or better in every theme, and so does the text of the main button. The tests of this package measure both.

The shadcn names are safe **in a class** (`bg-muted`, `bg-accent`, `text-muted-foreground`): `apps/terminal/src/styles.css` points each one at the shade above, because pasted components come with them. In a stylesheet the raw name is still the faint one.

## shadcn

Menus, dialogs, tables and inputs come from shadcn and live in `packages/ui`, restyled in place. After `bunx shadcn add`, before anything uses the new component:

- Corners: a multiple of `--radius` (`rounded-pick`, `rounded-chip`, `rounded-board`), so the square themes stay square.
- No outline and no shadow, unless it floats over the page. A menu, a popover or a dialog sits on `bg-float` and keeps its shadow.
- A chosen or hovered row is `bg-raised`, an input is `bg-well`.
- If plugins should have it, export it from `packages/ui/src/plugin-surface.ts` and run `bun run build:plugin-surface` in that package.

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

## Check every change

- `bun run check-look`, then your eyes.
- All 18 themes, dark and light. Boomerg first: square corners and its own fonts.
- English, German and Japanese on every surface with a heading: the longest, and one without Space Grotesk.
- 1440px wide, 800px wide, then the phone.
- Reduced motion on.
- A board next to its old self: every price and every row in the same place, at the same frame rate.
- The docs pages that show the surface, with new screenshots, in the same change.
