// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Every docs page again as plain Markdown, at its own address with .md behind
// it, for an agent that wants one page: /llms-full.txt has all of them and is
// too long for most. vercel.json keeps these out of search results.
import { getCollection } from 'astro:content'
import type { APIRoute, GetStaticPaths, InferGetStaticPropsType } from 'astro'
import { docMarkdown } from '@/lib/docs'

export const getStaticPaths = (async () =>
  (await getCollection('docs')).map((doc) => ({
    params: { slug: doc.id },
    props: { doc },
  }))) satisfies GetStaticPaths

type Props = InferGetStaticPropsType<typeof getStaticPaths>

export const GET: APIRoute<Props> = ({ props }) =>
  new Response(docMarkdown(props.doc), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
