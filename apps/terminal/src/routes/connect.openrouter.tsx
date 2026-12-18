// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowRight, Check, TriangleAlert } from 'lucide-react'

import { Button } from '@pairlens/ui/components/ui/button'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import type { OpenRouterChannelMessage } from '@/lib/ai/openrouter-oauth'
import {
  OPENROUTER_CHANNEL,
  recordCallbackCode,
} from '@/lib/ai/openrouter-oauth'

// Where OpenRouter sends the consent tab back to, with `?code=...&state=...`.
//
// Standalone, like the checkout landing: this tab was opened for the consent
// page and holds no terminal. Its whole job is to hand the code to the
// terminal tab that started the sign-in and get out of the way.
//
//   1. Check `state` against what this browser started and store the code
//      beside its verifier. A mismatch stores nothing.
//   2. Take the code out of the address bar, so it is not left in history.
//   3. Announce it. The terminal tab that began the sign-in acknowledges and
//      finishes; this tab says so and can be closed.
//   4. Nobody acknowledged (the terminal tab is gone, or a phone suspended
//      it): load the terminal here instead. It finds the stored code on boot.
//
// The exchange itself never happens on this page. It needs the plugin system
// to store the key, and that lives in the terminal.

/** How long the terminal tab gets to answer before this tab takes over. */
const ACK_TIMEOUT_MS = 2_000

type Phase = 'working' | 'done' | 'invalid'

// The literal must match OPENROUTER_CALLBACK_PATH in lib/ai/openrouter-oauth.ts;
// the router plugin needs it written out, and a test pins the two together.
export const Route = createFileRoute('/connect/openrouter')({
  component: OpenRouterCallbackPage,
})

function OpenRouterCallbackPage() {
  const { t } = useTranslation()
  const [phase, setPhase] = useState<Phase>('working')

  // Read once. The address bar is wiped right after, and an effect can run
  // twice (StrictMode), so the second run must not find it empty.
  const received = useRef<{ code: string; state: string | null } | null>(null)

  useEffect(() => {
    if (!received.current) {
      // From the address bar directly: the router parses search values as
      // JSON, which would turn an all-digit code into a number.
      const params = new URLSearchParams(window.location.search)
      received.current = {
        code: params.get('code')?.trim() ?? '',
        state: params.get('state'),
      }
      window.history.replaceState(null, '', window.location.pathname)
    }
    const { code, state } = received.current

    if (!code || !state || !recordCallbackCode(code, state)) {
      setPhase('invalid')
      return
    }

    const takeOver = () => window.location.replace('/')
    if (!('BroadcastChannel' in window)) {
      // The terminal tab follows the stored record through a `storage` event
      // there, with no way to answer. Loading the terminal here is the one
      // path that always completes.
      takeOver()
      return
    }

    const channel = new BroadcastChannel(OPENROUTER_CHANNEL)
    const timer = window.setTimeout(takeOver, ACK_TIMEOUT_MS)
    channel.onmessage = (event: MessageEvent<OpenRouterChannelMessage>) => {
      if (event.data.type !== 'ack' || event.data.state !== state) return
      window.clearTimeout(timer)
      setPhase('done')
      // Works when the browser still counts this tab as opened by the
      // terminal. When it does not, the message below stays on screen.
      window.close()
    }
    channel.postMessage({
      type: 'code',
      state,
    } satisfies OpenRouterChannelMessage)

    return () => {
      window.clearTimeout(timer)
      channel.close()
    }
  }, [])

  return (
    <div
      className="bg-background flex min-h-svh flex-col items-center justify-center p-6"
      data-testid="openrouter-callback"
      data-phase={phase}
    >
      <div className="flex w-full max-w-sm flex-col items-center text-center">
        {phase === 'working' ? (
          <>
            <Spinner className="size-6" />
            <p className="text-muted-foreground mt-4 text-sm">
              {t('aiConnect.callback.working')}
            </p>
          </>
        ) : phase === 'done' ? (
          <>
            <span className="bg-primary text-primary-foreground flex size-10 items-center justify-center rounded-full">
              <Check className="size-5" strokeWidth={3} />
            </span>
            <h1 className="text-foreground mt-4 text-xl font-semibold tracking-tight">
              {t('aiConnect.callback.done')}
            </h1>
            <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
              {t('aiConnect.callback.doneBody')}
            </p>
          </>
        ) : (
          <>
            <span className="bg-muted text-foreground flex size-10 items-center justify-center rounded-full">
              <TriangleAlert className="size-5" />
            </span>
            <h1 className="text-foreground mt-4 text-xl font-semibold tracking-tight">
              {t('aiConnect.callback.invalid')}
            </h1>
            <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
              {t('aiConnect.callback.invalidBody')}
            </p>
            <Button
              className="mt-6 gap-2"
              nativeButton={false}
              render={<Link to="/" />}
            >
              {t('aiConnect.callback.back')}
              <ArrowRight className="size-4" />
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
