// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Pre-hydration viewport stamp.
 *
 * The mobile shell branch cannot wait for an effect: `useIsMobile()` returns
 * false on its first render, so branching the whole application on it would
 * paint one full desktop frame on every phone load. A classic inline script
 * (same shape and placement as LOCK_SHIELD_SCRIPT in `routes/__root.tsx`) stamps
 * `html[data-viewport]` before any module script runs, which is what
 * `mobile/use-viewport-mode.ts` reads through `useSyncExternalStore` — correct
 * on the FIRST render — and what the CSS backstop in `mobile/mobile.css`
 * keys off. The listener keeps it honest across live resizes.
 *
 * A window that nobody can see yet has no width at all: the desktop app starts
 * behind its splash, and on Linux that is 0 pixels, which every phone query
 * says yes to. So the width of the screen answers until there is one.
 *
 * Breakpoint matches MOBILE_BREAKPOINT (768) in @pairlens/ui. A sheet of paper
 * is wider than that: while the browser lays one out the stamp stays as it was,
 * or a report saved as PDF from a phone would print the desktop instead.
 */
export const VIEWPORT_MODE_SCRIPT = `(function(){
  try {
    var mq = window.matchMedia('(max-width: 767px)');
    var set = function () {
      if (window.matchMedia('print').matches) return;
      var phone = window.innerWidth ? mq.matches : window.screen.width < 768;
      document.documentElement.dataset.viewport = phone ? 'mobile' : 'desktop';
    };
    set();
    mq.addEventListener('change', set);
    window.addEventListener('resize', set);
  } catch (e) {}
})()`
