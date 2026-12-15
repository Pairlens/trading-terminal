// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Draws a plugin panel's validated tree with the terminal's own components.
 *
 * Every element name maps to one component here; props arrive already
 * rebuilt by the schema checks in `RemoteTree`, so this file only reads
 * strings, numbers, booleans and the plain arrays the schema produces. Text
 * is rendered as React text, never as markup. Callback props are stubs that
 * post an id back to the sandbox; no plugin function ever runs on the page.
 *
 * Each node is memoized on its version, so a commit that changes one cell
 * redraws that cell's path and nothing else.
 */
import { memo, useEffect, useRef, useState } from 'react'
import { Link as RouterLink } from '@tanstack/react-router'
import { Badge } from '@pairlens/ui/components/ui/badge'
import { Button } from '@pairlens/ui/components/ui/button'
import { Input } from '@pairlens/ui/components/ui/input'
import { NativeSelect } from '@pairlens/ui/components/ui/native-select'
import { Progress } from '@pairlens/ui/components/ui/progress'
import { Skeleton } from '@pairlens/ui/components/ui/skeleton'
import { Spinner } from '@pairlens/ui/components/ui/spinner'
import { Switch } from '@pairlens/ui/components/ui/switch'
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@pairlens/ui/components/ui/toggle-group'
import { cn } from '@pairlens/ui/lib/utils'
import { CircleAlert, ExternalLink, Inbox } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'

import type {
  RemoteElementNode,
  RemoteNode,
} from '@/lib/plugins/remote-ui/remote-tree'
import {
  PANE_COLUMN_HEADER,
  PANE_FOOTNOTE,
  PANE_TABLE_BODY,
} from '@/components/panes/pane-primitives'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'

// ── Context passed down the tree ────────────────────────────────────

export type RemoteRenderHost = {
  /** Post a callback back to the plugin. Counts as a user gesture. */
  invoke: (callbackId: string, args: Array<unknown>) => void
  /** Ask the user before opening an external link. */
  openLink: (href: string) => void
}

type Props = Record<string, unknown>

const str = (v: unknown): string | undefined =>
  typeof v === 'string' ? v : undefined
const num = (v: unknown): number | undefined =>
  typeof v === 'number' ? v : undefined
const bool = (v: unknown): boolean => v === true
const callbackId = (v: unknown): string | undefined =>
  typeof v === 'object' && v !== null && 'callbackId' in v
    ? String((v as { callbackId: unknown }).callbackId)
    : undefined

const TONE_TEXT: Record<string, string> = {
  default: '',
  muted: 'text-muted-foreground',
  positive: 'text-up',
  negative: 'text-down',
  warning: 'text-amber-600 dark:text-amber-400',
  accent: 'text-primary',
}
const toneText = (v: unknown) => TONE_TEXT[str(v) ?? 'default'] ?? ''

const GAP: Record<string, string> = {
  none: 'gap-0',
  xs: 'gap-1',
  sm: 'gap-2',
  md: 'gap-3',
  lg: 'gap-4',
}

// ── Tree ────────────────────────────────────────────────────────────

export function RemoteChildren({
  nodes,
  host,
}: {
  nodes: ReadonlyArray<RemoteNode>
  host: RemoteRenderHost
}) {
  return (
    <>
      {nodes.map((node) => (
        <RemoteNodeView
          key={node.id}
          node={node}
          version={node.version}
          host={host}
        />
      ))}
    </>
  )
}

const RemoteNodeView = memo(function RemoteNodeView({
  node,
  host,
}: {
  node: RemoteNode
  /** Only here so memo re-renders when the node changed. */
  version: number
  host: RemoteRenderHost
}) {
  if (node.kind === 'text') return <>{node.text}</>
  if (node.kind === 'comment') return null
  return <RemoteElement node={node} host={host} />
})

function RemoteElement({
  node,
  host,
}: {
  node: RemoteElementNode
  host: RemoteRenderHost
}) {
  const p = node.props
  const children = <RemoteChildren nodes={node.children} host={host} />
  switch (node.name) {
    case 'pl-stack':
      return (
        <div
          className={cn(
            'flex min-w-0',
            str(p.direction) === 'row' ? 'flex-row' : 'flex-col',
            GAP[str(p.gap) ?? 'sm'],
            {
              stretch: 'items-stretch',
              start: 'items-start',
              center: 'items-center',
              end: 'items-end',
              baseline: 'items-baseline',
            }[
              str(p.align) ??
                (str(p.direction) === 'row' ? 'center' : 'stretch')
            ],
            {
              start: 'justify-start',
              center: 'justify-center',
              end: 'justify-end',
              between: 'justify-between',
            }[str(p.justify) ?? 'start'],
            bool(p.wrap) && 'flex-wrap',
            bool(p.grow) && 'flex-1',
          )}
        >
          {children}
        </div>
      )
    case 'pl-grid':
      return (
        <div
          className={cn('grid min-w-0', GAP[str(p.gap) ?? 'sm'])}
          style={{
            gridTemplateColumns: `repeat(${num(p.columns) ?? 2}, minmax(0, 1fr))`,
          }}
        >
          {children}
        </div>
      )
    case 'pl-separator':
      return (
        <div role="separator" className="h-px shrink-0 bg-[var(--pane-rule)]" />
      )
    case 'pl-text':
      return (
        <span
          className={cn(
            'min-w-0',
            {
              body: 'text-[12px] leading-relaxed',
              muted: 'text-[12px] leading-relaxed text-muted-foreground',
              mono: 'font-mono text-[11px]',
              numeric: 'font-mono text-[11px] tabular-nums',
              caption: 'text-[10.5px] text-muted-foreground',
            }[str(p.variant) ?? 'body'],
            p.size !== undefined &&
              {
                xs: 'text-[10.5px]',
                sm: 'text-[12px]',
                md: 'text-[13px]',
                lg: 'text-[15px]',
              }[str(p.size) ?? 'sm'],
            { regular: '', medium: 'font-medium', semibold: 'font-semibold' }[
              str(p.weight) ?? 'regular'
            ],
            { start: 'text-left', center: 'text-center', end: 'text-right' }[
              str(p.align) ?? 'start'
            ],
            toneText(p.tone),
            bool(p.truncate) ? 'block truncate' : 'break-words',
          )}
        >
          {children}
        </span>
      )
    case 'pl-section-header':
      return <div className={cn('pb-1', PANE_COLUMN_HEADER)}>{children}</div>
    case 'pl-footnote':
      return <div className={cn('pt-1.5', PANE_FOOTNOTE)}>{children}</div>
    case 'pl-header-metric':
      return (
        <PaneHeaderMetric>
          <span className="truncate font-mono text-[10.5px] text-muted-foreground tabular-nums">
            {children}
          </span>
        </PaneHeaderMetric>
      )
    case 'pl-stat':
      return (
        <div className="flex min-w-0 flex-col gap-0.5" title={str(p.hint)}>
          <span className={PANE_COLUMN_HEADER}>{str(p.label)}</span>
          <span className="truncate font-mono text-[15px] font-medium tabular-nums">
            {formatScalar(p.value)}
          </span>
          {str(p.change) && (
            <span
              className={cn(
                'font-mono text-[10.5px] tabular-nums',
                toneText(p.tone),
              )}
            >
              {str(p.change)}
            </span>
          )}
        </div>
      )
    case 'pl-badge':
      return (
        <Badge
          variant="secondary"
          className={cn('h-4 px-1.5 text-[10px]', toneText(p.tone))}
        >
          {children}
        </Badge>
      )
    case 'pl-progress':
      return (
        <div className="flex min-w-0 flex-col gap-1">
          {str(p.label) && (
            <span className="text-[11px] text-muted-foreground">
              {str(p.label)}
            </span>
          )}
          <Progress value={num(p.value) ?? 0} max={100} />
        </div>
      )
    case 'pl-key-values':
      return <KeyValues items={p.items} />
    case 'pl-table':
      return <RemoteTable props={p} host={host} />
    case 'pl-chart':
      return <RemoteChart props={p} />
    case 'pl-sparkline':
      return <Sparkline values={p.values} tone={p.tone} />
    case 'pl-button': {
      const id = callbackId(p.handlePress)
      return (
        <Button
          type="button"
          size={str(p.size) === 'xs' ? 'xs' : 'sm'}
          variant={
            (
              {
                default: 'default',
                secondary: 'secondary',
                outline: 'outline',
                ghost: 'ghost',
              } as const
            )[(str(p.variant) ?? 'secondary') as 'default'] ?? 'secondary'
          }
          disabled={bool(p.disabled) || !id}
          onClick={() => id && host.invoke(id, [])}
        >
          {children}
        </Button>
      )
    }
    case 'pl-segmented': {
      const options = asOptions(p.options)
      const id = callbackId(p.handleChange)
      const value = str(p.value)
      return (
        <ToggleGroup
          multiple={false}
          size="sm"
          variant="outline"
          value={value ? [value] : []}
          onValueChange={(next) => {
            const v = next[0]
            if (id && typeof v === 'string') host.invoke(id, [v])
          }}
        >
          {options.map((o) => (
            <ToggleGroupItem
              key={o.value}
              value={o.value}
              className="h-6 px-2 text-[11px]"
            >
              {o.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )
    }
    case 'pl-select': {
      const options = asOptions(p.options)
      const id = callbackId(p.handleChange)
      return (
        <NativeSelect
          size="sm"
          value={str(p.value) ?? ''}
          disabled={!id}
          onChange={(e) => id && host.invoke(id, [e.target.value])}
        >
          {str(p.placeholder) !== undefined && (
            <option value="" disabled>
              {str(p.placeholder)}
            </option>
          )}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      )
    }
    case 'pl-switch': {
      const id = callbackId(p.handleChange)
      return (
        <label className="flex items-center gap-2 text-[12px]">
          <Switch
            size="sm"
            checked={bool(p.checked)}
            disabled={bool(p.disabled) || !id}
            onCheckedChange={(checked) => id && host.invoke(id, [checked])}
          />
          {str(p.label)}
        </label>
      )
    }
    case 'pl-text-field':
      return <RemoteTextField props={p} host={host} />
    case 'pl-empty':
      return (
        <div className="flex h-full min-h-24 flex-col items-center justify-center px-6 text-center">
          <Inbox className="mb-2 size-6 text-muted-foreground/40" />
          <p className="text-sm font-medium">{str(p.title)}</p>
          {str(p.description) && (
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
              {str(p.description)}
            </p>
          )}
        </div>
      )
    case 'pl-error':
      return <RemoteError props={p} host={host} />
    case 'pl-skeleton':
      return (
        <div className="flex flex-col gap-2">
          {Array.from({ length: num(p.rows) ?? 3 }, (_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
      )
    case 'pl-spinner':
      return <Spinner className="size-4 text-muted-foreground" />
    case 'pl-link': {
      const href = str(p.href)
      return (
        <button
          type="button"
          disabled={!href}
          onClick={() => href && host.openLink(href)}
          className="inline-flex items-center gap-1 text-left text-primary underline-offset-2 hover:underline"
        >
          {children}
          <ExternalLink className="size-3 shrink-0" />
        </button>
      )
    }
    case 'pl-pair-link': {
      const pair = str(p.pair)
      if (!pair) return <span>{children}</span>
      return (
        <RouterLink
          to="/pair/$pair"
          params={{ pair }}
          className="text-primary underline-offset-2 hover:underline"
        >
          {children}
        </RouterLink>
      )
    }
  }
}

// ── Pieces ──────────────────────────────────────────────────────────

function formatScalar(value: unknown): ReactNode {
  if (typeof value === 'number') {
    return value.toLocaleString(undefined, { maximumFractionDigits: 8 })
  }
  return typeof value === 'string' ? value : null
}

type Option = { value: string; label: string }
const asOptions = (v: unknown): Array<Option> =>
  Array.isArray(v) ? (v as Array<Option>) : []

function KeyValues({ items }: { items: unknown }) {
  const list = Array.isArray(items)
    ? (items as Array<{ label: string; value: string | number; tone?: string }>)
    : []
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11.5px]">
      {list.map((item, i) => (
        <div key={i} className="contents">
          <dt className="text-muted-foreground">{item.label}</dt>
          <dd
            className={cn(
              'truncate text-right font-mono tabular-nums',
              toneText(item.tone),
            )}
          >
            {formatScalar(item.value)}
          </dd>
        </div>
      ))}
    </dl>
  )
}

type Column = {
  key: string
  label: string
  align: 'start' | 'center' | 'end'
  format: 'text' | 'number' | 'mono'
}

function RemoteTable({
  props,
  host,
}: {
  props: Props
  host: RemoteRenderHost
}) {
  const columns = Array.isArray(props.columns)
    ? (props.columns as Array<Column>)
    : []
  const rows = Array.isArray(props.rows)
    ? (props.rows as Array<Record<string, string | number | boolean | null>>)
    : []
  const rowKey = str(props.rowKey)
  const pressId = callbackId(props.handleRowPress)
  if (rows.length === 0) {
    return (
      <p className="py-4 text-center text-[11px] text-muted-foreground">
        {str(props.emptyText) ?? ''}
      </p>
    )
  }
  // Numbers and end-aligned columns shrink to their content; text columns
  // share what is left and truncate, so a title column is never squeezed to
  // the width of a points column.
  const shrinks = (c: Column) =>
    c.format === 'number' ||
    c.format === 'mono' ||
    c.align === 'end' ||
    c.align === 'center'
  return (
    <table className="w-full border-collapse">
      <thead className="sticky top-0">
        <tr>
          {columns.map((c) => (
            <th
              key={c.key}
              className={cn(
                'pr-3 pb-1.5 last:pr-0',
                shrinks(c) ? 'w-px whitespace-nowrap' : 'w-full max-w-0',
                PANE_COLUMN_HEADER,
                c.align === 'end'
                  ? 'text-right'
                  : c.align === 'center'
                    ? 'text-center'
                    : 'text-left',
              )}
            >
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className={PANE_TABLE_BODY}>
        {rows.map((row, index) => {
          const key = rowKey ? row[rowKey] : null
          return (
            <tr
              key={key === null || key === undefined ? index : String(key)}
              onClick={
                pressId
                  ? () => host.invoke(pressId, [key ?? null, index])
                  : undefined
              }
              className={cn(pressId && 'cursor-pointer hover:bg-muted/40')}
            >
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={cn(
                    'py-0.5 pr-3 last:pr-0',
                    shrinks(c)
                      ? 'whitespace-nowrap'
                      : 'w-full max-w-0 truncate',
                    c.align === 'end'
                      ? 'text-right'
                      : c.align === 'center'
                        ? 'text-center'
                        : 'text-left',
                    c.format === 'text' && 'font-sans text-[11.5px]',
                  )}
                >
                  {formatCell(row[c.key], c.format)}
                </td>
              ))}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function formatCell(value: unknown, format: Column['format']): ReactNode {
  if (value === null || value === undefined) return ''
  if (typeof value === 'boolean') return value ? '✓' : ''
  if (typeof value === 'number' && format === 'number') {
    return value.toLocaleString(undefined, { maximumFractionDigits: 8 })
  }
  return String(value)
}

function RemoteTextField({
  props,
  host,
}: {
  props: Props
  host: RemoteRenderHost
}) {
  const remote = str(props.value) ?? ''
  const [local, setLocal] = useState(remote)
  const focused = useRef(false)
  // Adopt the plugin's value only while the user is not typing: a reply in
  // flight must not overwrite keys pressed after it was sent.
  useEffect(() => {
    if (!focused.current) setLocal(remote)
  }, [remote])
  const changeId = callbackId(props.handleChange)
  const submitId = callbackId(props.handleSubmit)
  return (
    <label className="flex min-w-0 flex-col gap-1">
      {str(props.label) && (
        <span className="text-[11px] text-muted-foreground">
          {str(props.label)}
        </span>
      )}
      <Input
        type="text"
        autoComplete="off"
        spellCheck={false}
        className="h-7 text-[12px]"
        value={local}
        placeholder={str(props.placeholder)}
        maxLength={num(props.maxLength) ?? 200}
        onFocus={() => {
          focused.current = true
        }}
        onBlur={() => {
          focused.current = false
          setLocal(remote)
        }}
        onChange={(e) => {
          setLocal(e.target.value)
          if (changeId) host.invoke(changeId, [e.target.value])
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && submitId) host.invoke(submitId, [local])
        }}
      />
    </label>
  )
}

function RemoteError({
  props,
  host,
}: {
  props: Props
  host: RemoteRenderHost
}) {
  const { t } = useTranslation()
  const retryId = callbackId(props.handleRetry)
  return (
    <div className="flex items-start gap-2 rounded-md bg-amber-500/10 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
      <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
      <span className="min-w-0 flex-1">{str(props.message)}</span>
      {retryId && (
        <button
          type="button"
          className="shrink-0 font-medium underline-offset-2 hover:underline"
          onClick={() => host.invoke(retryId, [])}
        >
          {t('remotePanel.retry')}
        </button>
      )}
    </div>
  )
}

// ── Charts (SVG, drawn from theme tokens) ───────────────────────────

const CHART_HEIGHT = { sm: 64, md: 120, lg: 200 } as const

function RemoteChart({ props }: { props: Props }) {
  const points = Array.isArray(props.points)
    ? (props.points as Array<{ t: string | number; v: number | null }>)
    : []
  const height =
    CHART_HEIGHT[(str(props.height) ?? 'md') as keyof typeof CHART_HEIGHT] ??
    120
  const kind = str(props.kind) ?? 'line'
  const values = points.map((p) => p.v)
  const finite = values.filter((v): v is number => v !== null)
  if (finite.length === 0) {
    return <div style={{ height }} />
  }
  const min = kind === 'bars' ? Math.min(0, ...finite) : Math.min(...finite)
  const max = Math.max(...finite)
  const span = max - min || 1
  const w = 100
  const y = (v: number) => height - ((v - min) / span) * (height - 4) - 2
  const step = w / Math.max(points.length - (kind === 'bars' ? 0 : 1), 1)
  return (
    <svg
      role="img"
      aria-label={str(props.label)}
      viewBox={`0 0 ${w} ${height}`}
      preserveAspectRatio="none"
      className={cn('w-full', toneText(props.tone) || 'text-primary')}
      style={{ height }}
    >
      {kind === 'bars' ? (
        values.map((v, i) =>
          v === null ? null : (
            <rect
              key={i}
              x={i * step + step * 0.15}
              width={step * 0.7}
              y={Math.min(y(v), y(0))}
              height={Math.max(Math.abs(y(0) - y(v)), 0.5)}
              fill="currentColor"
              opacity={0.8}
            />
          ),
        )
      ) : (
        <LinePath
          values={values}
          x={(i) => i * step}
          y={y}
          area={kind === 'area'}
          height={height}
        />
      )}
    </svg>
  )
}

function LinePath({
  values,
  x,
  y,
  area,
  height,
}: {
  values: Array<number | null>
  x: (i: number) => number
  y: (v: number) => number
  area: boolean
  height: number
}) {
  let d = ''
  let first = -1
  let last = -1
  values.forEach((v, i) => {
    if (v === null) return
    d += `${first === -1 ? 'M' : 'L'}${x(i).toFixed(2)},${y(v).toFixed(2)}`
    if (first === -1) first = i
    last = i
  })
  return (
    <>
      {area && first !== -1 && (
        <path
          d={`${d}L${x(last).toFixed(2)},${height}L${x(first).toFixed(2)},${height}Z`}
          fill="currentColor"
          opacity={0.15}
        />
      )}
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </>
  )
}

function Sparkline({ values, tone }: { values: unknown; tone: unknown }) {
  const list = Array.isArray(values) ? (values as Array<number | null>) : []
  const finite = list.filter((v): v is number => v !== null)
  if (finite.length < 2) return <span className="inline-block h-4 w-16" />
  const min = Math.min(...finite)
  const span = Math.max(...finite) - min || 1
  const h = 16
  const step = 64 / (list.length - 1)
  return (
    <svg
      viewBox={`0 0 64 ${h}`}
      className={cn(
        'inline-block h-4 w-16',
        toneText(tone) || 'text-muted-foreground',
      )}
      aria-hidden="true"
    >
      <LinePath
        values={list}
        x={(i) => i * step}
        y={(v) => h - ((v - min) / span) * (h - 2) - 1}
        area={false}
        height={h}
      />
    </svg>
  )
}
