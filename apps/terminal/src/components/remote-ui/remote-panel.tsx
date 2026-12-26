// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pane whose content a sandboxed plugin draws through remote UI.
 *
 * The plugin's Preact tree lives in its worker; this component owns the
 * session that receives the validated tree, draws it with the terminal's
 * components, and handles what the plugin asks for:
 *
 * - open a pair: navigates, after a press in this pane;
 * - open a link: asks first, showing the domain, then opens the system
 *   browser (never the terminal's own window);
 * - a toast: shown with the plugin's name on it, so it cannot pass for a
 *   message from the terminal.
 *
 * What the plugin learns about the pane is limited to `RemotePanelContext`:
 * the pair (only when the user approved that), light or dark, the language,
 * and its own config.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'
import { Button } from '@pairlens/ui/components/ui/button'
import { Skeleton } from '@pairlens/ui/components/ui/skeleton'
import { PlugZap } from 'lucide-react'
import { RemoteChildren } from './remote-elements'
import type {
  RemoteIntent,
  RemotePanelContext,
} from '@pairlens/plugin-ui/schema'

import type { RemoteRenderHost } from './remote-elements'
import type { SandboxRemoteUi } from '@/lib/plugins/sandbox/sandboxed-plugin'
import { ABOUT, toast } from '@/lib/messages'
import { usePanePair } from '@/lib/layout/pane-context'
import { openExternalUrl } from '@/lib/platform'
import { RemotePanelSession } from '@/lib/plugins/remote-ui/remote-session'
import { track } from '@/lib/analytics-events'

export type RemotePanelProps = {
  pluginId: string
  pluginName: string
  panelId: string
  ui: SandboxRemoteUi
  /** The user approved sharing the pane's pair with this plugin. */
  sharePair: boolean
  config: Record<string, unknown>
}

function pairContext(
  pair: { pairKey: string; market: string } | null,
): RemotePanelContext['pair'] {
  if (!pair) return null
  const [base = '', quote = ''] = pair.pairKey.split('-')
  return { key: pair.pairKey, base, quote, venue: pair.market }
}

export function RemotePanel({
  pluginId,
  pluginName,
  panelId,
  ui,
  sharePair,
  config,
}: RemotePanelProps) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { resolvedTheme } = useTheme()
  const panePair = usePanePair()
  const [pendingLink, setPendingLink] = useState<string | null>(null)

  const context = useMemo<RemotePanelContext>(
    () => ({
      pair: sharePair ? pairContext(panePair) : null,
      theme: resolvedTheme === 'light' ? 'light' : 'dark',
      locale: i18n.language,
      config,
    }),
    [sharePair, panePair, resolvedTheme, i18n.language, config],
  )

  const handleIntent = useCallback(
    (intent: RemoteIntent) => {
      switch (intent.type) {
        case 'open-pair':
          void navigate({ to: '/pair/$pair', params: { pair: intent.pair } })
          return
        case 'open-url':
          setPendingLink(intent.url)
          return
        case 'notify': {
          const show =
            intent.tone === 'positive'
              ? toast.success
              : intent.tone === 'negative'
                ? toast.error
                : toast.info
          // Always under the plug, whatever it says: a pane in the sandbox
          // never gets to sound like the terminal itself.
          show(pluginName, {
            ...ABOUT.plugins,
            description: intent.message,
          })
        }
      }
    },
    [navigate, pluginName],
  )

  // One session per mounted pane. Context and intent handling are read
  // through refs so a theme flip does not tear the plugin's tree down.
  const contextRef = useRef(context)
  contextRef.current = context
  const intentRef = useRef(handleIntent)
  intentRef.current = handleIntent

  const session = useMemo(
    () =>
      new RemotePanelSession({
        ui,
        panelId,
        context: contextRef.current,
        onIntent: (intent) => intentRef.current(intent),
        onPluginError: (message) =>
          console.warn(`[plugins] ${pluginId}/${panelId}: ${message}`),
      }),
    [ui, panelId, pluginId],
  )

  useEffect(() => {
    session.start()
    return () => session.stop()
  }, [session])

  useEffect(() => {
    session.setContext(context)
  }, [session, context])

  const snapshot = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot,
  )

  const status = snapshot.status
  useEffect(() => {
    if (status.state === 'faulted') {
      track('plugin_panel_faulted', {
        plugin_id: pluginId,
        reason: status.reason,
      })
    }
  }, [status, pluginId])

  const host = useMemo<RemoteRenderHost>(
    () => ({
      invoke: (callbackId, args) => session.invoke(callbackId, args),
      openLink: (href) => setPendingLink(href),
    }),
    [session],
  )

  let linkHost = ''
  try {
    linkHost = pendingLink ? new URL(pendingLink).host : ''
  } catch {
    linkHost = ''
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {status.state === 'faulted' ? (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center">
          <PlugZap className="mb-3 size-7 text-muted-foreground/40" />
          <p className="text-sm font-medium">
            {t('remotePanel.stoppedTitle', { name: pluginName })}
          </p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
            {t(`remotePanel.reason.${status.reason}`)}
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={() => session.retry()}
          >
            {t('remotePanel.retry')}
          </Button>
        </div>
      ) : status.state === 'loading' ? (
        <div className="flex flex-col gap-2 pt-1">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <RemoteChildren nodes={snapshot.tree.root.children} host={host} />
        </div>
      )}

      <AlertDialog
        open={pendingLink !== null}
        onOpenChange={(open) => {
          if (!open) setPendingLink(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('remotePanel.openLink.title')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('remotePanel.openLink.description', {
                name: pluginName,
                host: linkHost,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="truncate rounded-md bg-well px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground">
            {pendingLink}
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const url = pendingLink
                setPendingLink(null)
                if (url) void openExternalUrl(url)
              }}
            >
              {t('remotePanel.openLink.open')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
