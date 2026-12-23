# Pairlens design system

The new look, for the marketing site and the terminal. Same colours, same type, same components, at two sizes: huge for a visitor with a minute to spare, small and calm for a trader with money at risk.

It lives next to `@pairlens/ui` while the two apps move over, one surface at a time. Nothing in the old package changes, and an app that imports neither stylesheet from here looks the way it did.

```bash
cd packages/design-system
bun run gallery        # every component, both scenarios, all 18 themes, eight languages
```

## Two scenarios

|              | The site                                                      | The terminal                             |
| ------------ | ------------------------------------------------------------- | ---------------------------------------- |
| Who is there | Somebody looking around                                       | Somebody who can lose money on a misread |
| Import       | `@pairlens/design-system/site.css`                            | `@pairlens/design-system/terminal.css`   |
| An answer    | 58 to 170px                                                   | 38 to 64px, sized by its panel           |
| A button     | 52px tall, sinks 3px                                          | 32px tall, sinks 1px                     |
| Corners      | Fixed                                                         | Multiples of the theme's `--radius`      |
| Main button  | Ink or cream                                                  | The theme's `--primary`                  |
| Green        | One of six fields                                             | Money, and nothing else                  |
| Only here    | Receipt, sticker, phone, columns, doors, header, legal footer | Buy and sell buttons, order book washes  |

A component never asks which one it is in. It reads names such as `--type-answer` and `--size-control`, and the stylesheet you import gives them values. `src/__tests__/stylesheets.test.ts` checks that both give every name.

Either way, first add `"@pairlens/design-system": "workspace:*"` to the app's `dependencies` and run `bun install`.

## In the marketing site

```css
/* src/styles/site.css */
@import 'tailwindcss';
@import '@pairlens/design-system/site.css';
@import '@pairlens/design-system/tailwind.css'; /* bg-field-iris, font-display ... */
```

```astro
---
import { Answer, Button, Ground, Lead } from '@pairlens/design-system'
import { ground } from '@pairlens/design-system/classes'
---

<Ground on="iris" band>
  <Answer question="What is the catch?" largest>No catch.</Answer>
  <Lead>You bring your own accounts and your own AI. We keep neither.</Lead>
  <Button href="https://terminal.pairlens.finance">Launch in browser</Button>
</Ground>

<!-- The same thing without React -->
<section class={ground('iris', 'band')}>…</section>

<script>
  import { startBehaviors } from '@pairlens/design-system/behaviors'
  document.addEventListener('astro:page-load', () => startBehaviors())
</script>
```

Used without a `client:` directive, a component ships as plain HTML and no React reaches the browser. The columns, the receipt, the sticker, the copy button and the phone menu get their movement from that one script.

`AskBox` is the exception: it takes functions, which Astro cannot pass. Wrap it in a small component that holds its state, and load that with `client:visible`.

Do not import this and `@pairlens/ui/styles.css` in the same page: both style the page itself. Move a page over whole.

## In the terminal

```css
/* apps/terminal/src/styles.css */
@import '@pairlens/ui/styles.css';
@import '@pairlens/design-system/terminal.css';
@import '@pairlens/design-system/tailwind.css';
```

```tsx
import { Answer, Button, Ground } from '@pairlens/design-system'
import { button } from '@pairlens/design-system/classes'
```

- **After `@pairlens/ui`**, because it brings the default theme's new greys and the site's asset-class colours. Themes are written at runtime by `lib/theme/apply-theme.ts`, later than any stylesheet, so all 18 keep working.
- **Every class sits in a layer.** A Tailwind utility on the same element always wins, the way it does over a shadcn component.
- **The import alone changes what people see**: the greys and the seven asset-class colours. Add it with the first terminal step in [docs/migration.md](docs/migration.md), not before.
- For a class name on an element of your own, such as a Base UI trigger, use the functions in `/classes`: `className={button({ variant: 'second' })}`.

## The rules

| Read                                   | Before you                                   |
| -------------------------------------- | -------------------------------------------- |
| [docs/look.md](docs/look.md)           | Pick a colour, a size or a corner            |
| [docs/words.md](docs/words.md)         | Write a heading, a button or a sentence      |
| [docs/motion.md](docs/motion.md)       | Move anything                                |
| [docs/terminal.md](docs/terminal.md)   | Bring any of this into the terminal          |
| [docs/migration.md](docs/migration.md) | Move a surface from the old look to this one |

What a component is for, and what it is not for, is written on the component itself in `src/react/`.

## What is in it

| Group                  | React                                                                                     | Class function                |
| ---------------------- | ----------------------------------------------------------------------------------------- | ----------------------------- |
| Ground and words       | `Ground` `Answer` `Bubble` `Title` `Lead`                                                 | `ground()` `type`             |
| Things to press        | `Button` `RoundButton` `PauseButton` `Chip` `ChipGroup` `Switch` `Keys` `Key`             | `button()` `round()` `chip()` |
| Things that hold       | `Wall` `Tile` `TileCorner` `Callout` `CodeBlock` `Logos` `LogoTile` `AssetBadge` `AskBox` | `hue()` `code`                |
| Telling a story (site) | `Faq` `FactList` `Step` `AssetColumns` `LaunchBlock` `Door`                               |                               |
| Objects (site)         | `Receipt` `Sticker` `PhoneFrame`                                                          |                               |
| The logo               | `Logo`                                                                                    |                               |
| Around the page (site) | `SiteHeader` `LegalFooter`                                                                |                               |

Not in it yet: menus, dialogs, tables, tooltips and the other shadcn parts of `@pairlens/ui`. They move with the terminal, once its screens are designed.

## Changing it

- **A size** goes in both files under `src/styles/scenario/`. A size that only one of them has fails a test.
- **A colour** goes in `src/styles/tokens.css`. The tests read that file, work every colour out the way a browser does, and measure text at 4.5:1 or better in the default look and all 18 themes, dark and light.
- **A class name** starts with `pds-`. The first sketches used `pl-`, which is also Tailwind's padding-left.
- **A colour class colours one element**, not what is inside it. `--hue` does not inherit, so a gold chip in an iris section stays gold and its neighbour stays iris.
- Look at the gallery in both scenarios before you call it done.
