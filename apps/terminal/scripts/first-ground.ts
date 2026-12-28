// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// What a browser paints before it has a stylesheet.
//
// Left to itself it is white, and on an iPhone's Home Screen that was a white
// flash between the black start and the dark terminal. One word at the top of
// the page makes it dark, and a line behind it makes it light again for who has
// chosen the light look.

/** Runs as text, before anything is loaded: it may use nothing from outside. */
function matchLook(meta: string): void {
  try {
    // Out of the page again: React expects the head as it wrote it.
    const own = document.currentScript
    if (own) own.remove()
    // Where `next-themes` keeps the choice.
    const look = localStorage.getItem('theme')
    const light =
      look === 'light' ||
      (look === 'system' && !matchMedia('(prefers-color-scheme: dark)').matches)
    const place = light ? document.querySelector(meta) : null
    if (place) place.setAttribute('content', 'light')
  } catch {
    // Dark, like the terminal of somebody who has chosen nothing.
  }
}

export const firstGround = (): string =>
  `<meta name="color-scheme" content="dark"/><script>(${matchLook.toString()})('meta[name="color-scheme"]')</script>`
