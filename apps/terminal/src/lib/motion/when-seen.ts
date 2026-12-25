// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Resolves once somebody is looking at this window.
 *
 * A sign-in ends in the browser, so its answer can arrive while the terminal
 * is behind it. What there is to see waits until they are back; the work does
 * not.
 */
export function whenSeen(): Promise<void> {
  const seen = () => !document.hidden && document.hasFocus()
  if (seen()) return Promise.resolve()
  return new Promise((resolve) => {
    const stop = new AbortController()
    const done = () => {
      stop.abort()
      resolve()
    }
    const check = () => {
      if (seen()) done()
    }
    const { signal } = stop
    window.addEventListener('focus', check, { signal })
    document.addEventListener('visibilitychange', check, { signal })
    // A window that is not in front can still be the one being pointed at.
    window.addEventListener('pointermove', done, { signal })
  })
}
