// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * JSX for plugin panels. Point a plugin's tsconfig at it with
 * `"jsxImportSource": "@pairlens/plugin-ui"`; the community build passes the
 * same flag, so a panel never pulls in React.
 */
export { Fragment, jsx, jsxs, jsxDEV } from 'preact/jsx-runtime'
export type { JSX } from 'preact/jsx-runtime'
