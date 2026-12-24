# Moving over

The site moved first and the terminal after it: web, desktop and phone together. All of it happens on the `redesign` branch and reaches `main`, and so everybody, in one go. Until that day a fix to the product goes to `main` as always, and `main` is merged into `redesign` often, with a merge commit.

## The site

Every page imports `site.css` and none imports `@pairlens/ui`. The header, the legal footer and the launch block are here. What belongs to one page only, such as the date slider of Charts, stays in `apps/marketing`. Every page keeps the legal text, word for word.

## The terminal

`@pairlens/ui` stayed, restyled in place. Its components keep their names and their Base UI insides; its old class names point at the new colours, so `bg-muted` is the well and `text-muted-foreground` the quiet text, and nothing had to be renamed in a thousand files. New code uses the names in [In the terminal](terminal.md). What is the terminal's own (the board, the phone's stage, the order button, the flow canvas) lives with it in `apps/terminal`; the root `CLAUDE.md` says where, under "Board and page chrome".

### Asset colours change meaning

Four classes change hue: perps from iris to orange, on-chain from magenta to iris, memecoins from lime to magenta, NFTs from coral to cream or ink. Say it in the release notes: people have learned that iris means perps, and from that day it means on-chain.

- Most of the change is `lib/asset-class/visuals.ts`, which every badge, tab and chip reads. The launchpad and curve panes, the NFT panes and the stocks connect dialog also name a class colour themselves.
- `lib/asset-class/__tests__/visuals.test.ts` keeps classes 40 degrees apart on the colour wheel. Gold and orange are 30 apart and cream has no hue, so replace it with the distance rule in `src/__tests__/asset-classes.test.ts` here.
- The Discovery tabs take the order of `ASSET_ORDER`: Predictions moves between On-chain and Memecoins.

### From old to new

| Today                               | Becomes                                                                           |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| `font-serif` headings               | `type.answer` when loud, `type.title` when medium                                 |
| Small mono capitals above a heading | A bubble, or nothing                                                              |
| Column headers in capitals          | The same. In a table they are labels                                              |
| `rounded-[14px]` columns            | `rounded-board`                                                                   |
| Header chips at 10px                | The same size, `rounded-chip` on `bg-card`                                        |
| Outlines around cards               | None. Keep them on the workflow and bot canvases, where the outline is the object |
| Shadows                             | On menus, popovers and dialogs only                                               |
| The iris to cyan gradient for AI    | Solid iris with ink on it                                                         |
| The ten colours of the rail         | `--section-*`, one solid block for where you are                                  |

## Check every change

- All 18 themes, dark and light. Boomerg first: square corners and its own fonts.
- English, German and Japanese on every surface with a heading: the longest, and one without Space Grotesk.
- 1440px wide, 800px wide, then the phone.
- Reduced motion on.
- A board next to its old self: every price and every row in the same place, at the same frame rate.
- The docs pages that show the surface, with new screenshots, in the same change.
