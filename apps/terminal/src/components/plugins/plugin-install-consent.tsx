// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The install question for community plugins and for any plugin that brings its
 * own panes: what it adds, what it can see, where it can connect, and what it
 * cannot do. Asked before the plugin's code is downloaded, and again (as a
 * review) when an installed update asks for more than the user approved.
 *
 * `requestInstallConsent(target)` resolves to the user's answer. After a yes to
 * an install the window stays and fills its button while the plugin comes in,
 * until whoever asked calls `finishInstall`. A reason why it failed stays on
 * screen, and the next request for the same plugin is the user pressing
 * Install again.
 */
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Code2,
  Eye,
  Globe,
  LayoutPanelLeft,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Button } from '@pairlens/ui'
import { AlertDialogAction } from '@pairlens/ui/components/ui/alert-dialog'

import { InstallingButton } from './installing-button'
import {
  PluginQuestion,
  QUESTION_ACTION,
  QuestionAside,
  QuestionRow,
} from './plugin-question'
import { usePendingQuestion } from './use-pending-question'
import type { ReactNode } from 'react'
import type { ThemePreviewColors } from './plugin-mark'
import type { PluginPermissions } from '@/lib/plugins/plugin-ledger'
import { shake } from '@/lib/motion/travel'

export type InstallConsentTarget = {
  id: string
  name: string
  icon?: string
  themeColors?: ThemePreviewColors
  sourceUrl?: string
  author?: string
  /** Set for community plugins: the GitHub namespace that submitted it. */
  githubUser?: string
  community: boolean
  /** What the sheet lists. For a review, only what is new. */
  permissions: PluginPermissions
  /** Display names for `permissions.panels`, by panel id. */
  panelLabels: Record<string, string>
  mode: 'install' | 'review'
}

type Phase = 'asking' | 'working' | 'done'

/** Long enough to see the button reach its end. */
const FILLED_MS = 200

export type InstallConsent = {
  requestInstallConsent: (target: InstallConsentTarget) => Promise<boolean>
  /**
   * The install that was allowed is over. Once it is `installed` this resolves
   * with the plugin's mark, for the caller to send it on its way before the
   * window is gone.
   */
  finishInstall: (
    outcome: 'installed' | 'called-off' | { failed: string },
  ) => Promise<HTMLElement | null>
  dialog: ReactNode
}

export function usePluginInstallConsent(): InstallConsent {
  const { t } = useTranslation()
  const { target, open, ask, settle, close } =
    usePendingQuestion<InstallConsentTarget>()
  const [phase, setPhase] = useState<Phase>('asking')
  /** Why the last try failed, and whose try it was. */
  const [failure, setFailure] = useState<{ id: string; why: string } | null>(
    null,
  )
  const asked = useRef('')
  const mark = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLDivElement>(null)

  const requestInstallConsent = useCallback(
    (next: InstallConsentTarget) => {
      asked.current = next.id
      setPhase('asking')
      return ask(next)
    },
    [ask],
  )

  const refuse = () => {
    // Too late to say no: it is being installed right now.
    if (phase !== 'asking') return
    setFailure(null)
    settle(false)
  }

  const allow = () => {
    const installs = target?.mode === 'install'
    setFailure(null)
    if (installs) setPhase('working')
    settle(true, { keepOpen: installs })
  }

  const finishInstall = useCallback<InstallConsent['finishInstall']>(
    async (outcome) => {
      if (typeof outcome === 'object') {
        setPhase('asking')
        setFailure({ id: asked.current, why: outcome.failed })
        shake(button.current)
        return null
      }
      if (outcome === 'installed') {
        setPhase('done')
        await new Promise((next) => setTimeout(next, FILLED_MS))
      }
      close()
      return mark.current
    },
    [close],
  )

  const review = target?.mode === 'review'
  const panels = target?.permissions.panels ?? []
  const hosts = target?.permissions.hosts ?? []
  const seesPair = target?.permissions.context.includes('workspace:active-pair')
  const name = target?.name ?? ''

  const dialog = (
    <PluginQuestion
      open={open}
      onRefuse={refuse}
      face={target ?? undefined}
      markRef={mark}
      title={t(
        review
          ? 'pluginStore.installConsent.reviewTitle'
          : 'pluginStore.installConsent.title',
        { name },
      )}
      description={
        review
          ? t('pluginStore.installConsent.reviewDescription')
          : target?.community
            ? t('pluginStore.installConsent.community', {
                user: target.githubUser ?? target.author ?? '',
              })
            : t('pluginStore.installConsent.publisher', {
                author: target?.author ?? '',
              })
      }
      error={failure?.id === target?.id ? failure?.why : null}
      refuse={t('common.cancel')}
      refuseDisabled={phase !== 'asking'}
      action={
        <div ref={button} className="flex">
          {phase === 'asking' ? (
            <AlertDialogAction className={QUESTION_ACTION} onClick={allow}>
              {review
                ? t('pluginStore.installConsent.allow')
                : t('pluginStore.installConsent.install')}
            </AlertDialogAction>
          ) : (
            <InstallingButton
              done={phase === 'done'}
              className={QUESTION_ACTION}
            />
          )}
        </div>
      }
      extra={
        target?.sourceUrl ? (
          <Button
            variant="ghost"
            className="h-11 rounded-xl px-3 text-[15px] text-muted-foreground"
            nativeButton={false}
            render={
              <a
                href={target.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
          >
            <Code2 className="size-[17px]" aria-hidden />
            {t('pluginStore.communityViewSource')}
          </Button>
        ) : null
      }
      aside={
        // Only the community tier is denied trading and credentials by
        // policy; another publisher's sandboxed plugin may serve them.
        target?.community ? (
          <QuestionAside
            className="bg-solid text-solid-foreground"
            icon={ShieldCheck}
            title={t('pluginStore.installConsent.cannot')}
            items={[
              t('pluginStore.installConsent.cannotKeys'),
              t('pluginStore.installConsent.cannotOrders'),
              t('pluginStore.installConsent.cannotBalances'),
              t('pluginStore.installConsent.cannotCode'),
            ].map((text) => ({ icon: X, text }))}
            note={t('pluginStore.installConsent.ownComponents')}
          />
        ) : null
      }
    >
      <dl className="mt-[18px]">
        {panels.length > 0 ? (
          <QuestionRow
            icon={LayoutPanelLeft}
            label={t('pluginStore.installConsent.panes')}
          >
            {panels.map((id) => target?.panelLabels[id] ?? id).join(', ')}
          </QuestionRow>
        ) : null}
        {!review || seesPair ? (
          <QuestionRow icon={Eye} label={t('pluginStore.installConsent.sees')}>
            {seesPair
              ? t('pluginStore.installConsent.seesPair')
              : t('pluginStore.installConsent.seesNothing')}
          </QuestionRow>
        ) : null}
        {!review || hosts.length > 0 ? (
          <QuestionRow
            icon={Globe}
            label={t('pluginStore.installConsent.connects')}
          >
            {hosts.length > 0 ? (
              <span className="font-mono text-sm break-all">
                {hosts.join(', ')}
              </span>
            ) : (
              t('pluginStore.installConsent.connectsNone')
            )}
          </QuestionRow>
        ) : null}
      </dl>
    </PluginQuestion>
  )

  return { requestInstallConsent, finishInstall, dialog }
}
