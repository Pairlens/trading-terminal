// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { createRouter } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { languageReady } from './lib/i18n'

// Import the generated route tree
import { routeTree } from './routeTree.gen'
import { createQueryClient } from './lib/query-client'
import { LandingButton, LandingPage } from './components/chrome/landing-page'

function NotFound() {
  const { t } = useTranslation()
  return (
    <LandingPage
      ground="gold"
      picture={<p className="font-mono text-[15px] font-semibold">404</p>}
      title={t('routes.notFound.title')}
    >
      <LandingButton render={<a href="/">{t('routes.goHome')}</a>} />
    </LandingPage>
  )
}

// Create a new router instance
export const getRouter = async () => {
  // The first render needs its words.
  await languageReady

  const queryClient = createQueryClient()

  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    // Its list and its reports take turns in one place, and each one begins at
    // its top. Without this the next takes over where the last one stood.
    scrollToTopSelectors: ['.rs'],
    // Route chunks are split per route, so the first visit to any nav entry
    // used to start with a download. Hovering a `Link` now fetches it, which
    // is the same trick the marketing site plays on the terminal itself.
    // `defaultPreloadStaleTime: 0` keeps this to chunks and fresh loaders: a
    // preloaded route still refetches its data on the real navigation.
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    defaultNotFoundComponent: NotFound,
    context: {
      queryClient,
    },
  })

  // Wraps the app in a QueryClientProvider and wires dehydration plus
  // redirect handling. Successor to `routerWithQueryClient` from the
  // abandoned @tanstack/react-router-with-query package.
  setupRouterSsrQueryIntegration({ router, queryClient })

  return router
}
