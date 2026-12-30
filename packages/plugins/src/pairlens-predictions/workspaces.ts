// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Workspace presets shipped by `pairlens-predictions`.
 *
 * A leaf data module: plain boards, no runtime dependency on the plugin system or on
 * a connector. The terminal imports it through
 * its own subpath (`@pairlens/plugins/pairlens-predictions/workspaces`) to seed
 * the prediction class default at boot.
 */
import { board, onPair } from '@pairlens/shared/board'
import type { ContributedWorkspace } from '@pairlens/shared/plugin-types'

/**
 * Prediction Terminal — the default pair layout for the `prediction` asset
 * class. The pair here is an EVENT, so the board is built around a question
 * and every answer to it rather than around one contract.
 *
 * The event header leads: the question, the field as a strip of selectable
 * answers, its resolution source, and the probability being paid. A contract
 * is a sentence, and the sentence belongs above the chart rather than in a
 * tooltip.
 *
 * The chart is `prediction-chart`, not `chart`. A contract that trades between
 * 0 and 1 has no meaningful wick, drawings on a probability are numerology,
 * and the price chart can only ever draw one outcome — which is the wrong
 * instrument even here, where a binary market has two sides worth seeing
 * against each other.
 *
 * `outcome-ladder` opens the data strip, and that is the change this layout is
 * built around. Every answer is priced, sortable and stakeable from its own
 * row, so trading a prediction starts with reading the field and ends with
 * picking a side — not the other way round. The tape, the news moves and the
 * open contracts sit behind it as tabs.
 *
 * `event-brief` is the other correction. The criteria that decide the payout
 * used to live behind a chip in the header, one hover deep: a trader could
 * read a probability, size a stake and submit without ever seeing the sentence
 * that settles it. It now has a pane on the reading rail, above the event
 * browser, because the question next door is half the analysis and the rules
 * for the question in front of you are the other half.
 */
export const PREDICTION_TERMINAL_LAYOUT = board(
  [
    58,
    [21, 'event-header'],
    [40, 'prediction-chart'],
    [39, 'outcome-ladder', 'what-moved-it', 'trades', 'prediction-positions'],
  ],
  [19, [36, 'orderbook'], [64, 'trade-entry']],
  [23, [46, 'event-brief'], [54, 'events']],
)

/** Nothing behind a tab: the tape, the reasons and your contracts all show. */
export const PREDICTION_TERMINAL_WIDE = board(
  [15, [100, 'events']],
  [40, [15, 'event-header'], [47, 'prediction-chart'], [38, 'outcome-ladder']],
  [17, [45, 'event-brief'], [55, 'what-moved-it']],
  [15, [55, 'trades'], [45, 'prediction-positions']],
  [13, [42, 'orderbook'], [58, 'trade-entry']],
)

/**
 * Prediction Race — the layout for an event with many runners rather than two.
 * The header carries the runner count and the overround, the chart draws the
 * whole field, and the outcome ladder takes the bottom of the column.
 *
 * The chart is the point of this board. A race asks who is closing on whom,
 * and a single-series price chart answers a different question entirely: it
 * shows the favourite's line and leaves the crossover that decided the market
 * to be inferred from a table. `prediction-chart` puts every drawn runner on
 * one time axis in the colours the ladder and the basket already use, so the
 * three panes read as one race.
 *
 * The ladder is the fix for "show 124 more": every runner priced, sortable,
 * searchable, and stakeable from its own row, and it is where the chart sends
 * you for the runners past its own cap. The basket beside it sums to a stated
 * overround, so sweeping every outcome is visibly not free money. The brief
 * heads the right rail because a race publishes one settlement rule per runner
 * and picking the wrong strike is the cheapest way to lose on a correct call.
 */
export const PREDICTION_RACE_LAYOUT = board(
  [63, [19, 'event-header'], [43, 'prediction-chart'], [38, 'outcome-ladder']],
  [17, [30, 'orderbook'], [70, 'basket-ticket']],
  [20, [40, 'event-brief'], [36, 'trades'], [24, 'prediction-positions']],
)

export const PREDICTION_RACE_WIDE = board(
  [42, [16, 'event-header'], [84, 'prediction-chart']],
  [20, [100, 'outcome-ladder']],
  [12, [36, 'orderbook'], [64, 'basket-ticket']],
  [14, [45, 'event-brief'], [55, 'what-moved-it']],
  [12, [60, 'trades'], [40, 'prediction-positions']],
)

/**
 * Prediction Discovery — the home board for event markets. The scanner on the
 * default board reads a catalog of pairs, and prediction outcomes are never in
 * it: they are born and resolved daily. So the event board takes the wide
 * column here, with the categories that narrow it and what settles soonest on
 * one side, and the live crypto windows over the biggest odds moves on the
 * other.
 *
 * Everything on it states probabilities: a price here is what the market
 * believes. Cents appear on the two buttons that trade a crypto window, and no
 * dollar figure appears beside either.
 */
export const PREDICTION_DISCOVERY_LAYOUT = board(
  [16, [71, 'categories'], [29, 'resolving-soon']],
  [58, [100, 'event-board']],
  [26, [72, 'crypto-updown'], [28, 'odds-movers']],
)

export const PREDICTION_DISCOVERY_WIDE = board(
  [10, [100, 'categories']],
  [44, [100, 'event-board']],
  [18, [100, 'crypto-updown']],
  [14, [50, 'odds-movers'], [50, 'resolving-soon']],
  [14, [62, 'news'], [38, 'prediction-positions']],
)

/**
 * Crypto Up/Down — the board for the one prediction product that never stops.
 *
 * Both venues run a conveyor of "will BTC be higher at the close than it was
 * at the open" contracts: Kalshi a fifteen-minute window on five assets,
 * Polymarket an hourly and a daily one on four. They settle on spot crypto,
 * which is the only prediction product this terminal can price better than the
 * venue that lists it — the scanner puts the settlement reference and the live
 * tape on the same row, and neither venue's own site carries both.
 *
 * So the scanner takes the whole left column rather than a strip of it: eight
 * columns of numbers per row, and the comparison it exists for is BETWEEN
 * rows, not within one. Five windows close on the same boundary and the
 * question is which of them the market has wrong.
 *
 * The other side is bitcoin itself, on the chart. These windows settle on the
 * spot price a few minutes from now, so the price is the one thing nobody
 * should have to switch boards for. It keeps its own market whatever the board
 * is on, and the pair chip on it changes the coin.
 */
const BTC = { pairKey: 'BTC-USDT', market: 'okx' }

export const PREDICTION_CRYPTO_UPDOWN_LAYOUT = board(
  [58, [100, 'crypto-updown']],
  [42, [68, onPair('chart', BTC)], [32, 'prediction-positions', 'odds-movers']],
)

export const PREDICTION_CRYPTO_UPDOWN_WIDE = board(
  [38, [100, 'crypto-updown']],
  [36, [100, onPair('chart', BTC)]],
  [13, [100, onPair('trades', BTC)]],
  [13, [50, 'watchlist'], [50, 'prediction-positions', 'odds-movers']],
)

/**
 * Id of the event-market home board. Exported because the terminal's markets
 * pane offers this exact board as the way out of its predictions empty state,
 * and a bare string in a core pane is a rename waiting to break silently.
 */
export const PREDICTION_DISCOVERY_TEMPLATE_ID = 'template:prediction-discovery'

export const PREDICTIONS_WORKSPACES: Array<ContributedWorkspace> = [
  {
    id: 'template:prediction-terminal',
    name: 'Prediction Terminal',
    menuLabel: 'Default',
    context: 'pair',
    routeMenu: true,
    icon: 'Scale',
    tagline: 'The question, the rules, then the odds.',
    description:
      'The event at the top, the odds of every answer on one chart, and under it the headlines that moved them. The ticket says the most you can win and lose before you buy, and the rules that decide the result stand beside it.',
    facets: {
      traderTypes: ['news-trader', 'swing-trader'],
      assetClasses: ['predictions'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['predictions', 'events', 'contracts'],
    layout: PREDICTION_TERMINAL_LAYOUT,
    wide: PREDICTION_TERMINAL_WIDE,
    // No default market: a contract expires, so seeding a copied workspace
    // with one would chart a settled outcome next month.
    pairDefault: null,
  },
  {
    id: PREDICTION_DISCOVERY_TEMPLATE_ID,
    name: 'Prediction Discovery',
    // The Predictions section of Discovery opens on this board, so it is that
    // section's Default entry rather than one option among many.
    menuLabel: 'Default',
    context: 'discovery',
    routeMenu: true,
    icon: 'Vote',
    tagline: 'Every live question, by topic.',
    description:
      "A home board built for event contracts: categories over what settles soonest, the event board in the middle, and crypto's up and down windows over the biggest odds moves. Install a prediction venue such as Kalshi or Polymarket to fill it.",
    facets: {
      traderTypes: ['news-trader', 'swing-trader'],
      assetClasses: ['predictions'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['discovery', 'predictions', 'events'],
    layout: PREDICTION_DISCOVERY_LAYOUT,
    wide: PREDICTION_DISCOVERY_WIDE,
  },
  {
    id: 'template:prediction-crypto-updown',
    name: 'Crypto Up/Down',
    menuLabel: 'Crypto Up/Down',
    context: 'discovery',
    routeMenu: true,
    icon: 'Timer',
    tagline: 'Up or down, next to the live price.',
    description:
      'Will Bitcoin be higher at the end of the next fifteen minutes, the next hour or the day? The odds stand next to the live price, so you see how far it still has to go, with the big chart and the trades beside them. Needs Kalshi or Polymarket.',
    facets: {
      traderTypes: ['scalper', 'day-trader', 'news-trader'],
      assetClasses: ['predictions', 'crypto-spot'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['discovery', 'predictions', 'crypto', 'short-dated'],
    layout: PREDICTION_CRYPTO_UPDOWN_LAYOUT,
    wide: PREDICTION_CRYPTO_UPDOWN_WIDE,
  },
  {
    id: 'template:prediction-race',
    name: 'Prediction Race',
    menuLabel: 'Race',
    context: 'pair',
    routeMenu: true,
    icon: 'ListOrdered',
    tagline: 'Everyone in the race, on one chart.',
    description:
      'For events with many possible winners. One chart draws them all, so you see who is closing in on whom, and the list beside it has the price of each one. Pick several and buy them together.',
    facets: {
      traderTypes: ['news-trader', 'swing-trader'],
      assetClasses: ['predictions'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['predictions', 'events', 'race'],
    layout: PREDICTION_RACE_LAYOUT,
    wide: PREDICTION_RACE_WIDE,
    // No default market: a contract expires, so seeding a copied workspace
    // with one would chart a settled outcome next month.
    pairDefault: null,
  },
]
