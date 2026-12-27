// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The words of a page, for when the user asks the assistant about it. Runs
// once per question, answers with one string and leaves nothing in the page,
// like `read.js`. Only what is drawn: text a page hides is not part of what
// the user is looking at, and is where instructions for a model would sit.
;(() => {
  try {
    const MOST = 24000
    const wordsOf = (el) =>
      (el?.innerText || '')
        .replace(/[^\S\n]+/g, ' ')
        .replace(/ ?\n ?/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()

    const all = wordsOf(document.body)
    let text = ''
    for (const el of document.querySelectorAll('main,[role="main"],article')) {
      const words = wordsOf(el)
      if (words.length > text.length) text = words
    }
    // A site may put its menus outside of the main part, or its words.
    if (text.length < 600 && text.length < all.length / 2) text = all

    return JSON.stringify({
      href: location.href,
      title: document.title.slice(0, 300),
      text: text.slice(0, MOST),
      cut: text.length > MOST,
    })
  } catch {
    return JSON.stringify({ href: location.href })
  }
})()
