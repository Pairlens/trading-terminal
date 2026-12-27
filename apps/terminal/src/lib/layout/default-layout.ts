// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which board a workspace opens on, and what the Default button goes back to.
 *
 * An ultrawide window gets a board of its own where there is one: more panels
 * beside each other, instead of the same three columns stretched. Read when a
 * board loads or is reset, never while it is on screen, so dragging a window
 * wider does not take somebody's board away.
 */
import type { TerminalLayout, WorkspaceConfig } from './types'

/** 3440px monitors and up, and a 4K one at 125%. A 1440p screen reads the
 *  ordinary board better: a fifth of it is too narrow for a ticket. */
const ULTRAWIDE = 3000

export function isUltrawide(): boolean {
  return typeof window !== 'undefined' && window.innerWidth >= ULTRAWIDE
}

/** Of a board and its ultrawide arrangement, the one for this window. */
export function boardFor(board: {
  layout: TerminalLayout
  wide?: TerminalLayout
}): TerminalLayout {
  return (isUltrawide() && board.wide) || board.layout
}

type Defaults = Pick<WorkspaceConfig, 'defaultPreset' | 'widePreset'>

export function defaultLayoutOf(workspace: Defaults): TerminalLayout {
  return boardFor({
    layout: workspace.defaultPreset,
    wide: workspace.widePreset,
  })
}

/** The default of the other kind of window, if this workspace has two. */
export function otherDefaultOf(workspace: Defaults): TerminalLayout | null {
  if (!workspace.widePreset) return null
  return defaultLayoutOf(workspace) === workspace.widePreset
    ? workspace.defaultPreset
    : workspace.widePreset
}
