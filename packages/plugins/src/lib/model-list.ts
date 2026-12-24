// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { ModelRow } from './ai-models'

/**
 * A provider that did not answer with its models. `status` is what lets the
 * terminal tell a refused key (which only the user can fix) from a bad moment.
 */
export class ModelListError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ModelListError'
  }
}

const TIMEOUT_MS = 12_000

/** GET a `/models` endpoint and hand back its rows, unread. */
export async function fetchModelRows(
  url: string,
  headers: Record<string, string>,
): Promise<Array<ModelRow>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(url, { headers, signal: controller.signal })
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new ModelListError(
        response.status,
        `API error ${response.status}: ${text.slice(0, 300)}`,
      )
    }
    const body = (await response.json()) as { data?: unknown } | null
    const rows = Array.isArray(body) ? body : body?.data
    if (!Array.isArray(rows)) return []
    return rows.filter(
      (row): row is ModelRow => typeof row === 'object' && row !== null,
    )
  } finally {
    clearTimeout(timer)
  }
}
