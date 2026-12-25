// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { create } from 'zustand'

import type { AiConnectSurface } from '@/lib/analytics-events'

/**
 * Open state for the "connect your AI" dialog.
 *
 * It lives in a store rather than inside the button that opens it because the
 * dialog outlives its own trigger: connecting a model provider grants
 * `ai:inference`, the connect card in the assistant goes away, and a locally
 * held dialog would go with it before the optional web-search step was ever
 * seen. Mounted once in `_terminal.tsx` above the shell branch, it survives.
 *
 * `target` is where the dialog opens. The connect card's buttons each land one
 * step in (the ChatGPT or OpenRouter sign-in, the key list, the local server
 * form), so the tap that says "I have an API key" is not followed by a screen
 * asking the same question again.
 */
export type AiSetupTarget =
  | 'home'
  | 'chatgpt'
  | 'openrouter'
  | 'keys'
  | 'local'
  | 'search'
  /** The settings of one model provider, by plugin id. */
  | `provider:${string}`
  /** The end: this one was just connected, by plugin id. */
  | `connected:${string}`

type AiSetupOpenOptions = {
  target?: AiSetupTarget
  /** Where the request came from. Analytics only. */
  surface?: AiConnectSurface
  /** A question is waiting for this, so the window gets out of its way. */
  forQuestion?: boolean
}

type AiSetupStore = {
  isOpen: boolean
  target: AiSetupTarget
  surface: AiConnectSurface
  forQuestion: boolean
  /** Bumped on every open, so re-opening on the same target still resets. */
  openCount: number
  open: (options?: AiSetupOpenOptions) => void
  setOpen: (isOpen: boolean) => void
}

export const useAiSetupStore = create<AiSetupStore>((set) => ({
  isOpen: false,
  target: 'home',
  surface: 'settings',
  forQuestion: false,
  openCount: 0,
  open: (options) =>
    set((state) => ({
      isOpen: true,
      target: options?.target ?? 'home',
      surface: options?.surface ?? 'settings',
      forQuestion: options?.forQuestion ?? false,
      openCount: state.openCount + 1,
    })),
  setOpen: (isOpen) => set({ isOpen }),
}))
