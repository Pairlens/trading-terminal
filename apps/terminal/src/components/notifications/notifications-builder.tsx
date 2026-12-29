// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The Notifications page. An alert is a sentence, and most of what people want
 * to be told fits in one; what does not is a flow on a canvas.
 *
 * Nobody picks between the two. An alert opens as its sentence, a flow on the
 * canvas, and with nothing open the page is a new sentence.
 *
 * Which one is open lives in the URL (`?alert=<id>`), so it can be linked to,
 * walked back to, and named by the assistant.
 */
import { readSimpleAlert } from '@pairlens/notification-engine/simple-alerts'
import {
  findCycleEdgeIds,
  validateRule,
} from '@pairlens/notification-engine/validator'
import { useNavigate } from '@tanstack/react-router'
import { ReactFlowProvider } from '@xyflow/react'
import { ChartNoAxesCombined } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'

import { AlertList } from './alert-list'
import { NewAlertPage, SavedAlertPage } from './alert-page'
import { FlowCatch } from './flow-catch'
import { TEMPLATE_MARKET, TEMPLATE_PAIR } from './notification-templates'
import { NotificationsAssistantSurface } from './notifications-assistant-surface'
import { NotificationsEmptyState } from './notifications-empty-state'
import { RulePairs, SendTest } from './rule-pairs'
import { useAlertCandles } from './use-alert-replay'
import type { SimpleAlertKind } from '@pairlens/notification-engine/simple-alerts'
import type { NotificationRuleDSL } from '@pairlens/notification-engine/types'
import type { TFunction } from 'i18next'
import type { CSSProperties } from 'react'
import type { AlertTab } from './alert-list'
import type { FlowRules } from '@/components/flow/flow-editor'
import type { PaletteItem } from '@/components/flow/flow-palette'
import { UnsavedDialog } from '@/components/builders/item-dialogs'
import { PAGE_COLUMN_FLUSH, PAGE_GROUND } from '@/components/chrome/page-chrome'
import { FlowCanvas } from '@/components/flow/flow-canvas'
import { FlowCommitBar } from '@/components/flow/flow-commit-bar'
import { FlowEditorProvider } from '@/components/flow/flow-editor'
import { flowIssues } from '@/components/flow/flow-issues'
import { useSearchSelection } from '@/hooks/use-search-selection'
import { ABOUT, toast } from '@/lib/messages'
import { roundLevel } from '@/lib/notifications/alert-draft'
import { useNotificationStepRegistry } from '@/lib/notifications/notification-step-registry'
import { alertStepSummary } from '@/lib/notifications/step-text'
import { syncWebhookHostGrants } from '@/lib/notifications/webhook-grants'
import { reloadForGrants } from '@/lib/plugins/network-grants'
import { stepTypeLabel } from '@/lib/registry-labels'
import { notificationStep } from '@/lib/steps/step-chunks'
import { stepLook } from '@/lib/steps/step-look'
import { useNotificationLogStore } from '@/stores/notification-log-store'
import { useNotificationStore } from '@/stores/notification-store'

export function NotificationsBuilder({
  ruleId = null,
  create = 'price-level',
}: {
  /** The alert the URL is naming, already validated by the route. */
  ruleId?: string | null
  /** What a new alert starts as. */
  create?: SimpleAlertKind
} = {}) {
  const load = useNotificationStore((s) => s.load)
  const loaded = useNotificationStore((s) => s.loaded)
  const rules = useNotificationStore((s) => s.rules)
  const activeRuleId = useNotificationStore((s) => s.activeRuleId)
  const draftId = useNotificationStore((s) => s.draft?.ruleId)
  const log = useNotificationLogStore((s) => s.entries.length)
  const loadLog = useNotificationLogStore((s) => s.load)
  const navigate = useNavigate()
  const [tab, setTab] = useState<AlertTab>('armed')
  const [started, setStarted] = useState(false)
  /** The pair a flow is shown on, when it is not its first. */
  const [shownId, setShownId] = useState<string | null>(null)
  /** What to do once the changes nobody saved are dealt with. */
  const [waiting, setWaiting] = useState<{ then: () => void } | null>(null)

  useEffect(() => {
    load()
    loadLog()
  }, [load, loadLog])

  const write = useCallback(
    (id: string | null, { replace }: { replace: boolean }) => {
      void navigate({
        to: '/notifications',
        search: id ? { alert: id } : {},
        replace,
      })
    },
    [navigate],
  )

  const leave = useCallback((then: () => void) => {
    if (useNotificationStore.getState().hasPendingChanges())
      setWaiting({ then })
    else then()
  }, [])

  // From the list, from a link and from the back button alike. A rule that has
  // since been deleted selects nothing, and the hook then strips the dead id
  // from the address.
  const select = useCallback(
    (id: string) => {
      const store = useNotificationStore.getState()
      if (!store.rules.some((rule) => rule.id === id)) return false
      if (store.draft?.ruleId === id) store.selectRule(id)
      else leave(() => useNotificationStore.getState().openRule(id))
      return true
    },
    [leave],
  )

  useSearchSelection({
    param: ruleId,
    selected: activeRuleId,
    select,
    write,
    ready: loaded,
  })

  const active = rules.find((rule) => rule.id === activeRuleId) ?? null
  const spec = useMemo(() => active && readSimpleAlert(active), [active])
  // With a draft open it stays on the canvas, also when what was just
  // committed there would fit in a sentence.
  const onCanvas = active !== null && draftId === active.id
  // Chosen somewhere else (the assistant, another window) and not open yet.
  const unopened = active && !spec && !onCanvas ? active.id : null
  useEffect(() => {
    if (unopened) useNotificationStore.getState().openRule(unopened)
  }, [unopened])

  const startNew = () =>
    leave(() => {
      useNotificationStore.setState({ activeRuleId: null, draft: null })
      setStarted(true)
    })

  // Not before the store has loaded: until then "no alerts" is a guess. What
  // already rang outlives the alert that rang it, so its list stays reachable.
  const empty = loaded && rules.length === 0 && !started
  const list = (
    <AlertList
      selectedId={activeRuleId}
      tab={empty ? 'activity' : tab}
      onTab={empty ? undefined : setTab}
      onSelect={select}
      onNew={startNew}
      leave={leave}
      className={
        onCanvas ? 'w-[212px] shrink-0 @min-[1500px]/flow:w-[236px]' : undefined
      }
    >
      {onCanvas ? (
        <FlowPairs rule={active} shownId={shownId} onShow={setShownId} />
      ) : null}
    </AlertList>
  )

  return (
    <div
      className={cn(PAGE_GROUND, '@container/flow relative')}
      style={{ '--section': 'var(--section-notifications)' } as CSSProperties}
    >
      <NotificationsAssistantSurface
        rule={active}
        simple={spec !== null && !onCanvas}
        count={rules.length}
      />
      {empty ? (
        <>
          {log > 0 ? <div className="w-[236px] shrink-0">{list}</div> : null}
          <NotificationsEmptyState
            onAlert={(kind) => {
              setStarted(true)
              void navigate({ to: '/notifications', search: { create: kind } })
            }}
          />
        </>
      ) : onCanvas ? (
        <>
          {list}
          <OpenFlow key={active.id} shownId={shownId} />
        </>
      ) : active && spec ? (
        <SavedAlertPage key={active.id} rule={active} spec={spec} list={list} />
      ) : loaded && !active ? (
        <NewAlertPage
          key={create}
          kind={create}
          list={list}
          onCreated={(id) => useNotificationStore.getState().openRule(id)}
        />
      ) : null}
      {waiting ? (
        <Unsaved
          onLeave={() => {
            setWaiting(null)
            waiting.then()
          }}
          onStay={() => {
            setWaiting(null)
            // A link or the back button already changed the address.
            if (ruleId !== activeRuleId) write(activeRuleId, { replace: true })
          }}
        />
      ) : null}
    </div>
  )
}

// ── A flow ───────────────────────────────────────────────────────────

function useDraftRule(): NotificationRuleDSL | null {
  const draft = useNotificationStore((s) => s.draft)
  return useMemo(
    () =>
      draft && {
        ...draft.baseSnapshot,
        steps: draft.currentSteps,
        edges: draft.currentEdges,
      },
    [draft],
  )
}

function useDraftIssues(rule: NotificationRuleDSL | null) {
  const { t } = useTranslation()
  return useMemo(
    () => (rule ? flowIssues(t, validateRule(rule).errors) : []),
    [rule, t],
  )
}

/** Saves the canvas, and lets the app reach the webhooks it now names. */
function commitFlow(t: TFunction) {
  useNotificationStore.getState().commitDraft()
  toast.success(t('notifications.builder.commitBar.saved'), ABOUT.notifications)
  // On desktop a host has to be on the page's allowlist or the delivery is
  // blocked outright, and a wider list only counts from the next load.
  void syncWebhookHostGrants(useNotificationStore.getState().rules)
    .then((outcome) => {
      if (outcome.status !== 'granted') return
      toast.info(
        t('notifications.builder.commitBar.webhookHostAllowed', {
          hosts: outcome.hosts.join(', '),
        }),
        {
          ...ABOUT.notifications,
          duration: 10_000,
          action: {
            label: t('notifications.builder.commitBar.reload'),
            onClick: reloadForGrants,
          },
        },
      )
    })
    .catch(() => {
      toast.error(t('notifications.builder.commitBar.webhookHostFailed'))
    })
}

function Unsaved({
  onLeave,
  onStay,
}: {
  onLeave: () => void
  onStay: () => void
}) {
  const { t } = useTranslation()
  const rule = useDraftRule()
  const issues = useDraftIssues(rule)
  const discardDraft = useNotificationStore((s) => s.discardDraft)
  return (
    <UnsavedDialog
      name={rule?.name ?? ''}
      canCommit={issues.length === 0}
      onStay={onStay}
      onDiscard={() => {
        discardDraft()
        onLeave()
      }}
      onCommit={() => {
        commitFlow(t)
        onLeave()
      }}
    />
  )
}

/** Where a flow watches, and the one it is shown on: picked, or its first. */
function useFlowPairs(ruleId: string, shownId: string | null) {
  const bindings = useNotificationStore((s) => s.bindings)
  return useMemo(() => {
    const own = bindings.filter((binding) => binding.ruleId === ruleId)
    return { own, shown: own.find(({ id }) => id === shownId) ?? own.at(0) }
  }, [bindings, ruleId, shownId])
}

function FlowPairs({
  rule,
  shownId,
  onShow,
}: {
  rule: NotificationRuleDSL
  shownId: string | null
  onShow: (id: string) => void
}) {
  const { t } = useTranslation()
  const { own, shown } = useFlowPairs(rule.id, shownId)
  const draft = useDraftRule()
  return (
    <div className="grid shrink-0 gap-2 border-t border-(--pane-rule) pt-2.5">
      <RulePairs
        ruleId={rule.id}
        bindings={own}
        shownId={shown?.id}
        onShow={onShow}
        label={t('notifications.builder.sidebar.pairsLabel')}
      />
      <SendTest
        rule={draft ?? rule}
        target={{
          pair: shown?.pair ?? TEMPLATE_PAIR,
          market: shown?.market ?? TEMPLATE_MARKET,
        }}
      />
    </div>
  )
}

const KINDS = ['event', 'condition', 'channel'] as const

/** What the first price of a new step comes from. */
const PRICE = [
  {
    id: 'price',
    type: 'price-alert',
    position: { x: 0, y: 0 },
    data: { direction: 'above', price: 0 },
  },
]

function OpenFlow({ shownId }: { shownId: string | null }) {
  const { t } = useTranslation()
  const registry = useNotificationStepRegistry()
  // A new flow opens empty, so nothing on it has asked for the steps yet.
  useEffect(() => notificationStep.warm(), [])
  const rule = useDraftRule()
  const saved = useNotificationStore((s) => s.draft?.baseSnapshot)
  const { shown } = useFlowPairs(rule?.id ?? '', shownId)
  const { candles } = useAlertCandles(PRICE, {
    pair: shown?.pair ?? '',
    market: shown?.market ?? '',
  })
  const now = candles.at(-1)?.close ?? 0
  const issues = useDraftIssues(rule)
  const [catchOpen, setCatchOpen] = useState(false)

  const rules = useMemo<FlowRules>(
    () => ({
      scope: 'notifications',
      define: (type) => registry.getDefinition(type),
      isRoot: (step) => registry.getDefinition(step.type)?.category === 'event',
      isFixed: () => false,
      // A step that is wrong until somebody types a price is worth less than
      // one that is right about where the price is.
      startData: (type) =>
        type === 'price-alert' || type === 'price-condition'
          ? { direction: 'above', price: roundLevel(now, 'above') }
          : type === 'percent-change'
            ? { direction: 'either', percent: 2 }
            : undefined,
    }),
    [registry, now],
  )

  const palette = registry
    .getAllDefinitions()
    .filter(({ onlyFromChart }) => !onlyFromChart)
    .sort((a, b) => KINDS.indexOf(a.category) - KINDS.indexOf(b.category))
    .map((definition): PaletteItem => {
      const { type, category } = definition
      const look = stepLook(type, definition)
      return {
        type,
        label: stepTypeLabel(t, 'notifications', definition),
        icon: registry.getIconComponent(type) ?? look.icon,
        tone: look.tone,
        group: t(`notifications.builder.category.${category}`),
      }
    })

  if (!rule || !saved) return null
  const { steps, edges } = rule
  return (
    <ReactFlowProvider>
      <FlowEditorProvider
        id={rule.id}
        graph={{ steps, edges }}
        saved={saved}
        store={useNotificationStore.getState()}
        read={readDraft}
        rules={rules}
      >
        <section
          aria-label={rule.name}
          className={cn(PAGE_COLUMN_FLUSH, 'min-w-0 flex-1')}
        >
          <FlowCanvas
            nodeTypes={registry.getReactFlowStepTypes()}
            palette={palette}
            circles={
              new Set(
                findCycleEdgeIds(
                  steps.map(({ id }) => id),
                  edges,
                ),
              )
            }
          />
          <FlowCommitBar
            issues={issues}
            describe={(step) => alertStepSummary(t, step)}
            onCommit={() => commitFlow(t)}
          >
            <Button
              variant="ghost"
              size="lg"
              aria-expanded={catchOpen}
              className="@min-[1080px]/flow:hidden"
              onClick={() => setCatchOpen((open) => !open)}
            >
              <ChartNoAxesCombined />
              {t('notifications.write.howOften')}
            </Button>
          </FlowCommitBar>
        </section>
        <FlowCatch
          rule={rule}
          binding={shown}
          className={cn(
            PAGE_COLUMN_FLUSH,
            'w-[336px] shrink-0 @min-[1080px]/flow:flex @min-[1900px]/flow:w-[460px]',
            // No room next to the canvas: over it, above its bottom bar.
            catchOpen
              ? '@max-[1080px]/flow:absolute @max-[1080px]/flow:top-0 @max-[1080px]/flow:right-2.5 @max-[1080px]/flow:bottom-[66px] @max-[1080px]/flow:z-20 @max-[1080px]/flow:h-auto @max-[1080px]/flow:bg-float'
              : '@max-[1080px]/flow:hidden',
          )}
        />
      </FlowEditorProvider>
    </ReactFlowProvider>
  )
}

/** The draft as it is this instant. */
function readDraft() {
  const { draft } = useNotificationStore.getState()
  return draft && { steps: draft.currentSteps, edges: draft.currentEdges }
}
