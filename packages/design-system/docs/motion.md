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

What opens also closes, and it closes the way it opened. Something big that grew out of something small goes back into that same thing, and every part lands on its twin: the clip on the clip, the title on the title. The clips on Home do this (`apps/marketing/src/lib/grow.ts`).

A panel closes with its movement played backwards, faster. The phone menu does this: iris pours out of the Menu button, the page names fall in with it, and Close sends everything back into the button. Pressing it halfway turns it around from where it is.

Press is not a curve. A button moves down by `--press` in `--time-press` (.15s) and comes back when it is let go.

Launch in browser is the one button that does more, because pressing it is the moment the whole site is for. Volume bars in the colours of the asset classes rise in it and follow the pointer. On a press they fill it, and the same bars rise over the page and end in the dark the terminal opens in, with the logo on it. The page is left after half a second, while the browser is already fetching the terminal. No other button gets this, or it stops being special.

## What follows the scroll

A scroll is a hand too. The receipt comes out of its printer as fast as the page is scrolled, first line first, so nobody misses the start and nobody waits for the end. Do this with `position: sticky`, not with a scroll listener: a phone draws it without a hitch, and it is simply all there for a reader who asked for less motion. One per page.

The top bar is the other thing a scroll moves, on every screen. It leaves with the page, slides back in as soon as the reader scrolls up a little, and slides out when they go on. The main button of the site is in it, so the way into the terminal is never more than a small scroll away. On Home that button also stands next to the first words. It is one button for the reader: when the hero comes back into sight it flies out of the bar into its place there, instead of one disappearing and another being there already. Whatever sticks to the top of a page adds `var(--bar-back)` to its `top`, so the bar never covers it.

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
