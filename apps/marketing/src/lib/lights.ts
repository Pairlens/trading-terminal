// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/** The pages for reading start on paper. A reader who turned the lights off
 * finds them off on the next one. */
export const LIGHTS_KEY = 'pairlens:docs-lights'

/** Runs in the head of every page, before anything is painted, and again on the
 * incoming page of a client-side navigation. */
export const LIGHTS_SCRIPT = `(() => {
  const dim = ({ classList }) => {
    if (!classList.contains('light')) return
    try {
      if (localStorage.getItem('${LIGHTS_KEY}') !== 'off') return
    } catch {
      return
    }
    classList.replace('light', 'dark')
  }
  dim(document.documentElement)
  document.addEventListener('astro:before-swap', ({ newDocument }) =>
    dim(newDocument.documentElement),
  )
})()`
