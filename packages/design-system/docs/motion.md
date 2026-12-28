# Motion

Movement answers a hand, or shows how a thing works. It never decorates and never reveals a page section by section.

## Which curve

Pick by what the thing is doing. In Tailwind they are `ease-settle`, `ease-drop` and so on.

| Variable        | The thing                                                                   | Time                 |
| --------------- | --------------------------------------------------------------------------- | -------------------- |
| `--ease-settle` | Opens, slides or swaps because of the reader: a FAQ answer, an asset column | .2s to .6s           |
| `--ease-arrive` | Appears for the first time                                                  | .5s to .6s           |
| `--ease-drop`   | Is put down: a tile, a sticker. Goes slightly too far and comes back        | .5s                  |
| `--ease-knob`   | Snaps: the knob of a switch                                                 | `--time-switch`, .3s |
| `--ease-pour`   | Is a colour pouring out of the button that was pressed                      | `--time-pour`, .75s  |

What opens also closes, and it closes the way it opened. A list comes out from under its heading and the names follow one after the other, never all at once and never without movement. Something big that grew out of something small goes back into that same thing, and every part lands on its twin: the clip on the clip, the title on the title. The clips on Home do this (`apps/marketing/src/lib/grow.ts`).

A panel closes with its movement played backwards, faster. The phone menu does this: iris pours out of the Menu button, the page names fall in with it, and Close sends everything back into the button. Pressing it halfway turns it around from where it is.

Press is not a curve. A button moves down by `--press` in `--time-press` (.15s) and comes back when it is let go.

Launch in browser is the one button that does more, because pressing it is the moment the whole site is for. Volume bars in the colours of the asset classes rise in it and follow the pointer. On a press they fill it, and the same bars rise over the page and end in the dark the terminal opens in, with the logo on it. The page is left after half a second, while the browser is already fetching the terminal. No other button gets this, or it stops being special.

## What the pointer finds

A word in the top bar does not look like a button, so it says so under the pointer: a block in the colour of the page it opens. There is one block, and it travels from word to word with `--ease-settle`. In the colour of the ground it stands on it would not be there, so then it is cream. The solid block is the page the reader is on, and the travelling one steps aside for it. Names in a list, like the pages of the docs, get a block in the colour of their section. Under a finger there is no pointer, and none of this is needed.

Two of the words open a panel instead of a page. The block under the pointer is cream there and becomes the tab of the panel: the panel pours out of it, the pages in it drop onto their places as tiles in their own colours, and the page behind steps back. When the pointer goes on to the other word the tab goes with it, the cream stays where it is, and the tiles go by like a train: the old ones leave on one side while the new ones come in on the other. The panels have the same place and the same size, or this would jump. Closing pours it all back into its word, faster. A tile shows something real from its page, a picture of the terminal or an answer it gave, never an icon, and the page opens out of the tile that was pressed.

The panel gives a hand some time: it opens after 70ms on a word, other words may be crossed on the way into it, and it waits a quarter of a second before it closes. A press opens and closes it as well, the arrow down goes into it, and Escape goes back to the word. All of it is `links` in `behaviors.ts`. Below 960px there are no panels: the menu names every page, under the same two words.

The GitHub link hints at what to do there. Under the pointer night opens out of the star next to the count, and one star after the other joins up into a constellation. It is a chart going up: it goes under the word, through the star, which turns gold when the line gets there, and over the count, and its last star keeps moving like a live price. When the pointer leaves, all of it goes back the way it came. The site never says that somebody starred the repository, and the count never moves. In the phone's menu the night falls on the press, over all of the menu, and the menu closes once the last star is lit: until the press the other names stay readable. Under `prefers-reduced-motion` the whole constellation is simply there, and the menu stays as it is.

## From page to page

Every page of the site opens on a colour of its own, and going there is that colour. The link that was pressed opens into the next page: a shape grows out of it, with one small corner next to the link like a speech bubble, until it is the whole screen. By then the page is there, and its question drops onto the colour with `--ease-drop`. It takes under half a second and also covers the wait. When the wait is longer than that, the name of the page lands on the colour.

- Going back plays it backwards. The page closes into the link it came out of, or into the Menu button when that link was in the phone's menu, or into the word whose panel it was in.
- The logo of a plugin comes along to its page. It is picked up where it was pressed, waits on the colour, and lands next to the name. "All 76 plugins" sends it home into its card, to the spot of the list the reader left. Give a logo `data-travels` and it takes part.
- The top bar stays where it is and changes colour as the edge of the shape passes over it. Launch in browser flies to where the next page has it.
- A phone that shows the way back under the finger has already done it. There is no second movement.
- From one article of the docs to another only the article changes. The list keeps its place and its open sections, the solid block travels to the new name, and the article leaves and arrives in the same direction as the block.
- A link to a part of the same page scrolls there.

A new page needs one line in `apps/marketing/src/lib/pages.ts`: its name and the ground it opens on. A test compares it with the page. The page of a plugin has no line there: the link itself says its name and colour, in `data-page` and `data-page-on`. The movement is in `apps/marketing/src/scripts/page-turn.ts` and `docs-turn.ts`.

## What follows the scroll

A scroll is a hand too. The receipt comes out of its printer as fast as the page is scrolled, first line first, so nobody misses the start and nobody waits for the end. Do this with `position: sticky`, not with a scroll listener: a phone draws it without a hitch, and it is simply all there for a reader who asked for less motion. One per page.

The top bar is the other thing a scroll moves, on every screen. It leaves with the page, slides back in as soon as the reader scrolls up a little, and slides out when they go on. The main button of the site is in it, so the way into the terminal is never more than a small scroll away. On Home that button also stands next to the first words. It is one button for the reader: when the hero comes back into sight it flies out of the bar into its place there, instead of one disappearing and another being there already. Whatever sticks to the top of a page adds `var(--bar-back)` to its `top`, so the bar never covers it.

One thing on the site takes over the whole window: the demo on /charts. It is a card in the first screen, grows with the scroll until it is the window, and folds back into a card further down, still wearing what the reader put on it. What makes that feel good, for the next thing that wants to do it:

- It changes size for real. A picture that is scaled up has blurry words and fat lines, and the reader sees the swap to the real thing. A chart shows more of the past instead, with candles of the same size.
- It goes where the scroll says, with a lag of a few hundredths of a second, so a mouse wheel does not make it stutter. It never holds the scroll: the page moves on with every turn of the wheel and every finger, wherever they are.
- What only fits in the big size comes in when it is nearly there, and has left before it is a card again. Until then it is `inert`.
- The way out is as visible as the way in. When the window is full, nothing else on the screen says that the page goes on, so a sign springs in from the bottom right corner: "Keep scrolling", what comes next, and a ring that fills with every bit of scrolling. Its arrow nods three times and then holds still. On a phone it is only the ring, at the end of the last row.
- For a reader who asked for less motion, and without scripts, there is nothing to scroll through.

The arithmetic is in `apps/marketing/src/components/charts/play/stage.ts`, and `useStage.ts` moves the box. Only one of these on the site.

A number that is measured in front of the reader starts when most of its picture is on the screen, begins again if they leave in the middle, and can be run again with a press. If the answer to a press is above the screen, the page scrolls to it first (`apps/marketing/src/components/charts/Speed.tsx`).

A change of clothes starts at the button that was pressed: the new look pours out of it over the old one, with an edge in the colour of its text (`wash.ts`). A change of data goes from left to right, the way a chart is read.

The section under it wears whatever its chart wears: the ground, the letters, what is behind the candles. Along its rail the looks follow the finger at once, with no animation in between, and a press pours the new one out of where the finger is. Nothing changes size with the letters, so the page never jumps.

## What is moved by hand

A tile or a pane that is picked up shrinks into the hand, leans a little with the movement, and hangs from the spot where it was grabbed. The rest goes dark. A solid iris gap shows where it will land, at its final size, and the tile that was there slides out of the way with `--ease-settle` at once, before anything is let go. Letting go lands it with `--ease-drop` and the tiles around it give a small nudge. Escape sends everything back.

Size changes for real, never with a scale, so words do not stretch. Two handles pressed one after the other move the same tiles with the same movement, and so do the arrow keys. `apps/marketing/src/lib/moving-tiles.ts` does all of this for Home.

## The logo looks back

On the site the price in the lenses moves all the time, the way a live one does (`<Logo open />`). When the pointer comes close, the shades drop, one eyebrow goes up and the eyes follow the pointer. When it leaves, the shades go back up. The reader is there for a minute, so it may be playful.

In the terminal it must never be in the way of somebody changing asset class or page (`<Logo peek="rest" />`). The line holds still, because next to it a moving line means a moving market. The shades drop only when the pointer has stayed on the logo itself for five seconds. A press starts the wait again, and leaving puts them back at once.

One logo per screen is alive. Any other, such as the one on the receipt, is a picture.

## What may move on its own

Only something that teaches: tiles changing places, requests typing themselves, a date slider that nudges itself, clips of the terminal. Each one

- starts when somebody can really see it, not when its first edge appears: `onScreen()` waits until most of it is there, or until it fills most of a small screen,
- stops when it leaves, and a story with a beginning starts over the next time it is seen,
- has a pause button in sight, in its own section (`PauseButton` finds it),
- gives way as soon as the reader takes over: typing in the ask box ends the example requests,
- holds still under `prefers-reduced-motion`. Check that in scripts too, with `reducedMotion()`, not only in CSS.

Keep it to one moving section at a time on screen. The price in the logo is the one thing that moves next to it: it teaches nothing and has no pause button, so it stays as small as the top bar, stops off screen and holds still under `prefers-reduced-motion`.

## In the terminal

- Loud and medium surfaces use the curves above.
- On a board, movement means the market moved. Nothing else may. Keep today's `--dur-fast`, `--dur-base` and `--dur-slow` for opening, closing and dragging.
- `--ease-drop` fits a pane that has just been dropped into place. `--ease-pour` fits the assistant when it takes a request.
- A price never slides, bounces or counts up. It changes.
- A price that changed gets a wash behind it that fades, and an arrow. Its colour comes and goes at once. On anything live only `transform` and `opacity` may be animated: a colour or a width that fades is painted again for every frame, and with thirty rows the whole board stutters.
