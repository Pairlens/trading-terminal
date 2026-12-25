// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where a new step hangs. Order Input places nothing, so an exit under it has
 * nothing to close: it belongs under the order that opens the trade.
 */
type Step = { id: string; type: string; data: Record<string, unknown> }

/** The first market order that opens. */
export const openingOrder = <T extends Step>(
  steps: ReadonlyArray<T>,
): T | undefined =>
  steps.find(
    (step) => step.type === 'market-order' && step.data.side !== 'opposite',
  )

/**
 * @param from the selected step, when there is one
 * @returns the step to put it under, or nothing for the start of the plan
 */
export function stepHome(
  { type, category }: { type: string; category: string },
  steps: ReadonlyArray<Step>,
  from: string | null,
): string | null {
  const opening = openingOrder(steps)
  if (!opening) return from
  // A limit order opens a trade of its own, so it stands beside the first one.
  if (from === null) return type === 'limit-order' ? null : opening.id
  // With an opening order there already, a second market order closes.
  const closes = category === 'exit' || type === 'market-order'
  const start = steps.find((step) => step.id === from)?.type === 'trigger'
  return start && closes ? opening.id : from
}
