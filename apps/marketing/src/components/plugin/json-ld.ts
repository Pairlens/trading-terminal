// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What a search engine reads about the page of a plugin.
import type { PluginPage } from './page'
import { faqJsonLd } from '@/lib/seo'
import { SITE } from '@/lib/site'

export function jsonLdOf(
  page: PluginPage,
  site: URL | undefined,
  /** The picture of a shared link. */
  image: string,
): Array<Record<string, unknown>> {
  const at = (path: string) => new URL(path, site).href
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: `${page.name} for Pairlens`,
      alternateName: page.fullName,
      description: page.description,
      url: at(`${page.address}/`),
      image: at(image),
      applicationCategory: 'FinanceApplication',
      operatingSystem: page.desktopOnly
        ? 'macOS, Windows, Linux'
        : 'Web, macOS, Windows, Linux',
      softwareVersion: page.version,
      softwareRequirements: 'Pairlens',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      author: page.author
        ? {
            '@type': 'Person',
            name: page.author,
            url: `https://github.com/${page.author}`,
          }
        : { '@type': 'Organization', name: SITE.name, url: at('/') },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { name: 'Plugins', path: '/plugins/' },
        { name: page.name, path: `${page.address}/` },
      ].map(({ name: label, path }, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: label,
        item: at(path),
      })),
    },
    faqJsonLd(page.faq),
  ]
}
