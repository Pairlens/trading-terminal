// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Initialize plugin runtime globals before any plugin module loads
import '@/lib/plugin-runtime-globals'

import { useEffect, useLayoutEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import {
  ClientOnly,
  HeadContent,
  Scripts,
  createRootRouteWithContext,
  useRouter,
} from '@tanstack/react-router'
import { ThemeProvider } from 'next-themes'
import { useTranslation } from 'react-i18next'
import { TooltipProvider } from '@pairlens/ui/components/ui/tooltip'

import appCssUrl from '../styles.css?url'

import type { QueryClient } from '@tanstack/react-query'
import {
  identifyAnalyticsUser,
  initAnalytics,
  isAnalyticsConfigured,
} from '@/lib/analytics'
import { isMacDesktop, isStandalone, openLinksInBrowser } from '@/lib/platform'
import { useOptimisticSession } from '@/lib/session'
import { BOOT_ID, BOOT_SCRIPT, endBoot } from '@/lib/boot-screen'
import { initChunkRecovery } from '@/lib/lazy-chunk'
import { attachNavHistory } from '@/lib/nav-history'
import { RouteError } from '@/components/route-error'
import { TerminalLock } from '@/components/security/terminal-lock'
import { QuitConfirm } from '@/components/quit-confirm'
import { FullscreenShortcut } from '@/components/fullscreen-toggle'
import { ThemeColorMeta } from '@/components/theme-color-meta'

export interface RouterContext {
  queryClient: QueryClient
}

/**
 * The app stylesheet, with any Vite dev query stripped.
 *
 * Vite's `?url` loader stamps `?t=<hmr timestamp>` onto the URL it exports,
 * and it reads that timestamp from the module graph of whichever environment
 * asked — see the `vite:asset` load hook. The client graph learns a timestamp
 * the first time the stylesheet (or anything it `@import`s) is edited; the
 * server graph rendering the shell does not, so from that edit onward the two
 * sides emit different hrefs for the same file. React 19 keys a
 * `<link rel="stylesheet">` in `<head>` by href, so a different href is a
 * different resource — a structural hydration mismatch, which is why
 * `suppressHydrationWarning` on the element cannot absorb it, and why it fires
 * on every route until the dev server restarts.
 *
 * The query carries nothing either side needs: dev serves the same file with
 * or without it under `Cache-Control: no-cache`, HMR still repaints the page,
 * and a production URL is content-hashed with no query at all.
 */
const appCss = appCssUrl.split('?')[0]

// The query of the address the app was opened at. Taken here, before the router
// starts: it rewrites the address within the first second, and an affiliate
// link must still be readable when a slow connection loads its code later.
const OPENED_AT = typeof window === 'undefined' ? '' : window.location.search

// Dev-only per-component render counter for re-render profiling (dropped
// from production builds via the import.meta.env.DEV guard at the <script>
// below). Counts fibers that rendered in each commit via the DevTools hook.
// Uses actualStartTime (profiler timer, on in dev builds) to decide whether
// a fiber rendered in THIS pass — bailed-out fibers are shared between
// commits and keep stale PerformedWork flags, so flags alone overcount.
/**
 * Pre-paint shield for the terminal lock.
 *
 * A classic inline script (same shape and placement as the theme-CSS restore
 * below) so it runs before any module script: on reload, the terminal would
 * otherwise paint one frame of live balances before React mounts the lock.
 * It injects a <style> rather than a DOM node — head injection is the pattern
 * the theme restore already proves safe against hydration.
 *
 * Deliberately a best-effort *visual* guard, not an authority: lock-store
 * makes the real decision. Being wrong here costs at most one blank frame,
 * and the 8s watchdog guarantees a stuck shield can never brick the app.
 */
const LOCK_SHIELD_SCRIPT = `(function(){
  try {
    var cfg = JSON.parse(localStorage.getItem('pairlens:security.lock') || 'null');
    if (!cfg || !cfg.enabled) return;
    var st = JSON.parse(localStorage.getItem('pairlens:security.lock-state') || 'null');
    var locked = st ? !!st.locked : false;
    if (!locked && cfg.triggers && cfg.triggers.onStartup) {
      locked = !st || (Date.now() - (st.lastActiveAt || 0)) >= 45000;
    }
    if (!locked) return;
    var s = document.createElement('style');
    s.id = 'pairlens-lock-shield';
    s.textContent = 'html::before{content:"";position:fixed;inset:0;z-index:2147483647;background:var(--background,#0a0806)}';
    document.head.appendChild(s);
    setTimeout(function(){
      var e = document.getElementById('pairlens-lock-shield');
      if (e) e.remove();
    }, 8000);
  } catch (e) {}
})()`

/**
 * Pre-hydration viewport stamp.
 *
 * The mobile shell branch cannot wait for an effect: `useIsMobile()` returns
 * false on its first render, so branching the whole application on it would
 * paint one full desktop frame on every phone load. A classic inline script
 * (same shape and placement as LOCK_SHIELD_SCRIPT above) stamps
 * `html[data-viewport]` before any module script runs, which is what
 * `mobile/use-viewport-mode.ts` reads through `useSyncExternalStore` — correct
 * on the FIRST render — and what the CSS backstop in `mobile/mobile.css`
 * keys off. The listener keeps it honest across live resizes.
 *
 * Breakpoint matches MOBILE_BREAKPOINT (768) in @pairlens/ui. A sheet of paper
 * is wider than that: while the browser lays one out the stamp stays as it was,
 * or a report saved as PDF from a phone would print the desktop instead.
 */
const VIEWPORT_MODE_SCRIPT = `(function(){
  try {
    var mq = window.matchMedia('(max-width: 767px)');
    var set = function () {
      if (window.matchMedia('print').matches) return;
      document.documentElement.dataset.viewport = mq.matches ? 'mobile' : 'desktop';
    };
    set();
    mq.addEventListener('change', set);
    window.addEventListener('resize', set);
  } catch (e) {}
})()`

/**
 * Android's install prompt, kept for the phone's own guide.
 *
 * Chrome fires `beforeinstallprompt` once, and on a fast phone that is before
 * React has started. `preventDefault` holds back the browser's own banner so
 * that Settings and the guide can ask at a better moment; its menu still
 * installs. Read by `mobile/install/install-prompt.ts`. Safari and Firefox
 * never fire it.
 */
const INSTALL_PROMPT_SCRIPT = `(function(){
  var seen = window.__pairlensInstall = { prompt: null, installed: false };
  var tell = function () { window.dispatchEvent(new Event('pairlens:install')); };
  window.addEventListener('beforeinstallprompt', function (event) {
    if (document.documentElement.dataset.viewport !== 'mobile') return;
    event.preventDefault();
    seen.prompt = event;
    tell();
  });
  window.addEventListener('appinstalled', function () {
    seen.prompt = null;
    seen.installed = true;
    tell();
  });
})()`

const RENDER_COUNTER_SCRIPT = `(function(){
  try {
    if (localStorage.getItem('pairlens:render-count') !== '1') return;
    var counts = new Map();
    var origins = new Map();
    var lastCommit = 0;
    function nameOf(t) {
      if (typeof t === 'function') return t.displayName || t.name || null;
      if (t && typeof t === 'object') {
        if (t.displayName) return t.displayName;
        if (typeof t.render === 'function') return t.render.displayName || t.render.name || 'ForwardRef';
        if (t.type) { var inner = nameOf(t.type); return inner ? 'Memo(' + inner + ')' : null; }
      }
      return null;
    }
    function renderedThisPass(f, now) {
      if ((f.flags & 1) !== 1) return false;
      if (typeof f.actualStartTime !== 'number') return true;
      return f.actualStartTime > lastCommit && f.actualStartTime <= now;
    }
    function bump(f, isOrigin) {
      var n = nameOf(f.type);
      if (!n) return;
      var e = counts.get(n);
      if (!e) { e = { count: 0, time: 0 }; counts.set(n, e); }
      e.count++;
      if (isOrigin) origins.set(n, (origins.get(n) || 0) + 1);
      if (typeof f.actualDuration === 'number') {
        var self = f.actualDuration;
        var c = f.child;
        while (c) { if (typeof c.actualDuration === 'number') self -= c.actualDuration; c = c.sibling; }
        e.time += Math.max(0, self);
      }
    }
    function walk(root, now) {
      var stack = [{ f: root, p: false }];
      while (stack.length) {
        var it = stack.pop();
        var f = it.f;
        if (!f) continue;
        var r = renderedThisPass(f, now);
        if (r && typeof f.type === 'function' || (r && f.type && typeof f.type === 'object')) bump(f, !it.p);
        if (f.child) stack.push({ f: f.child, p: r || it.p });
        if (f.sibling) stack.push({ f: f.sibling, p: it.p });
      }
    }
    function onCommit(root) {
      try {
        if (root && root.current) {
          var now = performance.now();
          walk(root.current, now);
          lastCommit = now;
        }
      } catch (e) {}
    }
    var existing = window.__REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (existing && typeof existing.onCommitFiberRoot === 'function') {
      var orig = existing.onCommitFiberRoot.bind(existing);
      existing.onCommitFiberRoot = function(id, root, p, d) { onCommit(root); return orig(id, root, p, d); };
    } else {
      var ids = 0;
      window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
        renderers: new Map(),
        supportsFiber: true,
        isDisabled: false,
        checkDCE: function(){},
        onScheduleFiberRoot: function(){},
        onCommitFiberUnmount: function(){},
        onPostCommitFiberRoot: function(){},
        inject: function(r) { var id = ++ids; this.renderers.set(id, r); return id; },
        onCommitFiberRoot: function(id, root) { onCommit(root); },
      };
    }
    window.__resetRenderReport = function() { counts = new Map(); origins = new Map(); };
    window.__getRenderReport = function() {
      return Array.from(counts, function(kv) {
        return { name: kv[0], count: kv[1].count, time: Math.round(kv[1].time * 100) / 100 };
      }).sort(function(a, b) { return b.count - a.count; });
    };
    window.__getOrigins = function() {
      return Array.from(origins, function(kv) {
        return { name: kv[0], count: kv[1] };
      }).sort(function(a, b) { return b.count - a.count; });
    };
  } catch (e) {}
})()`

/** From the moment the code runs. A slow phone needs three of these seconds. */
const BOOT_LIMIT_MS = 12_000

/** The web terminal, as a search engine and a shared link know it. */
const HOSTED_AT = 'https://terminal.pairlens.finance/'
const SHARE_PICTURE = 'https://pairlens.finance/og.png'
const ABOUT =
  'Live charts, order books and your own AI for crypto, US stocks, futures, predictions, memecoins and NFTs. Free, in your browser, with no account needed.'

export const Route = createRootRouteWithContext<RouterContext>()({
  ssr: false,
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        // `viewport-fit=cover` is what makes env(safe-area-inset-*) non-zero,
        // and `interactive-widget=resizes-content` is what lifts the mobile
        // co-pilot composer above the software keyboard. Deliberately NO
        // `maximum-scale`: it would disable pinch-zoom on Android outright,
        // and the iOS input-focus auto-zoom it was reached for is prevented
        // at the cause — every focusable mobile field is ≥16px. Neither
        // property affects a desktop browser.
        content:
          'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content',
      },
      {
        // --background, so iOS Safari's chrome matches the app instead of
        // bracketing it in white. The DARK value on purpose: it is the
        // shipped default and this is a pre-hydration constant. `ThemeColorMeta`
        // rewrites it from the live background for light and for theme plugins.
        name: 'theme-color',
        content: '#0a0806',
      },
      {
        title: 'Pairlens Terminal',
      },
      // For a search engine, and for the card under a link somebody shares. Every
      // address answers with this same page, so it speaks for the whole terminal.
      { name: 'description', content: ABOUT },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'Pairlens' },
      { property: 'og:title', content: 'Pairlens Terminal' },
      { property: 'og:description', content: ABOUT },
      { property: 'og:image', content: SHARE_PICTURE },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:site', content: '@pairlens' },
    ],
    links: [
      {
        // Thousands of addresses, one per market, and the same empty page for
        // whoever does not run it. One of them is enough in a search engine.
        rel: 'canonical',
        href: HOSTED_AT,
      },
      {
        rel: 'stylesheet',
        href: appCss,
      },
      {
        // Web app manifest — what makes "Add to Home Screen" install the
        // mobile terminal as a standalone app instead of a Safari bookmark.
        // No service worker: the terminal is live market data, and a cache
        // that answers for an exchange is worse than no cache at all.
        rel: 'manifest',
        href: '/manifest.json',
      },
      {
        // iOS ignores the manifest's icons and reads this one. Full-bleed
        // square on purpose: iOS applies its own corner mask, and a PNG with
        // transparent corners gets composited onto white first.
        rel: 'apple-touch-icon',
        href: '/apple-touch-icon.png',
      },
    ],
  }),
  // Every route inherits this one: nothing else in the app defines an
  // errorComponent, so a throw from any screen lands on a panel that offers a
  // way out instead of the router's bare default.
  errorComponent: RouteError,
  shellComponent: RootDocument,
})

// Both onboarding and the terminal need the same consent-gated identity.
function AnalyticsSessionBridge() {
  const { session, isCheckingSession, error } = useOptimisticSession()
  const userId =
    session?.user?.id ?? (isCheckingSession || error ? undefined : null)

  useLayoutEffect(() => {
    initAnalytics()
    identifyAnalyticsUser(userId)
  }, [userId])

  return null
}

function AffiliateBridge() {
  const { session } = useOptimisticSession()
  const userId = session?.user.id
  const queryClient = useQueryClient()

  useEffect(() => {
    void import('@/hooks/use-affiliate').then((m) =>
      m.rememberAffiliate(OPENED_AT, userId, queryClient),
    )
  }, [userId, queryClient])

  return null
}

function RootDocument({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation()
  const router = useRouter()

  // Feed the router's history stack to the back/forward tracker the desktop
  // titlebar arrows and the native menu entries both read from. Idempotent.
  useEffect(() => {
    attachNavHistory(router.history)
  }, [router])

  // Disable native browser context menu in Tauri (WebKit shows it
  // alongside our React menus — Chrome suppresses it from component
  // handlers but Safari/WebKit does not)
  useEffect(() => {
    if (!isStandalone) return

    const handler = (e: MouseEvent) => {
      e.preventDefault()
    }
    document.addEventListener('contextmenu', handler)
    return () => document.removeEventListener('contextmenu', handler)
  }, [])

  useEffect(() => openLinksInBrowser(), [])

  // The screens end the outline a phone starts with themselves. This is for the
  // start that ends in none of them, so it can never stay in anybody's way.
  useEffect(() => {
    const timer = window.setTimeout(endBoot, BOOT_LIMIT_MS)
    return () => window.clearTimeout(timer)
  }, [])

  // Desktop menu commands: native menubar on macOS, in-app keyboard
  // accelerators on Windows/Linux (no window menu there). No-op in browsers.
  useEffect(() => {
    // Stale-chunk recovery first, and from a static import: every line below
    // is itself a dynamic import, so a tab left open across a deploy needs
    // this listening before it asks for a chunk that no longer exists.
    initChunkRecovery()
    // Split by runtime at the IMPORT, not inside the module. Each of these
    // already returns early on the wrong platform, but a browser still had to
    // download the chunk to find that out — and `desktop-menu` reaches the
    // menu model, which reaches `use-performance-mode`, which reaches
    // `MarketDataProvider` and the ~500 KB of plugin machinery behind it. The
    // web terminal was fetching all of that to run four no-ops. The guards
    // inside each module stay: other callers reach them by other paths.
    if (isStandalone) {
      // One or the other, never both at once. They share the menu model, and
      // when two imports that share a module start together WebKit gives the
      // second one that module before it has run (i18n.ts waits while it
      // loads). That took Ctrl+N and Ctrl+Q away on Linux.
      if (isMacDesktop) {
        void import('@/lib/desktop-menu').then((m) => m.initDesktopMenu())
      } else {
        void import('@/lib/menu-shortcuts').then((m) => m.initMenuShortcuts())
      }
      // Hide/show signal for background mode — must be listening before the
      // user can close a window, which is immediately.
      void import('@/lib/window-visibility').then((m) =>
        m.initWindowVisibility(),
      )
      // Auto-update checks.
      void import('@/lib/updater').then((m) => m.initUpdater())
    } else {
      // New-deploy refresh prompt (browsers only; no-op in dev).
      void import('@/lib/web-updater').then((m) => m.initWebUpdater())
    }
    // Idle / periodic / wake lock triggers. Inert until a password is set.
    void import('@/lib/security/lock-manager').then((m) => m.initLockManager())
  }, [])

  // The tray menu is built in Rust before the webview exists, so it starts in
  // English. Push the user's language over once i18n is ready, and again
  // whenever it changes. No-op on macOS (no tray) and in browsers.
  useEffect(() => {
    if (!isStandalone) return
    const push = () => {
      void import('@/lib/settings/close-behavior').then((m) =>
        m.setTrayLabels(
          i18n.t('tray.show', { defaultValue: 'Show Pairlens' }),
          i18n.t('tray.quit', { defaultValue: 'Quit Pairlens' }),
        ),
      )
    }
    push()
    i18n.on('languageChanged', push)
    return () => i18n.off('languageChanged', push)
  }, [i18n])

  return (
    <html lang={i18n.language} suppressHydrationWarning>
      <head>
        {/* Import map MUST come before any module scripts — required by spec */}
        <script
          type="importmap"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              imports: {
                react: '/_sdk/react.js',
                'react/jsx-runtime': '/_sdk/react-jsx-runtime.js',
                'react/jsx-dev-runtime': '/_sdk/react-jsx-dev-runtime.js',
                'react-dom': '/_sdk/react-dom.js',
                '@pairlens/plugin-sdk': '/_sdk/plugin-sdk.js',
                '@tanstack/react-query': '/_sdk/tanstack-react-query.js',
                '@pairlens/ui': '/_sdk/pairlens-ui.js',
                '@pairlens/fast-financial-charts':
                  '/_sdk/fast-financial-charts.js',
                '@pairlens/fast-financial-charts-react':
                  '/_sdk/fast-financial-charts-react.js',
                // The address of 2.x, for plugins that were built then.
                '@pairlens/fast-financial-charts/react':
                  '/_sdk/fast-financial-charts-react-2x.js',
              },
            }),
          }}
        />
        <HeadContent />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var c=localStorage.getItem("pairlens:theme.cachedCss");if(c){var s=document.createElement("style");s.id="pairlens-theme-override";s.textContent=c;document.head.appendChild(s)}}catch(e){}})()`,
          }}
        />
        <script dangerouslySetInnerHTML={{ __html: LOCK_SHIELD_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: VIEWPORT_MODE_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: INSTALL_PROMPT_SCRIPT }} />
        {import.meta.env.DEV && (
          // Dev-only render counter for re-render profiling.
          // Classic inline script so it runs before any module script —
          // the DevTools hook must exist before React injects its renderer.
          // Enable: localStorage.setItem('pairlens:render-count', '1')
          // Read:   window.__getRenderReport() / window.__getOrigins() /
          //         window.__resetRenderReport()
          <script
            dangerouslySetInnerHTML={{
              __html: RENDER_COUNTER_SCRIPT,
            }}
          />
        )}
      </head>
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          disableTransitionOnChange
          enableSystem
        >
          {/* What a phone shows until the code has run. A build fills it in
              (`scripts/fix-spa-shell.ts`), the script behind it picks the
              screen, and React leaves what is inside alone. After the theme's
              own script on purpose, so it is never drawn in the wrong one. */}
          <div
            aria-hidden
            dangerouslySetInnerHTML={{ __html: '' }}
            id={BOOT_ID}
            inert
            suppressHydrationWarning
          />
          <script
            dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }}
            suppressHydrationWarning
          />
          <TooltipProvider>
            {/* Routed content is client-only, and the shell has to say so.
                `ssr: false` above already means no route renders on a server:
                what ships is a document whose routed slot is an EMPTY, closed
                Suspense boundary. Start keeps the first CLIENT render equally
                empty by flagging `matches[1]` as `_displayPending` during
                hydration — but it flags the match for the URL the document was
                served for, and a `beforeLoad` redirect resolved inside that
                first `router.load()` swaps a different match in (`/` →
                `/onboarding` on a first run, `/onboarding` → `/` once it is
                done). The swapped-in match arrives unflagged, renders real DOM
                into a slot React has already hydrated as empty, and the tree is
                torn down with a hydration mismatch — in production builds too.
                Restating `ssr: false` on each route does NOT fix it: Start
                deletes that option from the client bundle outright
                (`deleteNodes: ['ssr', 'server', 'headers']`). Gating here does,
                because both sides then render the same nothing by
                construction, redirect or no redirect. */}
            <ClientOnly>
              {isAnalyticsConfigured() && <AnalyticsSessionBridge />}
              <AffiliateBridge />
              {children}
            </ClientOnly>
          </TooltipProvider>
          {/* Renders ON TOP of the routed children, never instead of them:
              closeSplashScreen() only fires when _terminal mounts, so a lock
              that replaced the app would strand the desktop build behind its
              native splash. On top also means bots, alerts and streams keep
              running while locked. */}
          <TerminalLock />
          {/* Quitting is the one action no keyboard chord should be able to
              take without asking — the accelerator runner fires Ctrl+Q
              regardless of focus. Inert in the browser. */}
          <QuitConfirm />
          {/* One registration for the whole app, not one per PageHeader —
              two live handlers would toggle twice and cancel out. Inert on
              desktop. */}
          <FullscreenShortcut />
          {/* The static theme-color in head() is the dark default, which is
              right for the first paint and wrong for every light or
              plugin-supplied theme. This corrects it from the live background
              once a theme is resolved. */}
          <ThemeColorMeta />
        </ThemeProvider>
        {/* Desktop only, and hidden from the phone by mobile.css rather than
            from here: the component mounts its own root into <body>, so a
            wrapper element around it is not its ancestor. See the rule keyed
            on `[data-testid='tanstack_devtools']` for what its badge was doing
            to the mobile tab bar. */}
        <TanStackDevtools
          config={{
            // Bottom-left, because bottom-right is the assistant dock and
            // the devtools badge sat right on top of the bubble.
            position: 'bottom-left',
          }}
          plugins={[
            {
              name: 'Tanstack Router',
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}
