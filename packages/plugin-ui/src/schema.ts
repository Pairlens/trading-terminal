// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The remote UI contract: which elements a sandboxed plugin may ask the
 * terminal to draw, which props each one takes, and how every value is
 * checked on the way in.
 *
 * This file is the security boundary for plugin UI. The plugin renders inside
 * its sandbox worker; the terminal receives a stream of Remote DOM mutation
 * records and draws them with its own components. Anything that is not an
 * element listed here, or a prop that does not pass its check, never reaches
 * React. The checks below run on the HOST, over data the plugin controls, so
 * they are written to assume hostile input: plain objects are rebuilt key by
 * key, strings are capped, numbers must be finite, URLs must be https.
 *
 * It is deliberately dependency-free so the terminal, the registry validator
 * and the worker runtime all read the same table.
 */

/** Bumped when the wire format between runtime and host changes shape. */
export const REMOTE_UI_PROTOCOL_VERSION = 1

// ── Remote DOM wire constants ───────────────────────────────────────
//
// Mirrored from @remote-dom/core/source/constants.ts so the host never has to
// import Remote DOM at all. `__tests__/wire-constants.test.ts` pins them to
// the installed package, so a Remote DOM upgrade that renumbers them fails a
// test instead of silently desynchronising the two sides.

export const NODE_TYPE_ELEMENT = 1
export const NODE_TYPE_TEXT = 3
export const NODE_TYPE_COMMENT = 8

export const MUTATION_TYPE_INSERT_CHILD = 0
export const MUTATION_TYPE_REMOVE_CHILD = 1
export const MUTATION_TYPE_UPDATE_TEXT = 2
export const MUTATION_TYPE_UPDATE_PROPERTY = 3

export const UPDATE_PROPERTY_TYPE_PROPERTY = 1

export const ROOT_ID = '~'

/**
 * Functions cannot cross postMessage, so the runtime replaces every callback
 * prop with `{ [CALLBACK_MARKER]: id }` and the host turns it back into a stub
 * that posts `ui-invoke` with that id. The host never runs plugin code.
 */
export const CALLBACK_MARKER = '__plCallback'

// ── Budgets ─────────────────────────────────────────────────────────

/**
 * Per-panel budgets, enforced by the host. A plugin that exceeds one is
 * stopped with a message in its pane rather than allowed to degrade the board.
 */
export const REMOTE_UI_LIMITS = {
  /** Elements plus text nodes alive in one panel. */
  maxNodes: 2000,
  /** Nesting depth of the element tree. */
  maxDepth: 32,
  /** Characters in one text node. Longer text is cut, not rejected. */
  maxTextLength: 4000,
  /** Serialized size of one batch of mutations. */
  maxCommitBytes: 256 * 1024,
  /** Sustained batches per second (token bucket refill rate). */
  commitsPerSecond: 30,
  /** Batches allowed in a burst before the refill rate applies. */
  commitBurst: 60,
  /** How often the host pings a worker that has a mounted panel. */
  heartbeatIntervalMs: 5000,
  /** A ping unanswered for this long marks the panel unresponsive. */
  heartbeatTimeoutMs: 5000,
  /** Intents (open a pair, open a link) need a user action this recent. */
  intentGestureWindowMs: 1500,
  /** Intents allowed per panel per minute. */
  maxIntentsPerMinute: 10,
  /** Callback arguments sent back to the plugin, serialized. */
  maxCallbackArgBytes: 4096,
  /**
   * Compressed (Brotli, quality 11) size cap for a community plugin that
   * contributes remote panels. The runtime itself is about 23 KB of that.
   */
  maxBundleBrotliBytes: 64 * 1024,
} as const

// ── Prop specs ──────────────────────────────────────────────────────

export type PropSpec =
  | { kind: 'enum'; values: ReadonlyArray<string> }
  | { kind: 'string'; max: number }
  | { kind: 'number'; min?: number; max?: number; integer?: boolean }
  | { kind: 'boolean' }
  /** A string or a finite number, shown as text. */
  | { kind: 'scalar'; max: number }
  | { kind: 'callback' }
  | { kind: 'https-url' }
  | { kind: 'pair-key' }
  /** `[{ t: string | number, v: number | null }]` for charts. */
  | { kind: 'points'; max: number }
  /** `(number | null)[]` for sparklines. */
  | { kind: 'numbers'; max: number }
  /** `[{ value, label }]` for selects and segmented controls. */
  | { kind: 'options'; max: number }
  /** `[{ key, label, align?, format? }]` for tables. */
  | { kind: 'columns'; max: number }
  /** `[{ [columnKey]: string | number | boolean | null }]` for tables. */
  | { kind: 'rows'; max: number; maxKeys: number }
  /** `[{ label, value, tone? }]` for key/value lists. */
  | { kind: 'items'; max: number }

export const TONES = [
  'default',
  'muted',
  'positive',
  'negative',
  'warning',
  'accent',
] as const
export const GAPS = ['none', 'xs', 'sm', 'md', 'lg'] as const

const tone: PropSpec = { kind: 'enum', values: TONES }
const gap: PropSpec = { kind: 'enum', values: GAPS }
const bool: PropSpec = { kind: 'boolean' }
const callback: PropSpec = { kind: 'callback' }
const str = (max: number): PropSpec => ({ kind: 'string', max })

export type ElementSpec = {
  /** Whether the element renders child nodes (elements and text). */
  children: boolean
  props: Readonly<Record<string, PropSpec>>
}

/**
 * Every element a plugin can draw. Names are what the worker runtime creates;
 * the terminal maps each one to its own component. Callback props are named
 * `handle*` on the wire because Preact treats any `on*` prop on an element as
 * a DOM event listener; the author-facing components keep `onPress` and
 * friends and rename them.
 */
export const REMOTE_ELEMENTS = {
  'pl-stack': {
    children: true,
    props: {
      direction: { kind: 'enum', values: ['column', 'row'] },
      gap,
      align: {
        kind: 'enum',
        values: ['stretch', 'start', 'center', 'end', 'baseline'],
      },
      justify: {
        kind: 'enum',
        values: ['start', 'center', 'end', 'between'],
      },
      wrap: bool,
      grow: bool,
    },
  },
  'pl-grid': {
    children: true,
    props: {
      columns: { kind: 'number', min: 1, max: 6, integer: true },
      gap,
    },
  },
  'pl-separator': { children: false, props: {} },
  'pl-text': {
    children: true,
    props: {
      variant: {
        kind: 'enum',
        values: ['body', 'muted', 'mono', 'numeric', 'caption'],
      },
      tone,
      weight: { kind: 'enum', values: ['regular', 'medium', 'semibold'] },
      size: { kind: 'enum', values: ['xs', 'sm', 'md', 'lg'] },
      align: { kind: 'enum', values: ['start', 'center', 'end'] },
      truncate: bool,
    },
  },
  'pl-section-header': { children: true, props: {} },
  'pl-footnote': { children: true, props: {} },
  'pl-header-metric': { children: true, props: {} },
  'pl-stat': {
    children: false,
    props: {
      label: str(80),
      value: { kind: 'scalar', max: 40 },
      change: str(40),
      tone,
      hint: str(160),
    },
  },
  'pl-badge': { children: true, props: { tone } },
  'pl-progress': {
    children: false,
    props: {
      value: { kind: 'number', min: 0, max: 100 },
      tone,
      label: str(80),
    },
  },
  'pl-key-values': {
    children: false,
    props: { items: { kind: 'items', max: 50 } },
  },
  'pl-table': {
    children: false,
    props: {
      columns: { kind: 'columns', max: 12 },
      rows: { kind: 'rows', max: 500, maxKeys: 24 },
      rowKey: str(32),
      emptyText: str(160),
      handleRowPress: callback,
    },
  },
  'pl-chart': {
    children: false,
    props: {
      kind: { kind: 'enum', values: ['bars', 'line', 'area'] },
      points: { kind: 'points', max: 1000 },
      tone,
      height: { kind: 'enum', values: ['sm', 'md', 'lg'] },
      label: str(80),
    },
  },
  'pl-sparkline': {
    children: false,
    props: { values: { kind: 'numbers', max: 500 }, tone },
  },
  'pl-button': {
    children: true,
    props: {
      variant: {
        kind: 'enum',
        values: ['default', 'secondary', 'outline', 'ghost'],
      },
      size: { kind: 'enum', values: ['xs', 'sm'] },
      disabled: bool,
      handlePress: callback,
    },
  },
  'pl-segmented': {
    children: false,
    props: {
      options: { kind: 'options', max: 8 },
      value: str(64),
      handleChange: callback,
    },
  },
  'pl-select': {
    children: false,
    props: {
      options: { kind: 'options', max: 100 },
      value: str(64),
      placeholder: str(80),
      handleChange: callback,
    },
  },
  'pl-switch': {
    children: false,
    props: {
      checked: bool,
      label: str(80),
      disabled: bool,
      handleChange: callback,
    },
  },
  'pl-text-field': {
    children: false,
    props: {
      value: str(200),
      placeholder: str(80),
      label: str(80),
      maxLength: { kind: 'number', min: 1, max: 200, integer: true },
      handleChange: callback,
      handleSubmit: callback,
    },
  },
  'pl-empty': {
    children: false,
    props: { title: str(80), description: str(240) },
  },
  'pl-error': {
    children: false,
    props: { message: str(240), handleRetry: callback },
  },
  'pl-skeleton': {
    children: false,
    props: { rows: { kind: 'number', min: 1, max: 10, integer: true } },
  },
  'pl-spinner': { children: false, props: {} },
  'pl-link': { children: true, props: { href: { kind: 'https-url' } } },
  'pl-pair-link': { children: true, props: { pair: { kind: 'pair-key' } } },
} as const satisfies Record<string, ElementSpec>

export type RemoteElementName = keyof typeof REMOTE_ELEMENTS

export function isRemoteElementName(name: unknown): name is RemoteElementName {
  return (
    typeof name === 'string' &&
    Object.prototype.hasOwnProperty.call(REMOTE_ELEMENTS, name)
  )
}

export function elementSpec(name: RemoteElementName): ElementSpec {
  return REMOTE_ELEMENTS[name]
}

// ── Value checks ────────────────────────────────────────────────────

export type CallbackRef = { callbackId: string }

export type PropCheck =
  | { ok: true; value: unknown }
  | { ok: false; reason: string }

const KEY_PATTERN = /^[A-Za-z0-9_]{1,32}$/
const CALLBACK_ID_PATTERN = /^[A-Za-z0-9:._-]{1,64}$/
const PAIR_KEY_PATTERN = /^[A-Za-z0-9._:/-]{1,128}$/

/** A pair key as the terminal writes them; never a path. */
function isPairKey(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    PAIR_KEY_PATTERN.test(value) &&
    !value.startsWith('/') &&
    !value.includes('..')
  )
}

const ok = (value: unknown): PropCheck => ({ ok: true, value })
const fail = (reason: string): PropCheck => ({ ok: false, reason })

/** A record that came through structured clone: no prototype tricks. */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function cutString(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value
}

function readString(value: unknown, max: number): string | null {
  return typeof value === 'string' ? cutString(value, max) : null
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function readArray(value: unknown, max: number): Array<unknown> | null {
  if (!Array.isArray(value)) return null
  return value.length > max ? value.slice(0, max) : value
}

function readTone(value: unknown): (typeof TONES)[number] | undefined {
  return typeof value === 'string' &&
    (TONES as ReadonlyArray<string>).includes(value)
    ? (value as (typeof TONES)[number])
    : undefined
}

/** Parse an https URL without credentials; returns the normalized href. */
export function readHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  if (url.username || url.password) return null
  return url.href
}

/**
 * Check one prop value against its spec. Returns a freshly built value: never
 * the object the plugin sent, so nothing it attached (getters, odd keys,
 * framework-looking shapes) survives. `undefined` and `null` always pass and
 * mean "unset".
 */
export function checkProp(spec: PropSpec, value: unknown): PropCheck {
  if (value === undefined || value === null) return ok(undefined)

  switch (spec.kind) {
    case 'enum':
      return typeof value === 'string' && spec.values.includes(value)
        ? ok(value)
        : fail(`expected one of ${spec.values.join(', ')}`)

    case 'string': {
      const s = readString(value, spec.max)
      return s === null ? fail('expected a string') : ok(s)
    }

    case 'number': {
      if (!isFiniteNumber(value)) return fail('expected a finite number')
      if (spec.integer && !Number.isInteger(value)) {
        return fail('expected an integer')
      }
      let n = value
      if (spec.min !== undefined && n < spec.min) n = spec.min
      if (spec.max !== undefined && n > spec.max) n = spec.max
      return ok(n)
    }

    case 'boolean':
      return typeof value === 'boolean' ? ok(value) : fail('expected a boolean')

    case 'scalar': {
      if (isFiniteNumber(value)) return ok(value)
      const s = readString(value, spec.max)
      return s === null ? fail('expected a string or number') : ok(s)
    }

    case 'callback': {
      if (!isPlainRecord(value)) return fail('expected a callback')
      const id = value[CALLBACK_MARKER]
      return typeof id === 'string' && CALLBACK_ID_PATTERN.test(id)
        ? ok({ callbackId: id } satisfies CallbackRef)
        : fail('expected a callback')
    }

    case 'https-url': {
      const href = readHttpsUrl(value)
      return href === null ? fail('expected an https URL') : ok(href)
    }

    case 'pair-key':
      return isPairKey(value) ? ok(value) : fail('expected a pair key')

    case 'points': {
      const list = readArray(value, spec.max)
      if (!list) return fail('expected an array of points')
      const points: Array<{ t: string | number; v: number | null }> = []
      for (const raw of list) {
        if (!isPlainRecord(raw)) continue
        const t = isFiniteNumber(raw['t']) ? raw['t'] : readString(raw['t'], 32)
        if (t === null) continue
        const v = isFiniteNumber(raw['v']) ? raw['v'] : null
        points.push({ t, v })
      }
      return ok(points)
    }

    case 'numbers': {
      const list = readArray(value, spec.max)
      if (!list) return fail('expected an array of numbers')
      return ok(list.map((n) => (isFiniteNumber(n) ? n : null)))
    }

    case 'options': {
      const list = readArray(value, spec.max)
      if (!list) return fail('expected an array of options')
      const options: Array<{ value: string; label: string }> = []
      for (const raw of list) {
        if (!isPlainRecord(raw)) continue
        const v = readString(raw['value'], 64)
        if (v === null) continue
        options.push({ value: v, label: readString(raw['label'], 80) ?? v })
      }
      return ok(options)
    }

    case 'columns': {
      const list = readArray(value, spec.max)
      if (!list) return fail('expected an array of columns')
      const columns: Array<{
        key: string
        label: string
        align: 'start' | 'center' | 'end'
        format: 'text' | 'number' | 'mono'
      }> = []
      for (const raw of list) {
        if (!isPlainRecord(raw)) continue
        const key = raw['key']
        if (typeof key !== 'string' || !KEY_PATTERN.test(key)) continue
        const align = raw['align']
        const format = raw['format']
        columns.push({
          key,
          label: readString(raw['label'], 40) ?? key,
          align: align === 'center' || align === 'end' ? align : 'start',
          format: format === 'number' || format === 'mono' ? format : 'text',
        })
      }
      return ok(columns)
    }

    case 'rows': {
      const list = readArray(value, spec.max)
      if (!list) return fail('expected an array of rows')
      const rows: Array<Record<string, string | number | boolean | null>> = []
      for (const raw of list) {
        if (!isPlainRecord(raw)) continue
        const row: Record<string, string | number | boolean | null> =
          Object.create(null) as Record<
            string,
            string | number | boolean | null
          >
        let keys = 0
        for (const key of Object.keys(raw)) {
          if (keys >= spec.maxKeys) break
          if (!KEY_PATTERN.test(key)) continue
          const cell = raw[key]
          if (isFiniteNumber(cell) || typeof cell === 'boolean') {
            row[key] = cell
          } else if (typeof cell === 'string') {
            row[key] = cutString(cell, 200)
          } else {
            row[key] = null
          }
          keys++
        }
        rows.push(row)
      }
      return ok(rows)
    }

    case 'items': {
      const list = readArray(value, spec.max)
      if (!list) return fail('expected an array of items')
      const items: Array<{
        label: string
        value: string | number
        tone: (typeof TONES)[number] | undefined
      }> = []
      for (const raw of list) {
        if (!isPlainRecord(raw)) continue
        const label = readString(raw['label'], 80)
        if (label === null) continue
        const itemValue = isFiniteNumber(raw['value'])
          ? raw['value']
          : (readString(raw['value'], 80) ?? '')
        items.push({ label, value: itemValue, tone: readTone(raw['tone']) })
      }
      return ok(items)
    }
  }
}

// ── Messages between runtime and host ───────────────────────────────

/** What the host tells a mounted panel about where it is drawn. */
export type RemotePanelPair = {
  /** The terminal's pair key, e.g. `BTC-USDT`. */
  key: string
  base: string
  quote: string
  /** The venue the pane is reading from, e.g. `okx`. */
  venue: string
}

export type RemotePanelContext = {
  /**
   * The pair this pane follows. Only sent to panels that declare
   * `requires: ['workspace:active-pair']`, which is what the install
   * warning discloses; null otherwise or when no pair is selected.
   */
  pair: RemotePanelPair | null
  theme: 'light' | 'dark'
  locale: string
  /** The plugin's own config values, as the user saved them. */
  config: Record<string, unknown>
}

/** Actions a panel can ask the terminal to take after a user action. */
export type RemoteIntent =
  | { type: 'open-pair'; pair: string }
  | { type: 'open-url'; url: string }
  | {
      type: 'notify'
      message: string
      tone?: 'default' | 'positive' | 'negative'
    }

/** Runtime → host, one per `send()` call. */
export type RemotePanelMessage =
  | { kind: 'mutate'; records: Array<unknown> }
  | { kind: 'intent'; intent: RemoteIntent }
  | { kind: 'error'; message: string }

/** What the runtime hands the sandbox worker for one mounted panel. */
export type RemoteMountedPanel = {
  setContext: (context: RemotePanelContext) => void
  invoke: (callbackId: string, args: Array<unknown>) => void
  unmount: () => void
}

/**
 * The object a plugin exposes as `ui` on the instance `createPlugin` returns.
 * The sandbox worker checks `protocol` before calling anything on it.
 */
export type RemotePanelsRuntime = {
  protocol: typeof REMOTE_UI_PROTOCOL_VERSION
  panels: ReadonlyArray<string>
  mount: (
    panelId: string,
    host: {
      context: RemotePanelContext
      send: (message: RemotePanelMessage) => void
    },
  ) => RemoteMountedPanel
}

/** Parse an intent the plugin sent; null when it is malformed. */
export function checkIntent(value: unknown): RemoteIntent | null {
  if (!isPlainRecord(value)) return null
  switch (value['type']) {
    case 'open-pair': {
      const pair = value['pair']
      return isPairKey(pair) ? { type: 'open-pair', pair } : null
    }
    case 'open-url': {
      const url = readHttpsUrl(value['url'])
      return url ? { type: 'open-url', url } : null
    }
    case 'notify': {
      const message = readString(value['message'], 200)
      if (!message) return null
      const t = value['tone']
      return {
        type: 'notify',
        message,
        tone: t === 'positive' || t === 'negative' ? t : 'default',
      }
    }
    default:
      return null
  }
}

/**
 * Callback arguments travel host → plugin. They come from our own components,
 * but are still reduced to JSON-safe primitives so nothing from the page (an
 * event object, a DOM node) can leak into the worker by accident.
 */
export function sanitizeCallbackArgs(args: Array<unknown>): Array<unknown> {
  const out: Array<unknown> = []
  for (const arg of args.slice(0, 4)) {
    if (
      arg === null ||
      typeof arg === 'boolean' ||
      isFiniteNumber(arg) ||
      typeof arg === 'string'
    ) {
      out.push(typeof arg === 'string' ? cutString(arg, 1000) : arg)
    } else {
      out.push(null)
    }
  }
  return out
}
