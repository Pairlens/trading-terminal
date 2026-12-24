// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What is different between the saved graph and the one on the canvas.
 *
 * Worked out from the two graphs, never from a log of what was pressed: a
 * change that was undone is not a change, and a number dragged through forty
 * values is one.
 */
type Step = {
  id: string
  type: string
  position: { x: number; y: number }
  data: Record<string, unknown>
}

type Edge = {
  id: string
  source: string
  sourceHandle?: string
  target: string
}

export type Graph<TStep extends Step, TEdge extends Edge> = {
  steps: Array<TStep>
  edges: Array<TEdge>
}

export type GraphDiff<TStep extends Step, TEdge extends Edge> = {
  addedSteps: Array<TStep>
  removedSteps: Array<TStep>
  modifiedSteps: Array<{ before: TStep; after: TStep }>
  /** Same step, same settings, another place on the canvas. */
  movedSteps: Array<TStep>
  addedEdges: Array<TEdge>
  removedEdges: Array<TEdge>
}

/** A connection is where it goes, whatever id it was given. */
const edgeKey = (edge: Edge) =>
  `${edge.source}|${edge.sourceHandle ?? ''}|${edge.target}`

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function diffGraph<TStep extends Step, TEdge extends Edge>(
  before: Graph<TStep, TEdge>,
  after: Graph<TStep, TEdge>,
): GraphDiff<TStep, TEdge> {
  const was = new Map(before.steps.map((step) => [step.id, step]))
  const is = new Set(after.steps.map((step) => step.id))
  const wasEdge = new Set(before.edges.map(edgeKey))
  const isEdge = new Set(after.edges.map(edgeKey))
  const diff: GraphDiff<TStep, TEdge> = {
    addedSteps: [],
    removedSteps: before.steps.filter((step) => !is.has(step.id)),
    modifiedSteps: [],
    movedSteps: [],
    addedEdges: after.edges.filter((edge) => !wasEdge.has(edgeKey(edge))),
    removedEdges: before.edges.filter((edge) => !isEdge.has(edgeKey(edge))),
  }
  for (const step of after.steps) {
    const old = was.get(step.id)
    if (!old) diff.addedSteps.push(step)
    else if (!same(old.data, step.data))
      diff.modifiedSteps.push({ before: old, after: step })
    else if (
      old.position.x !== step.position.x ||
      old.position.y !== step.position.y
    )
      diff.movedSteps.push(step)
  }
  return diff
}

export function countDiff(diff: GraphDiff<Step, Edge>): number {
  return Object.values(diff).reduce((sum, part) => sum + part.length, 0)
}
