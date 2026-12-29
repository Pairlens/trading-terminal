# Words

Write the way a person would answer across a table. Say what works first, say what the reader gets, then stop.

## Question and answer

The question is what a visitor would ask out loud, with their doubt left in. The answer is a full stop.

| Question                         | Answer                      |
| -------------------------------- | --------------------------- |
| Can I set it up my way?          | Move everything.            |
| What can I trade?                | Bitcoin. Apple. One window. |
| Does it work on my phone?        | Just open it.               |
| What is the catch?               | No catch.                   |
| So who is in charge?             | You are.                    |
| Can I sell what I build with it? | Please do.                  |

- Two to four words. Up to seven when the joke needs them: "Ask your agent to read it for you."
- An answer is true on its own. If it needs a footnote, it is the wrong answer.
- Many people read only the large words, so an answer makes sense without its question. "Pairlens takes no cut of your trades." does. "No cut." and "Them." do not. Naming what it is about may take up to eight words, in letters a size smaller.
- Never answer a question with a question. A block that lists questions opens with a statement: "Straight answers."

## Sell the benefit, not the paperwork

| Instead of        | Write                             | Because                                                                        |
| ----------------- | --------------------------------- | ------------------------------------------------------------------------------ |
| Send us a folder. | Build it. We ship it.             | The reader cares what happens to their plugin, not how files travel.           |
| Same address.     | Open the same link on your phone. | Say what to do. Do not make people decode it.                                  |
| Seven markets.    | Seven asset classes.              | Crypto, stocks and predictions are classes. A market is one pair on one venue. |
| 91                | 91 indicators built in            | A number without its unit means nothing.                                       |

## Say it plainly

- Sentence case everywhere, buttons and menus included.
- Buttons say what happens: "Print it again", "Copy", "Launch in browser". Not "Submit" or "Learn more".
- Short words, active verbs, "you". Vary the length of sentences and keep some short.
- Join thoughts with a comma, a colon or a new sentence. Never with a long dash of either kind.
- Spell it "license".

## Get the facts right

- **The terminal is public, not "open source".** Every line of it can be read, and its license is the Functional Source License, which turns into Apache 2.0 two years after each release. Write "every line is public" or "source-available".
- **The charting library is open source.** It is MIT. Say so.
- Counts come from the code on the day you write them, such as the number of plugins or themes. Check them again before you ship.
- A number read from somewhere else, such as GitHub stars, is left out when it cannot be read. Never write a stand-in.
- Prices, orders, chats and backtests used as examples are labelled as examples.
- Do not offer what does not exist. The public docs have search, with no AI in it.

## Legal text

Every marketing page ends with "Risk disclosure & terms", word for word as `LEGAL_DISCLAIMER` in `apps/marketing/src/lib/site.ts` has it, with its links to Privacy, Terms and Licensing. Never shorten it, reword it or hide it behind a click. `LegalFooter` takes the text as a prop, so this package holds no second copy that could drift.

Inside the terminal the same holds for the acknowledgments under "Before you trade".
