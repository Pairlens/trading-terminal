// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Shows only the page's video, for the small window in the corner, or puts the
// page back as it was. `__ON__` is replaced with true or false. The styles go in
// as an adopted sheet, which a page's own content policy has no say in.
;(() => {
  const on = __ON__
  const root = document.documentElement
  const marked = document.querySelector('video[data-pl-corner]')
  if (!on) {
    delete root.dataset.plCorner
    if (marked) delete marked.dataset.plCorner
    for (const el of document.querySelectorAll('[data-pl-above]'))
      delete el.dataset.plAbove
    dispatchEvent(new Event('resize'))
    return 'off'
  }
  let best = marked
  if (!best) {
    let size = 0
    for (const el of document.querySelectorAll('video')) {
      const r = el.getBoundingClientRect()
      const area = r.width * r.height + (!el.paused && !el.ended ? 1e9 : 0)
      if (el.readyState > 0 && area > size) {
        size = area
        best = el
      }
    }
  }
  if (!best) return 'none'
  const has = [...document.adoptedStyleSheets].some((s) => s.plCorner)
  if (!has) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(`
      html[data-pl-corner], html[data-pl-corner] body { overflow: hidden !important; background: #000 !important; }
      html[data-pl-corner] body * { visibility: hidden !important; }
      html[data-pl-corner] [data-pl-above] {
        transform: none !important; filter: none !important; perspective: none !important;
        contain: none !important; will-change: auto !important; clip-path: none !important;
        container-type: normal !important; content-visibility: visible !important;
        backdrop-filter: none !important; overflow: visible !important;
      }
      html[data-pl-corner] video[data-pl-corner] {
        visibility: visible !important; position: fixed !important; inset: 0 !important;
        width: 100vw !important; height: 100vh !important; max-width: none !important;
        max-height: none !important; margin: 0 !important; transform: none !important;
        object-fit: contain !important; background: #000 !important; z-index: 2147483647 !important;
      }`)
    sheet.plCorner = true
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  }
  best.dataset.plCorner = ''
  for (let el = best.parentElement; el && el !== root; el = el.parentElement)
    el.dataset.plAbove = ''
  root.dataset.plCorner = ''
  return 'on'
})()
