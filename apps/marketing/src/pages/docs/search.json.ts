// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The list the docs search reads, fetched the first time somebody uses it.
import { getCollection } from 'astro:content'
import type { APIRoute } from 'astro'
import type { SearchPage } from '@/components/docs/search'
import { flattenDocs } from '@/lib/docs'

export const GET: APIRoute = async () => {
  const pages: Array<SearchPage> = flattenDocs(await getCollection('docs')).map(
    ({ id, data: { title, description } }) => ({ id, title, description }),
  )
  return new Response(JSON.stringify(pages), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}
