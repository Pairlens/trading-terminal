// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the list of models shows, row by row.
 *
 * A vendor's own list is short: the current models, and a row that brings the
 * older ones. A marketplace has hundreds, so there it is what you used lately,
 * then what is new, and a search over everything.
 *
 * Whatever the list does, the model in use is in it. A provider that does not
 * answer, a search that finds something else and a model that is no longer
 * listed all leave it where it was, because it is still the one answering.
 */
import type { AiModel } from '@pairlens/shared/ai-models'

export type ModelRow =
  | { kind: 'model'; key: string; model: AiModel }
  | {
      kind: 'heading'
      key: string
      heading: 'lately' | 'newest' | 'current' | 'none'
    }
  | { kind: 'older'; key: 'older'; count: number }
  | { kind: 'loading'; key: string }
  | { kind: 'failed'; key: 'failed' }

/** More than this and it is a marketplace. */
const MARKET_SIZE = 30
/** Rows of "Newest" before the search is the better way. */
const NEWEST_SHOWN = 40
/** Rows a search shows. Further down the words are not specific enough. */
const FOUND_SHOWN = 60

export function isMarketplace(models: Array<AiModel>): boolean {
  return models.length > MARKET_SIZE
}

export type ModelRowsInput = {
  /** The model in use. Its id is '' when the provider has not said. */
  current: AiModel
  models: Array<AiModel>
  state: 'loading' | 'failed' | 'ready'
  /** Ids used on this device, newest first. */
  lately: Array<string>
  query: string
  showOlder: boolean
}

const row = (model: AiModel): ModelRow => ({
  kind: 'model',
  key: `model:${model.id}`,
  model,
})

const heading = (
  name: Extract<ModelRow, { kind: 'heading' }>['heading'],
): ModelRow => ({ kind: 'heading', key: `heading:${name}`, heading: name })

export function modelRows({
  current,
  models,
  state,
  lately,
  query,
  showOlder,
}: ModelRowsInput): Array<ModelRow> {
  const inUse = current.id ? [row(current)] : []
  if (state === 'loading')
    return [
      ...inUse,
      ...[1, 2, 3].map((n) => ({
        kind: 'loading' as const,
        key: `loading:${n}`,
      })),
    ]
  if (state === 'failed') return [...inUse, { kind: 'failed', key: 'failed' }]

  const listed = models.some((model) => model.id === current.id)
  if (isMarketplace(models)) {
    return marketRows({ current, models, lately, query, listed })
  }

  const older = models.filter((model) => model.older)
  const newer = models.filter((model) => !model.older)
  const rows = [...(listed ? [] : inUse), ...newer.map(row)]
  if (older.length === 0) return rows
  if (
    showOlder ||
    newer.length === 0 ||
    older.some((model) => model.id === current.id)
  )
    return [...rows, ...older.map(row)]
  return [...rows, { kind: 'older', key: 'older', count: older.length }]
}

function marketRows({
  current,
  models,
  lately,
  query,
  listed,
}: Pick<ModelRowsInput, 'current' | 'models' | 'lately' | 'query'> & {
  listed: boolean
}): Array<ModelRow> {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length > 0) {
    const found = models
      .filter((model) => {
        const text = `${model.name} ${model.id}`.toLowerCase()
        return words.every((word) => text.includes(word))
      })
      .slice(0, FOUND_SHOWN)
    if (found.length === 0) return [heading('none')]
    if (!current.id || found.some((model) => model.id === current.id))
      return found.map(row)
    return [...found.map(row), heading('current'), row(current)]
  }

  const byId = new Map(models.map((model) => [model.id, model]))
  const used = lately
    .filter((id) => id !== current.id)
    .flatMap((id) => byId.get(id) ?? [])
  // Rows do not change places while somebody is choosing among them: the one
  // in use stays where it is in either list, and only leads when it is in none.
  const ids = new Set(lately)
  const top =
    listed && ids.has(current.id)
      ? lately.flatMap((id) => byId.get(id) ?? [])
      : used
  const newest = models
    .filter((model) => !ids.has(model.id))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
  const shown = newest.slice(0, NEWEST_SHOWN)
  const missing =
    current.id !== '' &&
    ![...top, ...shown].some((model) => model.id === current.id)
  const first = missing ? [current, ...top] : top
  return [
    ...(first.length > 0 ? [heading('lately'), ...first.map(row)] : []),
    heading('newest'),
    ...shown.map(row),
  ]
}

/** "$2 / $10" per million tokens, or null when there is no price to show. */
export function priceOf(model: AiModel): string | null {
  if (!model.price) return null
  return `${dollars(model.price.input)} / ${dollars(model.price.output)}`
}

export function isFree(model: AiModel): boolean {
  return model.price?.input === 0 && model.price.output === 0
}

function dollars(value: number): string {
  if (value === 0) return '$0'
  if (value < 0.01) return `$${Number(value.toPrecision(2))}`
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`
}
