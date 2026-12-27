// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Registry of per-section "first open" tips.
//
// Each section the user can navigate to maps to a short, data-driven tour.
// A step is copy (i18n keys) plus the part of the page it talks about: the
// first selector that is on screen wins, so a page that is empty on a first
// visit and full later can name both. The last one of every step is the
// section's own icon in the rail, which is always there.
//
// The IDs are the sections of the rail (`components/chrome/active-section.ts`).
import {
  Bell,
  Bot,
  ChartCandlestick,
  House,
  Layers,
  Plug,
  SquareFunction,
  Store,
  Wallet,
  Workflow,
} from 'lucide-react'

import type { LucideIcon } from 'lucide-react'
import type { Corner } from './tip-place'

export type SectionTourId =
  | 'pairs'
  | 'charts'
  | 'notifications'
  | 'workflows'
  | 'indicators'
  | 'accounts'
  | 'plugins'
  | 'workspaces'
  | 'workspace-store'
  | 'bots'

export interface SectionTourStep {
  /** i18n key for the step title */
  titleKey: string
  /** i18n key for the step description */
  descriptionKey: string
  /** What it points at, best first. */
  at: Array<string>
  /** Where on the target it goes when there is no room beside it. */
  inside?: Corner
}

export interface SectionTour {
  /** i18n key for the section's name, above the title */
  eyebrowKey: string
  icon: LucideIcon
  steps: Array<SectionTourStep>
}

const pane = (type: string) => `[data-pane-type="${type}"]:not([data-behind])`
const tip = (name: string) => `[data-tip="${name}"]`
/** The first card on a shelf of an empty builder page. */
const shelf = (index: number) => `${tip(`shelf-${index}`)} .starter-card`
const rail = (section: SectionTourId) =>
  `[data-rail-item][data-message-home="${section}"]`

export const SECTION_TOURS: Record<SectionTourId, SectionTour> = {
  pairs: {
    eyebrowKey: 'sectionTours.pairs.eyebrow',
    icon: House,
    steps: [
      {
        titleKey: 'sectionTours.pairs.intro.title',
        descriptionKey: 'sectionTours.pairs.intro.description',
        at: [pane('movers'), '[data-section-tab]', rail('pairs')],
      },
      {
        titleKey: 'sectionTours.pairs.watchlist.title',
        descriptionKey: 'sectionTours.pairs.watchlist.description',
        at: [pane('watchlist'), rail('pairs')],
      },
    ],
  },
  charts: {
    eyebrowKey: 'sectionTours.charts.eyebrow',
    icon: ChartCandlestick,
    steps: [
      {
        titleKey: 'sectionTours.charts.overview.title',
        descriptionKey: 'sectionTours.charts.overview.description',
        at: [pane('chart'), rail('charts')],
        inside: 'bl',
      },
      {
        titleKey: 'sectionTours.charts.signals.title',
        descriptionKey: 'sectionTours.charts.signals.description',
        at: [tip('signals'), pane('chart'), rail('charts')],
      },
    ],
  },
  notifications: {
    eyebrowKey: 'sectionTours.notifications.eyebrow',
    icon: Bell,
    steps: [
      {
        titleKey: 'sectionTours.notifications.intro.title',
        descriptionKey: 'sectionTours.notifications.intro.description',
        at: [shelf(0), rail('notifications')],
      },
      {
        titleKey: 'sectionTours.notifications.build.title',
        descriptionKey: 'sectionTours.notifications.build.description',
        at: [shelf(1), rail('notifications')],
      },
    ],
  },
  workflows: {
    eyebrowKey: 'sectionTours.workflows.eyebrow',
    icon: Workflow,
    steps: [
      {
        titleKey: 'sectionTours.workflows.intro.title',
        descriptionKey: 'sectionTours.workflows.intro.description',
        at: [shelf(0), rail('workflows')],
      },
      {
        titleKey: 'sectionTours.workflows.runs.title',
        descriptionKey: 'sectionTours.workflows.runs.description',
        at: [rail('workflows')],
      },
    ],
  },
  indicators: {
    eyebrowKey: 'sectionTours.indicators.eyebrow',
    icon: SquareFunction,
    steps: [
      {
        titleKey: 'sectionTours.indicators.code.title',
        descriptionKey: 'sectionTours.indicators.code.description',
        at: [shelf(0), rail('indicators')],
      },
      {
        titleKey: 'sectionTours.indicators.chart.title',
        descriptionKey: 'sectionTours.indicators.chart.description',
        at: [rail('charts')],
      },
    ],
  },
  accounts: {
    eyebrowKey: 'sectionTours.accounts.eyebrow',
    icon: Wallet,
    steps: [
      {
        titleKey: 'sectionTours.accounts.intro.title',
        descriptionKey: 'sectionTours.accounts.intro.description',
        at: [`${tip('account-kinds')} > :first-child`, rail('accounts')],
      },
      {
        titleKey: 'sectionTours.accounts.balances.title',
        descriptionKey: 'sectionTours.accounts.balances.description',
        at: [rail('accounts')],
      },
    ],
  },
  plugins: {
    eyebrowKey: 'sectionTours.plugins.eyebrow',
    icon: Plug,
    steps: [
      {
        titleKey: 'sectionTours.plugins.intro.title',
        descriptionKey: 'sectionTours.plugins.intro.description',
        at: [tip('plugin-hero'), rail('plugins')],
      },
      {
        titleKey: 'sectionTours.plugins.sandbox.title',
        descriptionKey: 'sectionTours.plugins.sandbox.description',
        at: ['[data-plugins-tab="installed"]', rail('plugins')],
      },
    ],
  },
  workspaces: {
    eyebrowKey: 'sectionTours.workspaces.eyebrow',
    icon: Layers,
    steps: [
      {
        titleKey: 'sectionTours.workspaces.intro.title',
        descriptionKey: 'sectionTours.workspaces.intro.description',
        at: [rail('workspaces')],
      },
    ],
  },
  'workspace-store': {
    eyebrowKey: 'sectionTours.workspaceStore.eyebrow',
    icon: Store,
    steps: [
      {
        titleKey: 'sectionTours.workspaceStore.intro.title',
        descriptionKey: 'sectionTours.workspaceStore.intro.description',
        at: ['[data-desk]', rail('workspace-store')],
      },
    ],
  },
  bots: {
    eyebrowKey: 'sectionTours.bots.eyebrow',
    icon: Bot,
    steps: [
      {
        titleKey: 'sectionTours.bots.strategy.title',
        descriptionKey: 'sectionTours.bots.strategy.description',
        at: [shelf(0), rail('bots')],
      },
      {
        titleKey: 'sectionTours.bots.running.title',
        descriptionKey: 'sectionTours.bots.running.description',
        at: [tip('starter-note'), rail('bots')],
      },
    ],
  },
}
