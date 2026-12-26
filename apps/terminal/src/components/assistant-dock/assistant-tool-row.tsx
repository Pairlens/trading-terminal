// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One tool call, and what is behind it. It opens to its arguments and its
 * result, which is the only way to answer "why did it say that": a line that
 * reads "Read the order book" is a dead end until it says which one, and what
 * came back.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Minus, TriangleAlert } from 'lucide-react'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { DidLine } from './did-line'
import { isSettled, toolSubject } from './work'
import type { NormalizedToolPart } from '@/components/copilot/tool-part'
import type { ToolLabelMap, ToolPhase } from '@/lib/copilot/tool-labels'
import { formatToolLabel } from '@/lib/copilot/tool-labels'

/** Longest JSON we will paste into a chat bubble. */
const DETAIL_LIMIT = 2000

/** `stopped`: the run ended before the call came back. */
type ToolRowState = 'running' | 'done' | 'error' | 'stopped'

export function ToolStateIcon({ state }: { state: ToolRowState }) {
  switch (state) {
    case 'running':
      return <Spinner />
    case 'error':
      return <TriangleAlert className="text-caution" />
    case 'stopped':
      return <Minus />
    case 'done':
      return <Check strokeWidth={2.25} />
  }
}

/** "Reading the order book, ETH-USDT" */
export function toolLine(
  tool: NormalizedToolPart,
  phase: ToolPhase,
  toolLabels?: ToolLabelMap,
): string {
  const subject = toolSubject(tool)
  // The dots that say "still going" belong at the end, after the subject.
  const label = formatToolLabel(tool.toolName, phase, toolLabels)
  if (!subject) return label
  return phase === 'running'
    ? `${label.replace(/…$/, '')}, ${subject}…`
    : `${label}, ${subject}`
}

export function AssistantToolRow({
  tool,
  toolLabels,
  live = false,
}: {
  tool: NormalizedToolPart
  toolLabels?: ToolLabelMap
  /** The run this call belongs to is still going. */
  live?: boolean
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  const isError = tool.state === 'output-error'
  const state: ToolRowState = isError
    ? 'error'
    : isSettled(tool)
      ? 'done'
      : live
        ? 'running'
        : 'stopped'
  const input = preview(tool.input)
  const output = preview(tool.output)
  const errorText = isError ? (tool.errorText ?? t('copilot.toolFailed')) : null
  const canExpand = Boolean(input || output)

  return (
    <div className="w-full min-w-0">
      <DidLine
        icon={<ToolStateIcon state={state} />}
        open={open}
        onToggle={canExpand ? () => setOpen((value) => !value) : undefined}
      >
        {/* A call that failed and one that was cut short read the same way:
            what it was doing, without claiming it was done. */}
        {toolLine(tool, state === 'stopped' ? 'error' : state, toolLabels)}
        {errorText ? `: ${errorText}` : ''}
      </DidLine>

      {open ? (
        <div className="flex flex-col gap-2 pt-1 pb-2">
          {input ? (
            <Detail label={t('copilot.toolInput')} body={input} />
          ) : null}
          {output ? (
            <Detail label={t('copilot.toolOutput')} body={output} />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function Detail({ label, body }: { label: string; body: string }) {
  return (
    <div className="min-w-0">
      <p className="text-muted-foreground px-1.5 pb-1 text-[12px]">{label}</p>
      <pre className="assistant-tile max-h-48 overflow-auto px-3 py-2.5 font-mono text-[12px] leading-relaxed">
        {body}
      </pre>
    </div>
  )
}

/**
 * A tool result is model-shaped, not user-shaped: a market snapshot is
 * kilobytes of numbers. Show the head of it and stop — this is a "what did
 * it see" affordance, not a data viewer.
 */
function preview(value: unknown): string | null {
  if (value === undefined || value === null) return null
  let text: string
  try {
    text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  } catch {
    return null
  }
  if (!text || text === '{}') return null
  return text.length > DETAIL_LIMIT ? `${text.slice(0, DETAIL_LIMIT)}\n…` : text
}
