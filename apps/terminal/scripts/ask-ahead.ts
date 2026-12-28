// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// The page asks for the code of its first screen before any of it runs.
//
// A file names the ones it needs, so a browser finds them one round after the
// other: five rounds to a phone's first screen, and on a phone each is a tenth
// of a second or more. What everybody needs is a plain link in the page. What
// depends on who is asking, which is the phone's own shell and the language, is
// asked for by a few lines that run before the stylesheets are here.
//
// All of it at a low priority. The outline of a phone's first screen needs the
// stylesheet and nothing else, and it comes half a second later when a megabyte
// of code shares the line with it.
import type { StartFiles } from './client-chunks'

/**
 * Runs as text, before anything is loaded: it may use nothing from outside
 * itself. It takes itself out of the page, because React expects to find the
 * head as it wrote it.
 */
function askAhead(
  phone: Array<string>,
  languages: Record<string, string>,
): void {
  try {
    const own = document.currentScript
    if (own) own.remove()
    const ask = (href: string) => {
      const link = document.createElement('link')
      link.rel = 'modulepreload'
      link.href = href
      link.fetchPriority = 'low'
      document.head.appendChild(link)
    }

    // The same answer `lib/i18n.ts` comes to. Nothing is asked for when it is
    // not obvious, which costs a round and never a wrong download.
    let language = navigator.language
    try {
      const stored = localStorage.getItem('pairlens:language')
      if (stored) language = JSON.parse(stored)
    } catch {
      // No storage: the browser's own language it is.
    }
    const words = languages[language] || languages[language.split('-')[0]]
    if (words && !/^zh-/.test(language)) ask(words)

    // The two addresses the phone's terminal opens on: Discover and a market.
    // The tour and the sign-in page are not built from it.
    const isTerminal = /^\/([a-z]+\/[^/]+\/[^/]+\/?)?$/.test(location.pathname)
    if (isTerminal && matchMedia('(max-width: 767px)').matches) {
      for (const file of phone) ask(file)
    }
  } catch {
    // Every one of them is asked for again by whoever needs it.
  }
}

/** What goes into the head, as early as the import map allows. */
export function startLinks(files: StartFiles): string {
  const at = (file: string) => `/${file}`
  const languages = Object.fromEntries(
    Object.entries(files.languages).map(([name, file]) => [name, at(file)]),
  )
  const links = files.everyone
    .map(
      (file) =>
        `<link rel="modulepreload" href="${at(file)}" fetchpriority="low"/>`,
    )
    .join('')
  const script = `(${askAhead.toString()})(${JSON.stringify(files.phone.map(at))},${JSON.stringify(languages)})`
  return `${links}<script>${script}</script>`
}
