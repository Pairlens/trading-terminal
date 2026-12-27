// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── The work between a question and its answer ───────────────────────
//
// One turn runs up to 28 steps: the model thinks, reaches for a tool, reads
// what came back, thinks again. Shown as it arrives, that is a screenful of
// half-sentences and near-identical rows moving under the reader before a
// single word of the answer exists.
//
// So it is one line, closed. While the run is going the line says what is
// happening right now, which is what a wait of half a minute needs: "Reading
// the order book, ETH-USDT". Afterwards it says how much was done. Everything
// is still behind it, in the order it happened, because an answer nobody can
// check is only an opinion.
//
// Whoever opens it while it runs wants to watch, so the next one opens by
// itself. Closing it while it runs takes that back.

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Brain } from 'lucide-react'
import { cn } from '@pairlens/ui'

import { AssistantMark } from './assistant-mark'
import { AssistantToolRow, ToolStateIcon, toolLine } from './assistant-tool-row'
import { DidLine } from './did-line'
import { currentTool, isEmptyWork, thoughtPieces, toolsIn } from './work'
import type { ReactNode } from 'react'
import type { WorkItem } from './work'
import type { ToolLabelMap } from '@/lib/copilot/tool-labels'
import { track } from '@/lib/analytics-events'
import { useAssistantStore } from '@/stores/assistant-store'

/** How long the live line keeps one thing on it, at least. */
const READABLE_MS = 800

export type AssistantWorkProps = {
  /** Thinking and tool calls with nothing said in between, in order. */
  items: Array<WorkItem>
  toolLabels?: ToolLabelMap
  /** The run is still in this stretch: nothing has come after it yet. */
  live: boolean
}

export function AssistantWork({ items, toolLabels, live }: AssistantWorkProps) {
  const { t } = useTranslation()
  const watching = useAssistantStore((state) => state.watchesWork)
  const setWatching = useAssistantStore((state) => state.setWatchesWork)
  const [open, setOpen] = useState(live && watching)
  // Once somebody has touched the line it stops moving by itself. Reading the
  // reasoning while the answer lands should not get it shut in your face.
  const touchedRef = useRef(false)

  // Wall-clock, not a token count: "reasoned for 12s" is the thing a user
  // actually felt. Only for work we watched arrive; a conversation opened
  // again mounts already finished and gets no duration.
  const startedRef = useRef(live ? Date.now() : 0)
  const [elapsedMs, setElapsedMs] = useState<number | null>(null)
  const wasLiveRef = useRef(live)

  useEffect(() => {
    if (live && !wasLiveRef.current) startedRef.current = Date.now()
    if (!live && wasLiveRef.current && startedRef.current) {
      setElapsedMs(Date.now() - startedRef.current)
    }
    wasLiveRef.current = live
    if (!touchedRef.current) setOpen(live && watching)
  }, [live, watching])

  const current = live ? currentTool(items) : null
  const doing = useSteady(
    current
      ? toolLine(current, 'running', toolLabels)
      : t('assistantDock.statusThinking'),
  )

  const empty = isEmptyWork(items)
  if (empty && !live) return null

  const tools = toolsIn(items)
  // One call and not a word of thinking: the line about the call is the whole
  // story, and it opens straight to what the call was given and got back.
  if (!live && !open && tools.length === 1 && items.length === 1) {
    return <AssistantToolRow tool={tools[0]} toolLabels={toolLabels} />
  }

  const toggle = () => {
    touchedRef.current = true
    const next = !open
    setOpen(next)
    if (live) setWatching(next)
    if (next) track('assistant_work_opened', { while_running: live })
  }

  let icon: ReactNode
  let label: string
  if (live) {
    icon = <AssistantMark size={30} busy />
    label = doing
  } else if (tools.length === 1) {
    const failed = tools[0].state === 'output-error'
    icon = <ToolStateIcon state={failed ? 'error' : 'done'} />
    label = toolLine(tools[0], failed ? 'error' : 'done', toolLabels)
  } else if (tools.length > 0) {
    const failed = tools.filter((tool) => tool.state === 'output-error').length
    icon = <ToolStateIcon state={failed > 0 ? 'error' : 'done'} />
    label = t('copilot.toolsUsed', { count: tools.length })
    if (failed > 0) label += `, ${t('copilot.toolsFailed', { count: failed })}`
  } else {
    icon = <Brain />
    label =
      elapsedMs === null
        ? t('copilot.reasoning')
        : t('copilot.reasonedFor', {
            seconds: Math.max(1, Math.round(elapsedMs / 1000)),
          })
  }

  return (
    <div className="w-full min-w-0">
      <DidLine
        icon={icon}
        large={live}
        open={open}
        // Nothing behind it yet: a line that opens onto nothing is a dead end.
        onToggle={empty ? undefined : toggle}
      >
        {label}
      </DidLine>

      {open && !empty ? (
        <div className="flex flex-col pl-[22px]">
          {items.map((item, index) =>
            item.kind === 'tool' ? (
              <AssistantToolRow
                key={item.tool.toolCallId ?? index}
                tool={item.tool}
                toolLabels={toolLabels}
                live={live}
              />
            ) : (
              <Thought key={index} text={item.text} />
            ),
          )}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Most calls come back in a tenth of a second. Shown for exactly as long as
 * they take, the line would flicker through them and say nothing, so whatever
 * it says stays long enough to be read. When several went by in the meantime
 * the newest one is the one worth showing.
 */
function useSteady(text: string): string {
  const [shown, setShown] = useState(text)
  const sinceRef = useRef(0)
  useEffect(() => {
    if (text === shown) return
    const left = sinceRef.current + READABLE_MS - Date.now()
    const timer = setTimeout(
      () => {
        sinceRef.current = Date.now()
        setShown(text)
      },
      Math.max(0, left),
    )
    return () => clearTimeout(timer)
  }, [text, shown])
  return shown
}

/**
 * Quiet type and no card: this is an aside to the answer below it, and boxing
 * it would give it the same weight.
 */
function Thought({ text }: { text: string }) {
  if (!text.trim()) return null
  return (
    <div className="text-muted-foreground no-scrollbar max-h-64 overflow-y-auto px-1.5 py-1 text-[13px] leading-[1.45] whitespace-pre-wrap">
      {thoughtPieces(text).map((piece, index) =>
        piece.as === 'plain' ? (
          piece.text
        ) : (
          <b
            key={index}
            className={cn(
              'text-foreground font-semibold',
              piece.as === 'title' && 'block [&:not(:first-child)]:mt-2',
            )}
          >
            {piece.text}
          </b>
        ),
      )}
    </div>
  )
}
