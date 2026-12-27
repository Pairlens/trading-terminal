// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What is open in the shell itself: the workspace tree and the feedback form.
 *
 * Both are opened in one corner of the frame and drawn in another. Holding
 * that in the terminal layout meant every press rendered the whole terminal
 * again, so each end reads it here.
 */
import { create } from 'zustand'

type ShellStore = {
  workspaceTreeOpen: boolean
  feedbackOpen: boolean
  openWorkspaceTree: () => void
  toggleWorkspaceTree: () => void
  setFeedbackOpen: (open: boolean) => void
}

export const useShellStore = create<ShellStore>((set) => ({
  workspaceTreeOpen: false,
  feedbackOpen: false,
  openWorkspaceTree: () => set({ workspaceTreeOpen: true }),
  toggleWorkspaceTree: () =>
    set((state) => ({ workspaceTreeOpen: !state.workspaceTreeOpen })),
  setFeedbackOpen: (feedbackOpen) => set({ feedbackOpen }),
}))
