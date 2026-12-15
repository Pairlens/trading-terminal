// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The components a plugin panel is built from. Each one renders a single
 * remote element; the terminal draws it with its own design system, so a
 * plugin panel looks like every other pane and cannot ship CSS or markup of
 * its own.
 *
 * Callback props keep their usual names here (`onPress`, `onChange`) and are
 * renamed to `handle*` on the element, because Preact wires any `on*` prop on
 * an element as a DOM event listener. Each callback is wrapped in a stable
 * function so a re-render does not send a new property update for it.
 */
import { h } from 'preact'
import { useCallback, useRef } from 'preact/hooks'

import type { GAPS, RemoteElementName, TONES } from './schema'
import type { ComponentChildren, VNode } from 'preact'

export type Tone = (typeof TONES)[number]
export type Gap = (typeof GAPS)[number]

type WithChildren = { children?: ComponentChildren }

function el(
  name: RemoteElementName,
  props: Record<string, unknown>,
  children?: ComponentChildren,
): VNode {
  return h(name as never, props as never, children)
}

type AnyFn = (...args: Array<never>) => unknown

/**
 * A function whose identity never changes while the prop stays set, so the
 * element keeps one callback slot instead of receiving a new one each render.
 */
function useStable<TFn extends AnyFn>(fn: TFn | undefined): TFn | undefined {
  const ref = useRef(fn)
  ref.current = fn
  const stable = useCallback(
    (...args: Array<never>) => ref.current?.(...args),
    [],
  ) as unknown as TFn
  return fn ? stable : undefined
}

// ── Layout ──────────────────────────────────────────────────────────

export type StackProps = WithChildren & {
  direction?: 'column' | 'row'
  gap?: Gap
  align?: 'stretch' | 'start' | 'center' | 'end' | 'baseline'
  justify?: 'start' | 'center' | 'end' | 'between'
  wrap?: boolean
  /** Take the remaining space in the parent stack. */
  grow?: boolean
}

/** Lay children out in a column (default) or a row. */
export function Stack({ children, ...props }: StackProps) {
  return el('pl-stack', props, children)
}

/** A row: `Stack` with `direction="row"`. */
export function Row({ children, ...props }: Omit<StackProps, 'direction'>) {
  return el('pl-stack', { ...props, direction: 'row' }, children)
}

export type GridProps = WithChildren & {
  /** 1 to 6 equal columns. */
  columns?: number
  gap?: Gap
}

export function Grid({ children, ...props }: GridProps) {
  return el('pl-grid', props, children)
}

/** The pane hairline. */
export function Separator() {
  return el('pl-separator', {})
}

// ── Text ────────────────────────────────────────────────────────────

export type TextProps = WithChildren & {
  variant?: 'body' | 'muted' | 'mono' | 'numeric' | 'caption'
  tone?: Tone
  weight?: 'regular' | 'medium' | 'semibold'
  size?: 'xs' | 'sm' | 'md' | 'lg'
  align?: 'start' | 'center' | 'end'
  /** Cut to one line with an ellipsis. */
  truncate?: boolean
}

export function Text({ children, ...props }: TextProps) {
  return el('pl-text', props, children)
}

/** A column header in the pane's own small caps style. */
export function SectionHeader({ children }: WithChildren) {
  return el('pl-section-header', {}, children)
}

/** Small print at the foot of a pane: sources, timestamps, caveats. */
export function Footnote({ children }: WithChildren) {
  return el('pl-footnote', {}, children)
}

/**
 * One short metric drawn in the pane's header row, next to its title. Keep
 * it to a number or a word: the slot is narrow.
 */
export function HeaderMetric({ children }: WithChildren) {
  return el('pl-header-metric', {}, children)
}

// ── Data ────────────────────────────────────────────────────────────

export type StatProps = {
  label: string
  value: string | number
  /** A change line under the value, e.g. `+4.2%`. */
  change?: string
  tone?: Tone
  /** Shown on hover. */
  hint?: string
}

export function Stat(props: StatProps) {
  return el('pl-stat', props)
}

export type BadgeProps = WithChildren & { tone?: Tone }

export function Badge({ children, ...props }: BadgeProps) {
  return el('pl-badge', props, children)
}

export type ProgressProps = {
  /** 0 to 100. */
  value: number
  tone?: Tone
  label?: string
}

export function Progress(props: ProgressProps) {
  return el('pl-progress', props)
}

export type KeyValueItem = {
  label: string
  value: string | number
  tone?: Tone
}

/** A two-column list of labels and values. Up to 50 items. */
export function KeyValues({ items }: { items: ReadonlyArray<KeyValueItem> }) {
  return el('pl-key-values', { items })
}

export type TableColumn = {
  /** The row property this column reads. Letters, digits and `_`. */
  key: string
  label: string
  align?: 'start' | 'center' | 'end'
  format?: 'text' | 'number' | 'mono'
}

export type TableCell = string | number | boolean | null

export type TableProps<TRow extends Record<string, TableCell>> = {
  columns: ReadonlyArray<TableColumn>
  /** Up to 500 rows; the terminal virtualizes long tables. */
  rows: ReadonlyArray<TRow>
  /** The column that identifies a row, so presses survive a re-sort. */
  rowKey?: keyof TRow & string
  emptyText?: string
  onRowPress?: (row: TRow, index: number) => void
}

export function Table<TRow extends Record<string, TableCell>>({
  onRowPress,
  ...props
}: TableProps<TRow>) {
  const rowsRef = useRef(props.rows)
  rowsRef.current = props.rows
  const rowKey = props.rowKey
  const handleRowPress = useStable(
    onRowPress
      ? (key: unknown, index: unknown) => {
          const rows = rowsRef.current
          let i = typeof index === 'number' ? index : -1
          // The host reports the key it drew. If the rows moved since, find
          // the row by key rather than trusting the index.
          if (rowKey && key !== null && rows[i]?.[rowKey] !== key) {
            i = rows.findIndex((row) => row[rowKey] === key)
          }
          const row = rows[i]
          if (row) onRowPress(row, i)
        }
      : undefined,
  )
  return el('pl-table', { ...props, handleRowPress })
}

export type ChartPoint = { t: string | number; v: number | null }

export type ChartProps = {
  kind?: 'bars' | 'line' | 'area'
  /** Up to 1,000 points. `t` is a label or a unix time in seconds. */
  points: ReadonlyArray<ChartPoint>
  tone?: Tone
  height?: 'sm' | 'md' | 'lg'
  /** Read by screen readers. */
  label?: string
}

export function Chart(props: ChartProps) {
  return el('pl-chart', props)
}

export type SparklineProps = {
  values: ReadonlyArray<number | null>
  tone?: Tone
}

export function Sparkline(props: SparklineProps) {
  return el('pl-sparkline', props)
}

// ── Controls ────────────────────────────────────────────────────────

export type ButtonProps = WithChildren & {
  variant?: 'default' | 'secondary' | 'outline' | 'ghost'
  size?: 'xs' | 'sm'
  disabled?: boolean
  onPress?: () => void
}

export function Button({ onPress, children, ...props }: ButtonProps) {
  const handlePress = useStable(onPress)
  return el('pl-button', { ...props, handlePress }, children)
}

export type Option = { value: string; label: string }

export type SegmentedControlProps = {
  /** Up to 8 options. */
  options: ReadonlyArray<Option>
  value?: string
  onChange?: (value: string) => void
}

export function SegmentedControl({
  onChange,
  ...props
}: SegmentedControlProps) {
  const handleChange = useStable(
    onChange
      ? (value: unknown) => {
          if (typeof value === 'string') onChange(value)
        }
      : undefined,
  )
  return el('pl-segmented', { ...props, handleChange })
}

export type SelectProps = {
  /** Up to 100 options. */
  options: ReadonlyArray<Option>
  value?: string
  placeholder?: string
  onChange?: (value: string) => void
}

export function Select({ onChange, ...props }: SelectProps) {
  const handleChange = useStable(
    onChange
      ? (value: unknown) => {
          if (typeof value === 'string') onChange(value)
        }
      : undefined,
  )
  return el('pl-select', { ...props, handleChange })
}

export type SwitchProps = {
  checked?: boolean
  label?: string
  disabled?: boolean
  onChange?: (checked: boolean) => void
}

export function Switch({ onChange, ...props }: SwitchProps) {
  const handleChange = useStable(
    onChange
      ? (checked: unknown) => {
          if (typeof checked === 'boolean') onChange(checked)
        }
      : undefined,
  )
  return el('pl-switch', { ...props, handleChange })
}

export type TextFieldProps = {
  value?: string
  placeholder?: string
  label?: string
  /** Up to 200 characters. */
  maxLength?: number
  onChange?: (value: string) => void
  /** Enter pressed. */
  onSubmit?: (value: string) => void
}

/**
 * A single-line text input, for search and filters. There is no password
 * variant on purpose: a plugin pane never asks for a secret.
 */
export function TextField({ onChange, onSubmit, ...props }: TextFieldProps) {
  const handleChange = useStable(
    onChange
      ? (value: unknown) => {
          if (typeof value === 'string') onChange(value)
        }
      : undefined,
  )
  const handleSubmit = useStable(
    onSubmit
      ? (value: unknown) => {
          if (typeof value === 'string') onSubmit(value)
        }
      : undefined,
  )
  return el('pl-text-field', { ...props, handleChange, handleSubmit })
}

// ── States ──────────────────────────────────────────────────────────

export function Empty(props: { title: string; description?: string }) {
  return el('pl-empty', props)
}

export type ErrorBannerProps = {
  message: string
  onRetry?: () => void
}

export function ErrorBanner({ onRetry, ...props }: ErrorBannerProps) {
  const handleRetry = useStable(onRetry)
  return el('pl-error', { ...props, handleRetry })
}

export function Skeleton(props: { rows?: number }) {
  return el('pl-skeleton', props)
}

export function Spinner() {
  return el('pl-spinner', {})
}

// ── Navigation ──────────────────────────────────────────────────────

/**
 * An https link. The terminal opens it in the system browser after showing
 * the user its domain; it never navigates the terminal itself.
 */
export function Link({ href, children }: WithChildren & { href: string }) {
  return el('pl-link', { href }, children)
}

/** Opens a pair in the terminal, e.g. `BTC-USDT`. */
export function PairLink({ pair, children }: WithChildren & { pair: string }) {
  return el('pl-pair-link', { pair }, children)
}
