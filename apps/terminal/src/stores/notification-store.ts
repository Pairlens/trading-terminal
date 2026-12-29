// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { create } from 'zustand'

import {
  DEFAULT_SIMPLE_ALERT_CHANNELS,
  PRICE_LEVEL_COOLDOWN_SECONDS,
  buildLineAlertGraph,
  buildSimpleAlertGraph,
  lineAlertName,
  readLineAlert,
  readSimpleAlert,
  simpleAlertCooldownSeconds,
  simpleAlertName,
} from '@pairlens/notification-engine/simple-alerts'

import type { LineTouchData } from '@pairlens/notification-engine/line-touch'
import type { SimpleAlertSpec } from '@pairlens/notification-engine/simple-alerts'
import type {
  NotificationBinding,
  NotificationEdgeDSL,
  NotificationRuleDSL,
  NotificationStepDSL,
} from '@pairlens/notification-engine/types'
import type { GraphDiff } from '@/lib/steps/graph-diff'
import { track } from '@/lib/analytics-events'
import { countDiff, diffGraph } from '@/lib/steps/graph-diff'
import { emitWrite, onHydrate } from '@/lib/sync/sync-channel'

// ── Storage Keys ─────────────────────────────────────────────────────

const RULES_KEY = 'pairlens:notification-rules'
const BINDINGS_KEY = 'pairlens:notification-bindings'
const DRAFT_KEY = 'pairlens:notification-draft'

// ── Draft State ──────────────────────────────────────────────────────

type NotificationDraft = {
  ruleId: string
  baseSnapshot: NotificationRuleDSL
  currentSteps: Array<NotificationStepDSL>
  currentEdges: Array<NotificationEdgeDSL>
}

// ── Diff Types ───────────────────────────────────────────────────────

export type NotificationDiff = GraphDiff<
  NotificationStepDSL,
  NotificationEdgeDSL
>

// ── Storage Helpers ──────────────────────────────────────────────────

function loadRules(): Array<NotificationRuleDSL> {
  try {
    const raw = localStorage.getItem(RULES_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed as Array<NotificationRuleDSL>
    }
  } catch {
    // Ignore corrupted data
  }
  return []
}

function saveRules(rules: Array<NotificationRuleDSL>) {
  try {
    localStorage.setItem(RULES_KEY, JSON.stringify(rules))
    emitWrite('notification-rules', rules)
  } catch {
    // Ignore quota errors — don't emit write if persist failed
  }
}

function loadBindings(): Array<NotificationBinding> {
  try {
    const raw = localStorage.getItem(BINDINGS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed as Array<NotificationBinding>
    }
  } catch {
    // Ignore corrupted data
  }
  return []
}

function saveBindings(bindings: Array<NotificationBinding>) {
  try {
    localStorage.setItem(BINDINGS_KEY, JSON.stringify(bindings))
    emitWrite('notification-bindings', bindings)
  } catch {
    // Ignore quota errors — don't emit write if persist failed
  }
}

function loadDraft(): NotificationDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (raw) {
      return JSON.parse(raw) as NotificationDraft
    }
  } catch {
    // Ignore corrupted data
  }
  return null
}

function saveDraft(draft: NotificationDraft | null) {
  try {
    if (draft) {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    } else {
      localStorage.removeItem(DRAFT_KEY)
    }
  } catch {
    // Ignore quota errors
  }
}

const draftDiff = (draft: NotificationDraft | null): NotificationDiff =>
  diffGraph(draft?.baseSnapshot ?? { steps: [], edges: [] }, {
    steps: draft?.currentSteps ?? [],
    edges: draft?.currentEdges ?? [],
  })

/**
 * The graph an edited alert becomes, on the steps it already has. A channel
 * somebody set up on the canvas (another Telegram chat, no sound) must not
 * lose that because the price changed.
 */
function editedAlertGraph(
  spec: SimpleAlertSpec,
  before: ReadonlyArray<NotificationStepDSL>,
) {
  const { steps, edges } = buildSimpleAlertGraph(spec)
  const channels = new Set(edges.map((edge) => edge.target))
  const ids = new Map<string, string>()
  const kept = steps.map((step) => {
    const old = before.find((one) => one.type === step.type)
    if (!old) return step
    ids.set(step.id, old.id)
    return channels.has(step.id) ? old : { ...old, data: step.data }
  })
  return {
    steps: kept,
    edges: edges.map((edge) => ({
      ...edge,
      source: ids.get(edge.source) ?? edge.source,
      target: ids.get(edge.target) ?? edge.target,
    })),
  }
}

/** Steps about a drawing that has just been changed, moved or renamed. */
function withLine(
  steps: Array<NotificationStepDSL>,
  line: LineTouchData,
): Array<NotificationStepDSL> {
  return steps.map((step) =>
    isAboutDrawing(step, line.drawingId)
      ? { ...step, data: { ...line } }
      : step,
  )
}

const isAboutDrawing = (step: NotificationStepDSL, drawingId: string) =>
  step.type === 'line-touch' && step.data.drawingId === drawingId

const watchesDrawing = (rule: NotificationRuleDSL, drawingId: string) =>
  rule.steps.some((step) => isAboutDrawing(step, drawingId))

/** Alerts that went with their drawing, to bring back when it comes back. */
export type RemovedAlerts = {
  rules: Array<NotificationRuleDSL>
  bindings: Array<NotificationBinding>
}

// ── Store ────────────────────────────────────────────────────────────

type NotificationStore = {
  rules: Array<NotificationRuleDSL>
  bindings: Array<NotificationBinding>
  loaded: boolean
  activeRuleId: string | null
  draft: NotificationDraft | null
  /**
   * Simple alerts the user has chosen to open on the canvas this session.
   *
   * Deliberately not persisted: it is a view preference, not a property of
   * the rule. A rule stops being simple the moment its graph stops matching
   * the canonical shape, and until then the form is the better editor —
   * remembering "show me the graph for this one" forever would quietly
   * hand a novice back the canvas they escaped.
   */
  advancedRuleIds: Array<string>
  openInBuilder: (ruleId: string) => void

  // Lifecycle
  load: () => void

  // Rule CRUD
  createRule: (name: string) => string
  /**
   * Create an armed simple alert bound to one pair — the whole of what the
   * New alert dialog, the chart's "alert here" and the copilot need.
   */
  createSimpleAlert: (input: {
    pair: string
    market: string
    spec: SimpleAlertSpec
  }) => string
  /**
   * Rewrite a simple alert's graph in place from an edited spec, and move it
   * to another pair or exchange when `on` says so.
   */
  updateSimpleAlert: (
    ruleId: string,
    spec: SimpleAlertSpec,
    on?: { pair: string; market: string },
  ) => void
  createPriceAlertRule: (input: {
    pair: string
    market: string
    price: number
    direction: 'above' | 'below'
  }) => string
  /** Tell me when the price comes to a line somebody drew. */
  createLineAlert: (input: {
    pair: string
    market: string
    line: LineTouchData
  }) => string
  /** The drawing was moved, or changed: whatever watches it goes along. */
  followLine: (line: LineTouchData) => void
  /**
   * The drawing is gone, and with it the alerts that were only about it. A flow
   * with more in it stays, and says on the canvas that its line is missing.
   */
  forgetLine: (drawingId: string) => RemovedAlerts
  bringBackAlerts: (removed: RemovedAlerts) => void
  deleteRule: (id: string) => void
  renameRule: (id: string, name: string) => void
  toggleRule: (id: string) => void
  selectRule: (id: string | null) => void
  /** Show a rule: an alert as its sentence, anything else on the canvas. */
  openRule: (id: string) => void
  /** A copy that watches the same pairs. Returns its id. */
  duplicateRule: (id: string) => string | null

  // Binding CRUD
  addBinding: (
    ruleId: string,
    pair: string,
    market: string,
    wallet?: string,
  ) => string
  removeBinding: (id: string) => void
  toggleBinding: (id: string) => void
  getBindingsForPair: (
    pair: string,
    market: string,
  ) => Array<NotificationBinding>
  getBindingsForRule: (ruleId: string) => Array<NotificationBinding>

  // Draft management
  startEditing: (ruleId: string) => void
  hasPendingDraft: () => boolean
  resumeDraft: () => void
  addStep: (step: NotificationStepDSL) => void
  removeStep: (stepId: string) => void
  updateStepPosition: (
    stepId: string,
    position: { x: number; y: number },
  ) => void
  updateStepData: (stepId: string, data: Record<string, unknown>) => void
  addEdge: (edge: NotificationEdgeDSL) => void
  removeEdge: (edgeId: string) => void
  /** The whole graph at once: undo, redo, discard, tidy up. */
  replaceGraph: (
    steps: Array<NotificationStepDSL>,
    edges: Array<NotificationEdgeDSL>,
  ) => void

  // Railway-style commit/discard
  commitDraft: () => void
  discardDraft: () => void
  /** How many things are different from the saved one. */
  pendingCount: () => number
  hasPendingChanges: () => boolean
  getPendingDiff: () => NotificationDiff
}

export const useNotificationStore = create<NotificationStore>((set, get) => ({
  rules: [],
  bindings: [],
  loaded: false,
  activeRuleId: null,
  draft: null,
  advancedRuleIds: [],

  openInBuilder(ruleId: string) {
    const { advancedRuleIds } = get()
    if (advancedRuleIds.includes(ruleId)) return
    set({ advancedRuleIds: [...advancedRuleIds, ruleId] })
  },

  load() {
    if (get().loaded) return
    const rules = loadRules()
    const bindings = loadBindings()
    // Only work that was not saved is worth coming back to.
    const kept = loadDraft()
    const draft =
      kept &&
      rules.some((rule) => rule.id === kept.ruleId) &&
      countDiff(draftDiff(kept)) > 0
        ? kept
        : null
    set({
      rules,
      bindings,
      loaded: true,
      draft,
      activeRuleId: draft?.ruleId ?? null,
    })
  },

  createRule(name: string) {
    const id = crypto.randomUUID()
    const now = Date.now()
    const rule: NotificationRuleDSL = {
      version: 1,
      id,
      name,
      steps: [],
      edges: [],
      createdAt: now,
      updatedAt: now,
    }
    const next = [...get().rules, rule]
    set({ rules: next })
    saveRules(next)
    track('alert_created', { kind: 'custom' })
    return id
  },

  createSimpleAlert({ pair, market, spec }) {
    const now = Date.now()
    const ruleId = crypto.randomUUID()
    const { steps, edges } = buildSimpleAlertGraph(spec)
    const rule: NotificationRuleDSL = {
      version: 1,
      id: ruleId,
      name: simpleAlertName(spec, pair),
      steps,
      edges,
      cooldown: simpleAlertCooldownSeconds(spec),
      createdAt: now,
      updatedAt: now,
    }
    // Armed on creation. A simple alert that needed a second "bind it to a
    // pair" step would be exactly the chore this path exists to remove.
    const binding: NotificationBinding = {
      id: crypto.randomUUID(),
      ruleId,
      pair,
      market,
      enabled: true,
      createdAt: now,
    }
    const nextRules = [...get().rules, rule]
    const nextBindings = [...get().bindings, binding]
    set({ rules: nextRules, bindings: nextBindings })
    saveRules(nextRules)
    saveBindings(nextBindings)
    track('alert_created', { kind: spec.kind })
    return ruleId
  },

  updateSimpleAlert(ruleId, spec, on) {
    const { rules, bindings, draft } = get()
    const rule = rules.find((r) => r.id === ruleId)
    if (!rule) return

    // Follow the name only while it is still the generated one. Someone who
    // renamed "BTC-USDT ≥ 100,000" to "take profit" means it.
    const previous = readSimpleAlert(rule)
    const binding = bindings.find((b) => b.ruleId === ruleId)
    const pair = binding?.pair ?? ''
    const isGeneratedName =
      previous !== null && rule.name === simpleAlertName(previous, pair)

    if (
      binding &&
      on &&
      (on.pair !== binding.pair || on.market !== binding.market)
    ) {
      const moved = bindings
        // It may already watch the place it moves to.
        .filter(
          (b) =>
            b.id === binding.id ||
            b.ruleId !== ruleId ||
            b.pair !== on.pair ||
            b.market !== on.market,
        )
        .map((b) => (b.id === binding.id ? { ...b, ...on } : b))
      set({ bindings: moved })
      saveBindings(moved)
    }

    const updated: NotificationRuleDSL = {
      ...rule,
      ...editedAlertGraph(spec, rule.steps),
      name: isGeneratedName
        ? simpleAlertName(spec, on?.pair ?? pair)
        : rule.name,
      cooldown: simpleAlertCooldownSeconds(spec),
      updatedAt: Date.now(),
    }
    const next = rules.map((r) => (r.id === ruleId ? updated : r))
    set({ rules: next })
    saveRules(next)

    // A draft opened on this rule holds the pre-edit graph; leaving it would
    // let a later Commit in the builder restore the steps we just replaced.
    if (draft?.ruleId === ruleId) {
      const freshDraft: NotificationDraft = {
        ruleId,
        baseSnapshot: structuredClone(updated),
        currentSteps: structuredClone(updated.steps),
        currentEdges: structuredClone(updated.edges),
      }
      set({ draft: freshDraft })
      saveDraft(freshDraft)
    }
  },

  createPriceAlertRule({ pair, market, price, direction }) {
    return get().createSimpleAlert({
      pair,
      market,
      spec: {
        kind: 'price-level',
        direction,
        price: Number(price.toPrecision(8)),
        channels: DEFAULT_SIMPLE_ALERT_CHANNELS,
      },
    })
  },

  createLineAlert({ pair, market, line }) {
    const now = Date.now()
    const id = crypto.randomUUID()
    get().bringBackAlerts({
      rules: [
        {
          version: 1,
          id,
          name: lineAlertName(line, pair),
          ...buildLineAlertGraph(line, DEFAULT_SIMPLE_ALERT_CHANNELS),
          cooldown: PRICE_LEVEL_COOLDOWN_SECONDS,
          createdAt: now,
          updatedAt: now,
        },
      ],
      bindings: [
        {
          id: crypto.randomUUID(),
          ruleId: id,
          pair,
          market,
          enabled: true,
          createdAt: now,
        },
      ],
    })
    track('alert_created', { kind: 'line-touch' })
    return id
  },

  followLine(line) {
    const { rules, bindings, draft } = get()
    const { drawingId } = line
    if (!rules.some((rule) => watchesDrawing(rule, drawingId))) return
    const next = rules.map((rule) => {
      if (!watchesDrawing(rule, drawingId)) return rule
      const before = readLineAlert(rule)
      const pair = bindings.find((b) => b.ruleId === rule.id)?.pair ?? ''
      return {
        ...rule,
        steps: withLine(rule.steps, line),
        name:
          before && rule.name === lineAlertName(before, pair)
            ? lineAlertName(line, pair)
            : rule.name,
        updatedAt: Date.now(),
      }
    })
    set({ rules: next })
    saveRules(next)
    if (draft && watchesDrawing(draft.baseSnapshot, drawingId)) {
      const { baseSnapshot, currentSteps } = draft
      const updated: NotificationDraft = {
        ...draft,
        baseSnapshot: {
          ...baseSnapshot,
          steps: withLine(baseSnapshot.steps, line),
        },
        currentSteps: withLine(currentSteps, line),
      }
      set({ draft: updated })
      saveDraft(updated)
    }
  },

  forgetLine(drawingId) {
    const { rules, bindings, followLine, deleteRule } = get()
    const about = rules.filter((rule) => watchesDrawing(rule, drawingId))
    const gone = about.filter((rule) => readLineAlert(rule) !== null)
    const ids = new Set(gone.map(({ id }) => id))
    for (const { id } of gone) deleteRule(id)
    if (about.length > gone.length) {
      followLine({ drawingId, drawing: 'line', lines: [] })
    }
    return {
      rules: gone,
      bindings: bindings.filter(({ ruleId }) => ids.has(ruleId)),
    }
  },

  bringBackAlerts(removed) {
    if (removed.rules.length === 0) return
    const { rules, bindings } = get()
    // Another device may have brought them back already.
    const nextRules = [
      ...rules,
      ...removed.rules.filter(({ id }) => !rules.some((r) => r.id === id)),
    ]
    const nextBindings = [
      ...bindings,
      ...removed.bindings.filter(
        ({ id }) => !bindings.some((b) => b.id === id),
      ),
    ]
    set({ rules: nextRules, bindings: nextBindings })
    saveRules(nextRules)
    saveBindings(nextBindings)
  },

  deleteRule(id: string) {
    const state = get()
    const next = state.rules.filter((r) => r.id !== id)
    const nextBindings = state.bindings.filter((b) => b.ruleId !== id)
    const updates: Partial<NotificationStore> = {
      rules: next,
      bindings: nextBindings,
    }

    // Clear draft if it belongs to the deleted rule
    if (state.draft?.ruleId === id) {
      updates.draft = null
      saveDraft(null)
    }
    if (state.activeRuleId === id) {
      updates.activeRuleId = null
    }

    set(updates)
    saveRules(next)
    saveBindings(nextBindings)
  },

  renameRule(id: string, name: string) {
    const { rules, draft } = get()
    const next = rules.map((r) =>
      r.id === id ? { ...r, name, updatedAt: Date.now() } : r,
    )
    set({ rules: next })
    saveRules(next)
    // Also update the draft's base snapshot if editing this rule
    if (draft?.ruleId === id) {
      const updated = {
        ...draft,
        baseSnapshot: { ...draft.baseSnapshot, name },
      }
      set({ draft: updated })
      saveDraft(updated)
    }
  },

  toggleRule(id: string) {
    const next = get().rules.map((r) =>
      r.id === id
        ? { ...r, enabled: r.enabled === false, updatedAt: Date.now() }
        : r,
    )
    set({ rules: next })
    saveRules(next)
  },

  selectRule(id: string | null) {
    set({ activeRuleId: id })
  },

  openRule(id: string) {
    const { rules, draft, advancedRuleIds, startEditing } = get()
    const rule = rules.find((r) => r.id === id)
    if (!rule) return
    if (readSimpleAlert(rule) && !advancedRuleIds.includes(id)) {
      set({ activeRuleId: id, draft: null })
      saveDraft(null)
    } else if (draft?.ruleId === id) set({ activeRuleId: id })
    else startEditing(id)
  },

  duplicateRule(id: string) {
    const { rules, bindings } = get()
    const source = rules.find((r) => r.id === id)
    if (!source) return null

    const now = Date.now()
    const newId = crypto.randomUUID()
    // Re-map step IDs so the clone is fully independent
    const stepIdMap = new Map<string, string>()
    const clonedSteps = source.steps.map((s) => {
      const sid = crypto.randomUUID()
      stepIdMap.set(s.id, sid)
      return { ...structuredClone(s), id: sid }
    })
    const clonedEdges = source.edges.map((e) => ({
      ...structuredClone(e),
      id: crypto.randomUUID(),
      source: stepIdMap.get(e.source) ?? e.source,
      target: stepIdMap.get(e.target) ?? e.target,
    }))
    // An alert named after what it waits for keeps doing that: the copy is
    // there to be changed, and its name changes with it.
    const watched = bindings.filter((b) => b.ruleId === id)
    const spec = readSimpleAlert(source)
    const generated =
      spec !== null &&
      source.name === simpleAlertName(spec, watched.at(0)?.pair ?? '')
    const clone: NotificationRuleDSL = {
      // The cooldown and the switch are part of what it is.
      ...source,
      id: newId,
      name: generated ? source.name : `${source.name} (copy)`,
      steps: clonedSteps,
      edges: clonedEdges,
      createdAt: now,
      updatedAt: now,
    }
    const nextRules = [...rules, clone]
    const nextBindings = [
      ...bindings,
      ...watched.map((b) => ({
        ...b,
        id: crypto.randomUUID(),
        ruleId: newId,
        createdAt: now,
      })),
    ]
    set({ rules: nextRules, bindings: nextBindings })
    saveRules(nextRules)
    saveBindings(nextBindings)
    return newId
  },

  // ── Binding CRUD ────────────────────────────────────────────────────

  addBinding(ruleId: string, pair: string, market: string, wallet?: string) {
    const id = crypto.randomUUID()
    const binding: NotificationBinding = {
      id,
      ruleId,
      pair,
      market,
      wallet,
      enabled: true,
      createdAt: Date.now(),
    }
    const next = [...get().bindings, binding]
    set({ bindings: next })
    saveBindings(next)
    return id
  },

  removeBinding(id: string) {
    const next = get().bindings.filter((b) => b.id !== id)
    set({ bindings: next })
    saveBindings(next)
  },

  toggleBinding(id: string) {
    const next = get().bindings.map((b) =>
      b.id === id ? { ...b, enabled: !b.enabled } : b,
    )
    set({ bindings: next })
    saveBindings(next)
  },

  getBindingsForPair(pair: string, market: string) {
    return get().bindings.filter((b) => b.pair === pair && b.market === market)
  },

  getBindingsForRule(ruleId: string) {
    return get().bindings.filter((b) => b.ruleId === ruleId)
  },

  startEditing(ruleId: string) {
    const rule = get().rules.find((r) => r.id === ruleId)
    if (!rule) return

    const draft: NotificationDraft = {
      ruleId,
      baseSnapshot: structuredClone(rule),
      currentSteps: structuredClone(rule.steps),
      currentEdges: structuredClone(rule.edges),
    }
    set({ draft, activeRuleId: ruleId })
    saveDraft(draft)
  },

  hasPendingDraft() {
    return loadDraft() !== null
  },

  resumeDraft() {
    const draft = loadDraft()
    if (draft) {
      set({ draft, activeRuleId: draft.ruleId })
    }
  },

  addStep(step: NotificationStepDSL) {
    const { draft } = get()
    if (!draft) return

    const updated: NotificationDraft = {
      ...draft,
      currentSteps: [...draft.currentSteps, step],
    }
    set({ draft: updated })
    saveDraft(updated)
  },

  removeStep(stepId: string) {
    const { draft } = get()
    if (!draft) return

    const updated: NotificationDraft = {
      ...draft,
      currentSteps: draft.currentSteps.filter((n) => n.id !== stepId),
      // Also remove connected edges
      currentEdges: draft.currentEdges.filter(
        (e) => e.source !== stepId && e.target !== stepId,
      ),
    }
    set({ draft: updated })
    saveDraft(updated)
  },

  updateStepPosition(stepId: string, position: { x: number; y: number }) {
    const { draft } = get()
    if (!draft) return

    const updated: NotificationDraft = {
      ...draft,
      currentSteps: draft.currentSteps.map((n) =>
        n.id === stepId ? { ...n, position } : n,
      ),
    }
    set({ draft: updated })
    saveDraft(updated)
  },

  updateStepData(stepId: string, data: Record<string, unknown>) {
    const { draft } = get()
    if (!draft) return

    const updated: NotificationDraft = {
      ...draft,
      currentSteps: draft.currentSteps.map((n) =>
        n.id === stepId ? { ...n, data: { ...n.data, ...data } } : n,
      ),
    }
    set({ draft: updated })
    saveDraft(updated)
  },

  addEdge(edge: NotificationEdgeDSL) {
    const { draft } = get()
    if (!draft) return

    // Prevent duplicate edges (by ID or by same source+target pair)
    if (draft.currentEdges.some((e) => e.id === edge.id)) return
    if (
      draft.currentEdges.some(
        (e) =>
          e.source === edge.source &&
          e.target === edge.target &&
          (e.sourceHandle ?? null) === (edge.sourceHandle ?? null),
      )
    )
      return

    const updated: NotificationDraft = {
      ...draft,
      currentEdges: [...draft.currentEdges, edge],
    }
    set({ draft: updated })
    saveDraft(updated)
  },

  removeEdge(edgeId: string) {
    const { draft } = get()
    if (!draft) return

    const updated: NotificationDraft = {
      ...draft,
      currentEdges: draft.currentEdges.filter((e) => e.id !== edgeId),
    }
    set({ draft: updated })
    saveDraft(updated)
  },

  replaceGraph(
    steps: Array<NotificationStepDSL>,
    edges: Array<NotificationEdgeDSL>,
  ) {
    const { draft } = get()
    if (!draft) return

    const updated: NotificationDraft = {
      ...draft,
      currentSteps: steps,
      currentEdges: edges,
    }
    set({ draft: updated })
    saveDraft(updated)
  },

  commitDraft() {
    const { draft, rules } = get()
    if (!draft) return

    const now = Date.now()
    // Use the live rule (not stale snapshot) so that rename
    // changes made during editing are preserved
    const liveRule = rules.find((r) => r.id === draft.ruleId)
    const committed: NotificationRuleDSL = {
      ...(liveRule ?? draft.baseSnapshot),
      steps: draft.currentSteps,
      edges: draft.currentEdges,
      updatedAt: now,
    }

    const next = rules.map((r) => (r.id === committed.id ? committed : r))

    // Re-enter editing with the committed state as the new base snapshot
    // so the user stays on the same rule instead of being kicked out
    const freshDraft: NotificationDraft = {
      ruleId: committed.id,
      baseSnapshot: structuredClone(committed),
      currentSteps: structuredClone(committed.steps),
      currentEdges: structuredClone(committed.edges),
    }

    set({ rules: next, draft: freshDraft })
    saveRules(next)
    saveDraft(freshDraft)
  },

  discardDraft() {
    set({ draft: null, activeRuleId: null })
    saveDraft(null)
  },

  pendingCount() {
    return countDiff(get().getPendingDiff())
  },

  hasPendingChanges() {
    return get().pendingCount() > 0
  },

  getPendingDiff(): NotificationDiff {
    return draftDiff(get().draft)
  },
}))

// Cross-window hydration: rules/bindings edited in a sibling window must
// reach this window's store — the leader window evaluates notifications for
// the whole app, so it has to see rules created anywhere. Drafts stay
// window-local (they're in-progress editor state).
onHydrate((key, value) => {
  if (!Array.isArray(value)) return
  if (key === 'notification-rules') {
    useNotificationStore.setState({
      rules: value as Array<NotificationRuleDSL>,
    })
  } else if (key === 'notification-bindings') {
    useNotificationStore.setState({
      bindings: value as Array<NotificationBinding>,
    })
  }
})
