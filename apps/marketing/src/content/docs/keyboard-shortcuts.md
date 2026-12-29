---
title: Keyboard shortcuts
searchTitle: Keyboard shortcuts for trading
description: Every shortcut in the terminal, the keys that place and cancel orders included, on macOS, Windows and Linux, plus two more keymaps and how to rebind any of it.
group: reference
order: 3
eyebrow: Reference
updated: 29 DEC 2026
readTime: 4 min read
---

macOS uses <kbd>⌘</kbd> and <kbd>⌥</kbd>. Windows and Linux use
<kbd>Ctrl</kbd> and <kbd>Alt</kbd>.

**If you learn one, learn <kbd>⌘K</kbd>.** It searches pairs, pages,
workspaces, panels, plugins and actions, which is the fastest route to almost
anything in the app.

Hold <kbd>⌘</kbd> for a beat anywhere in the terminal and every control that has
a shortcut shows it.

## Global

| Chord         | Action               |
| ------------- | -------------------- |
| <kbd>⌘K</kbd> | Open omni-search     |
| <kbd>⌘/</kbd> | Open the assistant   |
| <kbd>⌘J</kbd> | Open the assistant   |
| <kbd>⌘,</kbd> | Open settings        |
| <kbd>⇧F</kbd> | Toggle fullscreen    |
| <kbd>⌘N</kbd> | New window (desktop) |
| <kbd>⌘[</kbd> | Back                 |
| <kbd>⌘]</kbd> | Forward              |

The assistant answers to both chords. Prefer <kbd>⌘/</kbd> on the web terminal:
on Windows and Linux the other one is <kbd>Ctrl</kbd>+<kbd>J</kbd>, which Chrome
and Firefox spend on their own Downloads panel before the page ever sees it.

## Sections

| Chord         | Goes to                 |
| ------------- | ----------------------- |
| <kbd>⌥1</kbd> | Pairs                   |
| <kbd>⌥2</kbd> | Charts                  |
| <kbd>⌥3</kbd> | Notifications           |
| <kbd>⌥4</kbd> | Workflows               |
| <kbd>⌥5</kbd> | Indicators & Strategies |
| <kbd>⌥6</kbd> | Accounts                |
| <kbd>⌥7</kbd> | Plugins                 |
| <kbd>⌥8</kbd> | Your workspaces         |
| <kbd>⌥9</kbd> | Workspace Store         |
| <kbd>⌥0</kbd> | Research                |
| <kbd>⌥B</kbd> | Bots                    |

## Orders

These work on the [order ticket](/docs/place-an-order) on screen.

| Chord                                                   | Action                                                   |
| ------------------------------------------------------- | -------------------------------------------------------- |
| <kbd>⇧B</kbd>                                           | Buy what the ticket says                                 |
| <kbd>⇧S</kbd>                                           | Sell what the ticket says                                |
| <kbd>⇧X</kbd>                                           | Cancel the waiting orders of this pair and account       |
| <kbd>⇧1</kbd> <kbd>⇧2</kbd> <kbd>⇧3</kbd> <kbd>⇧4</kbd> | Pick one of the quick amounts, or share of what you hold |

They are off at first. The first press sends nothing: it asks whether you want
them. Say yes once and this device remembers. From then on **one press is an
order**, without a second question, so a live account sends real money. Switch
them off again in **Settings → Keyboard**, under **Place orders with a key**.

- **The amount is the one in the ticket.** So are the order type, the limit price,
  the leverage and the exits. It stays there after the order, for the next one.
- **Your checks stay.** [Risk guardrails](/docs/risk-guardrails) can still block the
  order, and a [locked terminal](/docs/settings#terminal-lock) still asks for your
  password.
- **You have to see the ticket.** Behind a tab or scrolled away, nothing is sent and
  a message says why. While a dialog is open the keys do nothing. With two tickets on screen, the one you
  clicked last has the keys, and it shows them on Buy and Sell.
- **⇧X leaves your stop losses.** It cancels limit orders only. Anything with a
  trigger price stays, and so does a take profit that goes together with a stop.
- **Holding a key down is one order.**

The [NFT](/docs/nft-trading) ticket has no order keys, nor has the basket ticket or a
phone. The desktop app has them from the version after 0.15.

## Workspace

| Chord          | Action                  |
| -------------- | ----------------------- |
| <kbd>⌘⇧P</kbd> | Add a panel             |
| <kbd>⌘⇧L</kbd> | Open the workspace menu |

## Timeframes

Press a digit and the active chart switches.

| Key | Timeframe | Key | Timeframe |
| --- | --------- | --- | --------- |
| 1   | 1m        | 6   | 2h        |
| 2   | 5m        | 7   | 4h        |
| 3   | 15m       | 8   | 1D        |
| 4   | 30m       | 9   | 1W        |
| 5   | 1h        | 0   | 3D        |

Monthly ships without a chord. Assign one in **Settings → Keyboard** if you want
it.

## Chart

| Chord                                     | Action                                                     |
| ----------------------------------------- | ---------------------------------------------------------- |
| <kbd>⌘I</kbd>                             | Open the indicator picker                                  |
| <kbd>⌘Z</kbd>                             | Undo                                                       |
| <kbd>⇧⌘Z</kbd>                            | Redo                                                       |
| <kbd>Delete</kbd> or <kbd>Backspace</kbd> | Delete the selected drawing                                |
| <kbd>Esc</kbd>                            | Exit fullscreen, close the picker, or drop the active tool |
| <kbd>⇧</kbd> + drag                       | Quick measure, gone when you let go                        |

With a drawing selected, <kbd>]</kbd> and <kbd>[</kbd> bring it to the front or send
it to the back, <kbd>⌥↑</kbd> and <kbd>⌥↓</kbd> move it one step, <kbd>H</kbd> hides
it and <kbd>L</kbd> locks it. While you draw, <kbd>⇧</kbd> keeps the line straight,
<kbd>⌥</kbd> lets go of the magnet, <kbd>⌫</kbd> takes the last point back and
<kbd>↵</kbd> ends a polyline.

## Drawing tools

Hold <kbd>⌥</kbd> (<kbd>Alt</kbd>) and press:

| Chord         | Tool            | Chord         | Tool       |
| ------------- | --------------- | ------------- | ---------- |
| <kbd>⌥T</kbd> | Trend Line      | <kbd>⌥I</kbd> | Info Line  |
| <kbd>⌥Y</kbd> | Ray             | <kbd>⌥A</kbd> | Arrow      |
| <kbd>⌥E</kbd> | Extended Line   | <kbd>⌥X</kbd> | Text       |
| <kbd>⌥H</kbd> | Horizontal Line | <kbd>⌥R</kbd> | Rectangle  |
| <kbd>⌥V</kbd> | Vertical Line   | <kbd>⌥F</kbd> | Fibonacci  |
| <kbd>⌥C</kbd> | Cross Line      | <kbd>⌥M</kbd> | Measure    |
| <kbd>⌥L</kbd> | Long Position   | <kbd>⌥D</kbd> | Date Range |
| <kbd>⌥S</kbd> | Short Position  |               |            |

## Script editor

| Chord         | Action                                              |
| ------------- | --------------------------------------------------- |
| <kbd>⌘↵</kbd> | Run the open script, from the code or from the page |

## Memecoin lists

These work while [the preview of a coin](/docs/memecoins#look-inside-a-coin) is open.

| Key                          | Action                        |
| ---------------------------- | ----------------------------- |
| <kbd>↓</kbd> or <kbd>↑</kbd> | The next or the previous coin |
| <kbd>C</kbd>                 | Copy the address of the coin  |
| <kbd>Enter</kbd>             | Open its chart and ticket     |
| <kbd>Esc</kbd>               | Close the preview             |

## Shipped without a chord, on purpose

**Lock terminal** and **hard lock** arrive unbound. The obvious chords belong to
the workspace menu, your browser's address bar and macOS's own screen lock, and
hard lock stops live automation, which is the wrong thing to fire by accident.
Assign either one in **Settings → Keyboard**.

## Two other keymaps

**Settings → Keyboard** offers alternatives if you are coming from somewhere
else.

**TradingView** matches their drawing chords, moves redo to <kbd>⌘Y</kbd>, and
spends the freed <kbd>⌥</kbd> letters the way TradingView does.

**Bloomberg** puts section navigation on the function keys, F2 through F11, with
F1 also opening search.

Either way, every individual shortcut is rebindable, and any command shipped
without one can be given one.

## How routing works

Chart shortcuts do not require the chart to have focus. They go to the chart
panel you last pointed at or focused, so a digit still switches the timeframe
while your cursor is over the order book.

They are suppressed while you are typing in a field, and while a dialog or menu
outside the chart is open, so pressing "1" in a search box types a 1.

The order keys make one exception. They work while the cursor is in the amount or the
price of the ticket, which take digits and no letters, so you can type 500 and press
<kbd>⇧B</kbd>.
