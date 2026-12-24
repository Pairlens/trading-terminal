// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { PANE_VIEW_SLOT } from '../types'
import type { TerminalLayout } from '../types'

// Raw discovery/home layout geometry. Kept as a leaf module (no catalog import)
// so the Workspace Store catalog can wrap these into templates without a cycle.

// Default home: everything on this board works without an account. It opens on
// what moved and why rather than on a list of pairs.
//
// Reading order left to right: the size and the mood of the market (pulse over
// Fear and Greed over the sectors), what moved in it (one full-height ranking,
// the pane here that can always use another row), and then the reader's own
// side of it: the watchlist, and the news that explains both.
//
// The two outer columns are the narrow ones because their panes are written
// for a column: the pulse is a page to read there, and a strip of five equal
// figures when somebody gives it the width of a board.
//
// The markets scanner is not on this board: it is a jumping-off point rather
// than something to read, and it duplicates what search does from any screen.
//
// The three snapshot panes all read what `use-top-coins-snapshot` already
// fetches, so the board costs one REST call rather than three.
export const DISCOVERY_HOME: TerminalLayout = {
  version: 1,
  columns: [
    {
      id: 'col-pulse',
      widthPercent: 23.5,
      cells: [
        {
          id: 'cell-pulse',
          heightPercent: 51,
          activeTabIndex: 0,
          panes: [{ id: 'pane-market-pulse', type: 'market-pulse' }],
        },
        {
          id: 'cell-fear-greed',
          heightPercent: 20,
          activeTabIndex: 0,
          panes: [{ id: 'pane-fear-greed', type: 'fear-greed' }],
        },
        {
          id: 'cell-sectors',
          heightPercent: 29,
          activeTabIndex: 0,
          panes: [{ id: 'pane-sector-tape', type: 'sector-tape' }],
        },
      ],
    },
    {
      id: 'col-movers',
      widthPercent: 52.3,
      cells: [
        {
          id: 'cell-movers',
          heightPercent: 100,
          activeTabIndex: 0,
          panes: [{ id: 'pane-movers', type: 'movers' }],
        },
      ],
    },
    {
      id: 'col-rail',
      widthPercent: 24.2,
      cells: [
        {
          id: 'cell-watchlist',
          heightPercent: 41,
          activeTabIndex: 0,
          panes: [{ id: 'pane-watchlist', type: 'watchlist' }],
        },
        {
          id: 'cell-news',
          heightPercent: 59,
          activeTabIndex: 0,
          panes: [{ id: 'pane-news', type: 'news' }],
        },
      ],
    },
  ],
}

// The same page in an ultrawide window: two more lists of movers, and the whole
// market as a map with the coin you point at read out below it. The rail of
// small figures and the news keep the width they are written for.
export const DISCOVERY_HOME_WIDE: TerminalLayout = {
  version: 1,
  columns: [
    {
      id: 'col-pulse',
      widthPercent: 9.8,
      cells: [
        {
          id: 'cell-pulse',
          heightPercent: 34,
          activeTabIndex: 0,
          panes: [{ id: 'pane-market-pulse', type: 'market-pulse' }],
        },
        {
          id: 'cell-fear-greed',
          heightPercent: 13,
          activeTabIndex: 0,
          panes: [{ id: 'pane-fear-greed', type: 'fear-greed' }],
        },
        {
          id: 'cell-sectors',
          heightPercent: 23,
          activeTabIndex: 0,
          panes: [{ id: 'pane-sector-tape', type: 'sector-tape' }],
        },
        {
          id: 'cell-watchlist',
          heightPercent: 30,
          activeTabIndex: 0,
          panes: [{ id: 'pane-watchlist', type: 'watchlist' }],
        },
      ],
    },
    {
      id: 'col-movers',
      widthPercent: 18.4,
      cells: [
        {
          id: 'cell-movers',
          heightPercent: 100,
          activeTabIndex: 0,
          panes: [{ id: 'pane-movers', type: 'movers' }],
        },
      ],
    },
    {
      id: 'col-movers-more',
      widthPercent: 18.4,
      cells: [
        {
          id: 'cell-losers',
          heightPercent: 57,
          activeTabIndex: 0,
          panes: [
            {
              id: 'pane-movers-losers',
              type: 'movers',
              overrides: { [PANE_VIEW_SLOT]: 'losers' },
            },
          ],
        },
        {
          id: 'cell-unusual',
          heightPercent: 43,
          activeTabIndex: 0,
          panes: [
            {
              id: 'pane-movers-unusual',
              type: 'movers',
              overrides: { [PANE_VIEW_SLOT]: 'unusual' },
            },
          ],
        },
      ],
    },
    {
      id: 'col-heatmap',
      widthPercent: 40.6,
      cells: [
        {
          id: 'cell-heatmap',
          heightPercent: 100,
          activeTabIndex: 0,
          panes: [{ id: 'pane-heatmap', type: 'heatmap' }],
        },
      ],
    },
    {
      id: 'col-rail',
      widthPercent: 12.8,
      cells: [
        {
          id: 'cell-news',
          heightPercent: 60,
          activeTabIndex: 0,
          panes: [{ id: 'pane-news', type: 'news' }],
        },
        {
          id: 'cell-calendar',
          heightPercent: 40,
          activeTabIndex: 0,
          panes: [{ id: 'pane-economic-calendar', type: 'economic-calendar' }],
        },
      ],
    },
  ],
}

export const DISCOVERY_MARKETS: TerminalLayout = {
  version: 1,
  columns: [
    {
      id: 'col-main',
      widthPercent: 100,
      cells: [
        {
          id: 'cell-markets',
          heightPercent: 100,
          activeTabIndex: 0,
          panes: [{ id: 'pane-markets', type: 'markets' }],
        },
      ],
    },
  ],
}

export const DISCOVERY_OVERVIEW: TerminalLayout = {
  version: 1,
  columns: [
    {
      id: 'col-left',
      widthPercent: 65,
      cells: [
        {
          id: 'cell-markets',
          heightPercent: 100,
          activeTabIndex: 0,
          panes: [{ id: 'pane-markets', type: 'markets' }],
        },
      ],
    },
    {
      id: 'col-right',
      widthPercent: 35,
      cells: [
        {
          id: 'cell-trending',
          heightPercent: 50,
          activeTabIndex: 0,
          panes: [{ id: 'pane-trending', type: 'top-coins' }],
        },
        {
          id: 'cell-watchlist',
          heightPercent: 50,
          activeTabIndex: 0,
          panes: [{ id: 'pane-watchlist', type: 'watchlist' }],
        },
      ],
    },
  ],
}

export const DISCOVERY_ANALYSIS: TerminalLayout = {
  version: 1,
  columns: [
    {
      id: 'col-left',
      widthPercent: 40,
      cells: [
        {
          id: 'cell-markets',
          heightPercent: 100,
          activeTabIndex: 0,
          panes: [{ id: 'pane-markets', type: 'markets' }],
        },
      ],
    },
    {
      id: 'col-center',
      widthPercent: 35,
      cells: [
        {
          id: 'cell-heatmap',
          heightPercent: 100,
          activeTabIndex: 0,
          panes: [{ id: 'pane-heatmap', type: 'heatmap' }],
        },
      ],
    },
    {
      id: 'col-right',
      widthPercent: 25,
      cells: [
        {
          id: 'cell-trending',
          heightPercent: 50,
          activeTabIndex: 0,
          panes: [{ id: 'pane-trending', type: 'top-coins' }],
        },
        {
          id: 'cell-watchlist',
          heightPercent: 50,
          activeTabIndex: 0,
          panes: [{ id: 'pane-watchlist', type: 'watchlist' }],
        },
      ],
    },
  ],
}

export const DISCOVERY_NEWS: TerminalLayout = {
  version: 1,
  columns: [
    {
      id: 'col-left',
      widthPercent: 55,
      cells: [
        {
          id: 'cell-markets',
          heightPercent: 100,
          activeTabIndex: 0,
          panes: [{ id: 'pane-markets', type: 'markets' }],
        },
      ],
    },
    {
      id: 'col-right',
      widthPercent: 45,
      cells: [
        {
          id: 'cell-trending',
          heightPercent: 40,
          activeTabIndex: 0,
          panes: [{ id: 'pane-trending', type: 'top-coins' }],
        },
        {
          id: 'cell-news',
          heightPercent: 60,
          activeTabIndex: 0,
          panes: [{ id: 'pane-news', type: 'news' }],
        },
      ],
    },
  ],
}
