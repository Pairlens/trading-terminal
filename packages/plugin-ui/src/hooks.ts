// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Hooks a panel uses to read where it is drawn and to ask the terminal for
 * something. Everything here reads from what the host sent at mount time; a
 * panel has no other view of the terminal.
 */
import { createContext } from 'preact'
import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'preact/hooks'

import type {
  RemoteIntent,
  RemotePanelContext,
  RemotePanelPair,
} from './schema'

export type PanelActions = {
  /** Open a pair in the terminal. Needs a user action, such as a press. */
  openPair: (pair: string) => void
  /**
   * Open an https link. The terminal asks the user first and shows the
   * domain. Needs a user action.
   */
  openUrl: (url: string) => void
  /** Show a short toast. Rate-limited. */
  notify: (message: string, tone?: 'default' | 'positive' | 'negative') => void
}

type PanelRuntimeValue = {
  context: RemotePanelContext
  actions: PanelActions
}

export const PanelRuntimeContext = createContext<PanelRuntimeValue | null>(null)

function usePanelRuntime(): PanelRuntimeValue {
  const value = useContext(PanelRuntimeContext)
  if (!value) {
    throw new Error(
      'Pairlens panel hooks only work inside a panel registered with definePanels()',
    )
  }
  return value
}

export function createActions(
  send: (intent: RemoteIntent) => void,
): PanelActions {
  return {
    openPair: (pair) => send({ type: 'open-pair', pair }),
    openUrl: (url) => send({ type: 'open-url', url }),
    notify: (message, tone) => send({ type: 'notify', message, tone }),
  }
}

/**
 * The pair this pane follows, or null. Only panels that declare
 * `requires: ["workspace:active-pair"]` in the manifest receive it.
 */
export function usePanePair(): RemotePanelPair | null {
  return usePanelRuntime().context.pair
}

/** Light or dark. The colours themselves always come from the terminal. */
export function useThemeMode(): 'light' | 'dark' {
  return usePanelRuntime().context.theme
}

/** The terminal's language, e.g. `en` or `es`. */
export function useLocale(): string {
  return usePanelRuntime().context.locale
}

/** The plugin's own config values, as the user saved them. */
export function usePluginConfig<
  T extends Record<string, unknown> = Record<string, unknown>,
>(): T {
  return usePanelRuntime().context.config as T
}

/** Ask the terminal to open a pair, open a link or show a toast. */
export function useActions(): PanelActions {
  return usePanelRuntime().actions
}

export type AsyncState<T> = {
  value: T | undefined
  error: Error | undefined
  loading: boolean
  reload: () => void
}

/**
 * Run an async function and track its result. Re-runs when `deps` change;
 * a result that arrives after a newer run started is dropped.
 */
export function useAsync<T>(
  run: () => Promise<T>,
  deps: ReadonlyArray<unknown>,
): AsyncState<T> {
  const [state, setState] = useState<{
    value: T | undefined
    error: Error | undefined
    loading: boolean
  }>({ value: undefined, error: undefined, loading: true })
  const [nonce, setNonce] = useState(0)
  const runRef = useRef(run)
  runRef.current = run

  useEffect(() => {
    let live = true
    setState((prev) => ({ ...prev, loading: true }))
    runRef
      .current()
      .then((value) => {
        if (live) setState({ value, error: undefined, loading: false })
      })
      .catch((err: unknown) => {
        if (!live) return
        setState((prev) => ({
          value: prev.value,
          error: err instanceof Error ? err : new Error(String(err)),
          loading: false,
        }))
      })
    return () => {
      live = false
    }
  }, [...deps, nonce])

  const reload = useCallback(() => setNonce((n) => n + 1), [])
  return { ...state, reload }
}
