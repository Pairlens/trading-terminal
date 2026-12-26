// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

export type TourStepId =
  | 'language'
  | 'welcome'
  | 'oneTerminal'
  | 'routing'
  | 'currency'
  | 'copilot'
  | 'themeStep'
  | 'workspaces'
  | 'privacy'
  | 'account'
  | 'summary'

/** The one colour of a page. `theme` wears whatever theme is picked on it. */
export type TourGround =
  | 'cream'
  | 'gold'
  | 'night'
  | 'cyan'
  | 'green'
  | 'iris'
  | 'theme'
  | 'magenta'
  | 'orange'

/** The room a title has, in the pixels of the drawing (1440 x 900, 402 wide). */
export type TitleRoom = { size: number; width: number; height: number }

export type TourStep = {
  /** i18n base: `onboarding.<id>`, and what the metrics call it. */
  id: TourStepId
  ground: TourGround
  title: TitleRoom
  phoneTitle: TitleRoom
}

/**
 * The optional Welcome tour. It used to be mandatory and also asked the
 * country, the acknowledgments and analytics consent; those moved to where
 * they matter (the "Before you trade" gate at the first account, and the
 * first-run consent card), so the tour asks nothing that gates anything.
 *
 * Language leads, so the rest of the tour, and the terminal itself, speak the
 * reader's language from the start. Privacy comes right before the account:
 * what never leaves the device is said before the one thing that can.
 */
export const STEPS: ReadonlyArray<TourStep> = [
  {
    id: 'language',
    ground: 'cream',
    title: { size: 92, width: 560, height: 210 },
    phoneTitle: { size: 58, width: 366, height: 112 },
  },
  {
    id: 'welcome',
    ground: 'gold',
    title: { size: 232, width: 700, height: 410 },
    phoneTitle: { size: 88, width: 366, height: 164 },
  },
  {
    id: 'oneTerminal',
    ground: 'night',
    title: { size: 114, width: 510, height: 460 },
    phoneTitle: { size: 48, width: 366, height: 118 },
  },
  {
    id: 'routing',
    ground: 'cyan',
    title: { size: 108, width: 500, height: 460 },
    phoneTitle: { size: 52, width: 366, height: 112 },
  },
  {
    id: 'currency',
    ground: 'green',
    title: { size: 112, width: 480, height: 460 },
    phoneTitle: { size: 54, width: 366, height: 112 },
  },
  {
    id: 'copilot',
    ground: 'iris',
    title: { size: 98, width: 590, height: 400 },
    phoneTitle: { size: 48, width: 366, height: 132 },
  },
  {
    id: 'themeStep',
    ground: 'theme',
    title: { size: 118, width: 560, height: 300 },
    phoneTitle: { size: 52, width: 366, height: 96 },
  },
  {
    id: 'workspaces',
    ground: 'magenta',
    title: { size: 106, width: 470, height: 420 },
    phoneTitle: { size: 52, width: 366, height: 142 },
  },
  {
    id: 'privacy',
    ground: 'night',
    title: { size: 112, width: 540, height: 430 },
    phoneTitle: { size: 48, width: 366, height: 128 },
  },
  {
    id: 'account',
    ground: 'orange',
    title: { size: 118, width: 520, height: 430 },
    phoneTitle: { size: 50, width: 366, height: 98 },
  },
  {
    id: 'summary',
    ground: 'gold',
    title: { size: 100, width: 390, height: 420 },
    phoneTitle: { size: 56, width: 366, height: 112 },
  },
]
