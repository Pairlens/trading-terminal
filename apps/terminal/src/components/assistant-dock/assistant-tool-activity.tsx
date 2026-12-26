// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── What the assistant actually did ──────────────────────────────────
//
// One turn runs up to 28 steps and the SDK merges them all into a single
// assistant message, so a real run arrives as thirty-odd sibling tool
// parts. Rendered one chip per part that is more than a panel-height of
// near-identical pills, and every one of them was a dead end: the chip
// said "read the market snapshot" and nothing said which venue, on what
// timeframe, or what came back.
//
// So consecutive calls collapse into one group. It stays open while the
// run is working, because watching it work is the point, and folds to a
// summary once it is done. Each call opens to its arguments and its
// result, which is the only way to answer "why did it say that".

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, TriangleAlert } from 'lucide-react'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { DidLine } from './did-line'
import type { NormalizedToolPart } from '@/components/copilot/tool-part'
import type { ToolLabelMap } from '@/lib/copilot/tool-labels'
import { formatToolLabel } from '@/lib/copilot/tool-labels'

/** Longest JSON we will paste into a chat bubble. */
const DETAIL_LIMIT = 2000

export type AssistantToolActivityProps = {
  /** A run of consecutive tool parts, in call order. */
  tools: Array<NormalizedToolPart>
  toolLabels?: ToolLabelMap
}

export function AssistantToolActivity({
  tools,
  toolLabels,
}: AssistantToolActivityProps) {
  const { t } = useTranslation()
  const running = tools.some((tool) => !isSettled(tool))
  const failed = tools.filter((tool) => tool.state === 'output-error').length

  const [open, setOpen] = useState(running)
  const touchedRef = useRef(false)
  useEffect(() => {
    if (touchedRef.current) return
    setOpen(running)
  }, [running])

  // A single call is not a group. Giving one chip a "1 tool" header and a
  // disclosure of its own would be two rows to say what one row says.
  if (tools.length === 1) {
    return <ToolRow tool={tools[0]} toolLabels={toolLabels} />
  }

  return (
    <div className="w-full min-w-0">
      <DidLine
        icon={<StateIcon running={running} failed={failed > 0} />}
        open={open}
        onToggle={() => {
          touchedRef.current = true
          setOpen((value) => !value)
        }}
      >
        {running
          ? formatToolLabel(
              lastRunning(tools)?.toolName ?? '',
              'running',
              toolLabels,
            )
          : t('copilot.toolsUsed', { count: tools.length })}
        {!running && failed > 0
          ? `, ${t('copilot.toolsFailed', { count: failed })}`
          : ''}
      </DidLine>

      {open ? (
        <div className="flex flex-col pl-[22px]">
          {tools.map((tool, index) => (
            <ToolRow
              key={tool.toolCallId ?? `${tool.toolName}-${index}`}
              tool={tool}
              toolLabels={toolLabels}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}

function StateIcon({ running, failed }: { running: boolean; failed: boolean }) {
  if (running) return <Spinner />
  return failed ? (
    <TriangleAlert className="text-caution" />
  ) : (
    <Check strokeWidth={2.25} />
  )
}

function ToolRow({
  tool,
  toolLabels,
}: {
  tool: NormalizedToolPart
  toolLabels?: ToolLabelMap
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  const isError = tool.state === 'output-error'
  const settled = isSettled(tool)
  const input = preview(tool.input)
  const output = preview(tool.output)
  const errorText = isError ? (tool.errorText ?? t('copilot.toolFailed')) : null
  const canExpand = Boolean(input || output)

  return (
    <div className="w-full min-w-0">
      <DidLine
        icon={<StateIcon running={!settled} failed={isError} />}
        open={open}
        onToggle={canExpand ? () => setOpen((value) => !value) : undefined}
      >
        {formatToolLabel(
          tool.toolName,
          isError ? 'error' : settled ? 'done' : 'running',
          toolLabels,
        )}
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

/** Terminal states. Anything else is still in flight. */
function isSettled(tool: NormalizedToolPart): boolean {
  return tool.state === 'output-available' || tool.state === 'output-error'
}

function lastRunning(
  tools: Array<NormalizedToolPart>,
): NormalizedToolPart | null {
  for (let i = tools.length - 1; i >= 0; i--) {
    if (!isSettled(tools[i])) return tools[i]
  }
  return null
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
