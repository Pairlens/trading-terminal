# The look

Pairlens talks like a person and is built like a tool. The site asks what a visitor would ask, answers in a few huge words, and then shows the real thing.

## Five rules

1. **Ask, then answer.** Open a section with a question in a speech bubble and answer it underneath in two to four words. The question is one a visitor has. The answer settles it.
2. **One flat colour per section.** A section stands on one field, on `cream`, or on the page. Neighbours never share a colour. No gradients, no glow, no pattern.
3. **Everything starts on the left edge.** Bubble, answer, paragraph and proof share one left line. Read down, never across. Nothing is centred.
4. **Show the real thing.** Real screenshots, real logos, real code, a real receipt with every line at zero. When data is made up, say so next to it: "Example prices."
5. **Things feel put down, not floated.** Keys press, stickers peel, paper prints, tiles land. Only paper and stickers cast a shadow.

## Colour

A ground decides everything that stands on it. Put `Ground` around the section, and its text, bubbles, buttons and chips follow.

| Ground  | Text           | Quiet text      | Bubble                      | Main button                                                          | Second button            |
| ------- | -------------- | --------------- | --------------------------- | -------------------------------------------------------------------- | ------------------------ |
| A field | ink            | ink             | ink, white text             | ink, white text                                                      | cream, ink text          |
| `cream` | ink            | `--cream-muted` | `--iris-deep`, white text   | ink, white text                                                      | `--field-well`, ink text |
| `page`  | `--foreground` | `--quiet`       | cream in dark, ink in light | cream in dark, ink in light. The theme's `--primary` in the terminal | `--well`                 |
| `panel` | `--foreground` | `--quiet`       | the same                    | the same                                                             | `--well`                 |

- Never put white text on a field. It reads between 1.9:1 and 2.6:1.
- Never fade ink on a field to make it quieter. Make it smaller or lighter in weight.
- Use `cream` once on a page. It is the rest between two loud sections.
- A tile never has the colour of the section it stands on, or it is not there. On cyan the cyan tile is `cream` (`tileHue`).
- On the site a field means nothing. Pick one that differs from its neighbours. Two exceptions: an asset class keeps its colour everywhere, and the launch block that closes a page is always green.
- Fields, ink, cream and the asset-class colours belong to the brand. No theme sets them.

### Asset classes

| Class       | Fill    |                             |
| ----------- | ------- | --------------------------- |
| Spot        | gold    |                             |
| Stocks      | green   |                             |
| Perps       | orange  |                             |
| On-chain    | iris    |                             |
| Predictions | cyan    |                             |
| Memecoins   | magenta |                             |
| NFTs        | none    | cream in dark, ink in light |

- Show them in this order, which `ASSET_ORDER` holds. Gold and orange are the closest pair, then iris and magenta, and in this order neither pair touches.
- The fill carries ink text and never changes. For an icon or a short label use the `-text` version, which is darker in light themes.
- Always next to the name or the icon. Some people cannot tell gold from orange.
- Never set a number in one.

## Type

Three faces, one job each.

- **Space Grotesk** says things: answers, headings, bubbles, big numbers.
- **Hanken Grotesk** explains things: paragraphs, buttons, labels, menus.
- **JetBrains Mono** reports things: prices, code, the receipt.

The bigger the type, the tighter the tracking. The classes hold both, so use `type.answer` and never a size of your own.

- Keep an answer at two lines or fewer. If it needs three, cut words before you cut size.
- Paragraphs stop at 620px wide.
- Never use all capitals, a small label above a heading, or a coloured word inside a heading. The headers of a data table are the exception.
- `largest` is for one line on the whole site, "No catch.", and for the top of a store.

## Shape and space

- **Corners tell you what a thing is.** 12px can be pressed. 14px holds something. 34px with a tight corner at the bottom left is somebody speaking. A quarter of the side is somebody else's mark.
- **Colour fills the screen, content stops at 1440px.** On a wide monitor a section keeps its colour from edge to edge, and what is on it stays in one centred column. `--space-gutter` does this by itself, so use it as the side padding of anything that spans the screen, and nowhere else.
- **A cause and its result stay together.** On a phone they rarely fit on one screen. Put both on one piece of one colour, and keep the cause on top while the result scrolls by, as the request on Home does.
- **No outlines.** Separate things with colour and 10px of ground. Rules exist only inside a field: 2px, ink, between rows of one list.
- **Tiles never line up in equal squares.** On the 12 columns use 7 and 5, or 4, 4 and 4 with different content.
- **Fingers first.** On the site and on the phone the smallest thing you can tap is 44px tall.

## Pictures and marks

- Show the terminal itself: a clip, a still or the real page. Let it bleed off the bottom right of a tile.
- A clip says what it shows, plays only while on screen, and can be paused.
- Company logos sit on a white plate and are never recoloured. Use one only for something Pairlens connects to.
- Icons are thick ink shapes with no container, for words people already know by their mark, such as Windows or Apple. Inside the terminal keep Lucide.

## The logo

Dark sunglasses with one rising price in both lenses, next to the name. Use `Logo` wherever it can live, and the files in `logo/` for a picture, an email or a page without scripts.

- **Two drawings, never one recoloured.** On light and on a colour the shades are solid ink with the price cut out, so the ground shows through. On dark they are a light frame around a dark lens. `Logo` picks by itself. With files, take `-on-light` or `-on-dark`.
- **It must never look like cracked glass.** The frame stays in one piece, and the price stays inside the lens, away from its edge. That is why there are two sizes of drawing: `Logo` has a thicker line for glasses up to 70px wide, the files a finer one for anything bigger.
- **The eyes are behind the shades.** They show when the shades drop, and on the app icon the eyebrows show above them. No other face, no smile, no arms.
- **One thing may change colour:** in the terminal the price takes the colour of what is being traded (`asset`). The frame and the name are always ink or cream.
- **The app icon is on gold,** as three drawings: with eyebrows from 64px, only the shades below that, and one drawn on the pixel grid for 16px. `scripts/generate-brand-icons.ts` and `scripts/generate-desktop-icons.ts` make every icon from these files. Never edit a PNG by hand.
- Leave the height of the glasses free on every side, and more below them, because that is where they drop to. No plate, no outline, no shadow.

## Everyone can use it

- Text reads at 4.5:1 or better on every ground, in both modes. The tests measure it.
- State never depends on colour alone. A switch that is off is also crossed out, a chosen chip is also filled.
- One heading holds the bubble and the answer, so a screen reader hears both.
- Focus is a ring in the text colour, a little away from the control.

## Never

- A gradient, a glow, glass, or a soft shadow under a card. The fold of a sticker is the only shading there is.
- A row of outlined, rounded cards, all the same size.
- A heading that is a question with more questions right under it.
- Invented widgets, invented numbers, or the logo of a company we have no connection with.
- A field, a bubble or any idle movement next to a live price.
- Two buttons in different colours that do equally important things.
