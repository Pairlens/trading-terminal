// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { SITE } from './site'

/** How much of a description a page of results shows. */
const SHOWN = 160

/** Fewer letters than this say too little about a page. */
const ENOUGH = 70

/** The sentences of a description that a page of results has room for, or the
 * whole text when those say too little: the search engine cuts it by itself, and
 * "For teams evaluating Pairlens." alone is worse than a sentence that stops
 * halfway. */
export function shortDescription(text: string): string {
  let short = ''
  for (const sentence of text.split(/(?<=[.?!])\s+(?=[A-Z])/)) {
    const longer = short ? `${short} ${sentence}` : sentence
    if (longer.length > SHOWN) break
    short = longer
  }
  return short.length < ENOUGH ? text : short
}

/** The organization's name for machines, for a page that only points at it. */
export const ORGANIZATION = `${SITE.url}/#organization`

/** Who makes Pairlens, and where else to find us. The name is young and there are
 * copies of the code around, so this says which accounts are ours. */
export function organizationJsonLd(logo: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': ORGANIZATION,
    name: SITE.name,
    url: SITE.url,
    logo,
    email: SITE.contactEmail,
    sameAs: [SITE.github, SITE.x],
  }
}

/** The way from the top of a part of the site down to a page of it. */
export function breadcrumbJsonLd(
  steps: ReadonlyArray<{ name: string; path: string }>,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: steps.map(({ name, path }, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name,
      item: `${SITE.url}${path}`,
    })),
  }
}

/** Structured data for the questions a page answers. */
export function faqJsonLd(
  items: ReadonlyArray<{ question: string; answer: string }>,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(({ question, answer }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  }
}
