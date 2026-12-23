// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the docs layout does without React: the list of pages on a phone, the
// lights, a link to every heading, and which section is being read.
import { LIGHTS_KEY } from '@/lib/lights'

document.addEventListener('click', ({ target }) => {
  if (!(target instanceof Element)) return

  const list = target.closest('[data-docs-nav-toggle]')
  if (list) {
    const open = list.getAttribute('aria-expanded') === 'true'
    list.setAttribute('aria-expanded', String(!open))
    return
  }

  if (target.closest('[data-docs-lights]')) {
    const { classList } = document.documentElement
    const dark = classList.toggle('dark')
    classList.toggle('light', !dark)
    try {
      localStorage.setItem(LIGHTS_KEY, dark ? 'off' : 'on')
    } catch {
      // A browser that keeps nothing still gets the switch for this page.
    }
  }
})

/** Hangs a "#" on every heading, so a section can be linked. */
function linkHeadings(article: HTMLElement) {
  for (const heading of article.querySelectorAll('h2[id], h3[id]')) {
    if (heading.querySelector('.docs-anchor')) continue
    const link = document.createElement('a')
    link.className = 'docs-anchor'
    link.href = `#${heading.id}`
    link.textContent = '#'
    link.setAttribute('aria-label', `Link to "${heading.textContent}"`)
    // A numbered heading is laid out in columns; the words are the last one.
    const words = heading.classList.contains('pds-step')
      ? heading.lastElementChild
      : heading
    words?.append(link)
  }
}

/** Marks the section that is being read. It only ever moves on: with no heading
 * near the top the last one still holds. */
function followSections(article: HTMLElement): IntersectionObserver {
  const links = new Map(
    [...document.querySelectorAll<HTMLAnchorElement>('.docs-toc a')].map(
      (link) => [decodeURIComponent(link.hash.slice(1)), link],
    ),
  )
  const watcher = new IntersectionObserver(
    (entries) => {
      const reached = entries.find(({ isIntersecting }) => isIntersecting)
      const link = reached && links.get(reached.target.id)
      if (!link) return
      for (const other of links.values()) other.removeAttribute('aria-current')
      link.setAttribute('aria-current', 'true')
    },
    { rootMargin: '-80px 0px -68% 0px' },
  )
  for (const heading of article.querySelectorAll('h2[id]'))
    watcher.observe(heading)
  return watcher
}

/** Brings the current page into view in the sidebar, without moving the page. */
function showCurrentPage() {
  const pages = document.getElementById('docs-pages')
  const current = pages?.querySelector<HTMLElement>('[aria-current="page"]')
  if (!pages || !current) return
  pages.scrollTop = current.offsetTop - pages.clientHeight / 3
}

let watcher: IntersectionObserver | undefined
document.addEventListener('astro:page-load', () => {
  watcher?.disconnect()
  const article = document.getElementById('docs-article')
  if (!article) return
  linkHeadings(article)
  watcher = followSections(article)
  showCurrentPage()
})
