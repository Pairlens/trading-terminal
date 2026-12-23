# Moving over

The marketing site goes first, because its pages are designed. The terminal follows once its screens are: web, desktop and phone together. All of it happens on the `redesign` branch and reaches `main`, and so everybody, in one go.

`@pairlens/ui` stays until the last surface has moved. Until then:

- A fix to the product goes to `main` as always, and `main` is merged into `redesign` often.
- Work on the new look goes to `redesign`, by pull request.
- Do not restyle the old package to look like the new one.

## The site

One page at a time, each one whole: its layout stops importing `@pairlens/ui/styles.css` and imports `site.css`. Every page keeps the legal text, word for word.

The header, the legal footer and the launch block are here. What belongs to one page only, such as the date slider of Charts, stays in `apps/marketing`.

## The terminal

Six steps. Each one finishes a whole layer, so it can be reviewed by itself.

1. **Tokens.** Import `terminal.css` and take the asset-class colours out of `packages/ui/src/styles.css`. Point coloured labels and icons at the `-text` versions, and `bg-muted/40` wells at `bg-well`. Repair `--primary-foreground` in the nine themes that [docs/terminal.md](terminal.md) lists. `--font-serif` holds a sans face: rename it to `--font-display`.
2. **Primitives.** Buttons get their press and chips their fill. Menus, dialogs, tables and the other shadcn parts move into this package.
3. **Loud surfaces.** This is where the product starts to look like the site.
   The logo is there already: today it is in the bar of Discovery. Its place in the designs is the top of the rail, on every page: `<Logo glasses peek="rest" asset={…} />`, with the class of what is on screen, and with no `asset` on a page that has none.
4. **Medium surfaces.**
5. **Boards.** Take away outlines, small capitals and shadows, and fill the asset badges. Change nothing about size or position.
6. **Phone.** The tokens arrive by themselves. Then its onboarding, its empty tabs and the assistant.

### Asset colours change meaning

Four classes change hue: perps from iris to orange, on-chain from magenta to iris, memecoins from lime to magenta, NFTs from coral to cream or ink. Say it in the release notes: people have learned that iris means perps, and from that day it means on-chain.

- Most of the change is `lib/asset-class/visuals.ts`, which every badge, tab and chip reads. The launchpad and curve panes, the NFT panes and the stocks connect dialog also name a class colour themselves.
- `lib/asset-class/__tests__/visuals.test.ts` keeps classes 40 degrees apart on the colour wheel. Gold and orange are 30 apart and cream has no hue, so replace it with the distance rule in `src/__tests__/asset-classes.test.ts` here.
- The Discovery tabs take the order of `ASSET_ORDER`: Predictions moves between On-chain and Memecoins.

### From old to new

| Today                                                             | Becomes                                                                           |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `font-serif` headings                                             | `type.answer` when loud, `type.title` when medium                                 |
| Small mono capitals above a heading                               | A bubble, or nothing                                                              |
| Column headers in capitals                                        | The same. In a table they are labels                                              |
| `rounded-[14px]` columns                                          | `var(--radius-tile)`                                                              |
| Header chips at 10px                                              | `chip({ size: 'small', filled: true })`                                           |
| Outlines around cards                                             | None. Keep them on the workflow and bot canvases, where the outline is the object |
| Shadows                                                           | On menus, popovers and dialogs only                                               |
| The iris to cyan gradient for AI, and the ten colours of the rail | Not decided                                                                       |

## Check every change

- All 18 themes, dark and light. Boomerg first: square corners and its own fonts.
- English, German and Japanese on every surface with a heading: the longest, and one without Space Grotesk.
- 1440px wide, 800px wide, then the phone.
- Reduced motion on.
- A board next to its old self: every price and every row in the same place, at the same frame rate.
- The docs pages that show the surface, with new screenshots, in the same change.
