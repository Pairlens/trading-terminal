// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * `@pairlens/plugin-ui`: build a Pairlens pane from a sandboxed plugin.
 *
 * The panel is written with Preact and these components, runs inside the
 * plugin's sandbox worker, and is drawn by the terminal with its own design
 * system. The plugin never touches the page: no DOM, no CSS, no React tree.
 *
 * ```tsx
 * import { definePanels, Stack, Text, usePanePair } from '@pairlens/plugin-ui'
 *
 * function Hello() {
 *   const pair = usePanePair()
 *   return <Stack><Text>{pair ? pair.key : 'No pair'}</Text></Stack>
 * }
 *
 * export function createPlugin() {
 *   return { execute: async () => null, ui: definePanels({ hello: Hello }) }
 * }
 * ```
 */
export { definePanels } from './runtime'
export * from './components'
export {
  useActions,
  useAsync,
  useLocale,
  usePanePair,
  usePluginConfig,
  useThemeMode,
} from './hooks'
export type { AsyncState, PanelActions } from './hooks'
export { REMOTE_UI_LIMITS, REMOTE_UI_PROTOCOL_VERSION } from './schema'
export type {
  RemotePanelContext,
  RemotePanelPair,
  RemotePanelsRuntime,
} from './schema'

// Preact's hooks, so a panel needs one import line. The plugin bundles its
// own copy of Preact; the terminal never loads it.
export {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'preact/hooks'
export { Fragment, h } from 'preact'
export type { ComponentChildren, FunctionComponent } from 'preact'
