// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// /llms-full.txt — the entire docs corpus inlined as one markdown document,
// for AI agents that want the full context in a single fetch (companion to
// /llms.txt, which is the short map). Ordered to match the sidebar nav.
import { getCollection } from 'astro:content'
import type { APIRoute } from 'astro'
import { docMarkdown, flattenDocs } from '@/lib/docs'
import { SITE } from '@/lib/site'

export const GET: APIRoute = async () => {
  const docs = await getCollection('docs')
  const sections = flattenDocs(docs).map(docMarkdown)

  const body = [
    `# ${SITE.name}: full documentation`,
    '',
    `> ${SITE.description}`,
    '',
    `Site: ${SITE.url} · Source: ${SITE.repo} · Short map: ${SITE.url}/llms.txt`,
    '',
    '---',
    '',
    sections.join('\n---\n\n'),
  ].join('\n')

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
