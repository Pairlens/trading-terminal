// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { AnyRouter } from '@tanstack/react-router'

/** The layout route this shell renders in place of: `routes/_terminal.tsx`. */
export const SHELL_LAYOUT_ROUTE_ID = '/_terminal'

/**
 * Whether a path renders inside the terminal layout, and so inside this shell.
 *
 * `/onboarding`, `/sign-in` and `/checkout/success` are siblings of that
 * layout, not children: going to one unmounts the shell. The router publishes
 * the new address before the new page replaces the shell, though, so
 * `useMobileRouteSync` used to see `/onboarding`, take it for a stray terminal
 * path and re-assert the chart, which cancelled the navigation before anything
 * drew.
 * On a phone every in-app link to those pages did nothing, the Welcome tour
 * and Sign in rows of the Get started card among them.
 *
 * Asked of the router rather than kept as a list, so a page added next to the
 * layout later is left alone without anyone remembering this file.
 */
export function isShellPath(
  router: Pick<AnyRouter, 'getMatchedRoutes'>,
  pathname: string,
): boolean {
  const [matched] = router.getMatchedRoutes(pathname)
  return matched.some((route) => route.id === SHELL_LAYOUT_ROUTE_ID)
}
