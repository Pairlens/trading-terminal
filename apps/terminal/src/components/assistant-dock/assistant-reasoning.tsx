// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── The model thinking out loud ──────────────────────────────────────
//
// `sendReasoning` defaults to true in the AI SDK, so a reasoning model
// streams its thinking into the message like any other part. Until this
// component existed the renderer dropped those parts on the floor, which
// meant that on an o-series, an extended-thinking Claude or a reasoning
// model through OpenRouter the user watched three dots for however long
// the model reasoned, with nothing to say it was working.
//
// Open while it streams, closed once the answer starts. Thinking is
// worth watching live and worth almost nothing afterwards, but it is
// still the receipts for an answer someone may not believe, so it stays
// one click away rather than being thrown out.

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Brain } from 'lucide-react'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { DidLine } from './did-line'

export type AssistantReasoningProps = {
  text: string
  /** The part is still arriving. */
  streaming: boolean
}

export function AssistantReasoning({
  text,
  streaming,
}: AssistantReasoningProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(streaming)
  // Once the user has an opinion, the automatic open/close stops. Somebody
  // reading the reasoning while the answer lands should not have it shut in
  // their face.
  const touchedRef = useRef(false)

  // Wall-clock, not a token count: "reasoned for 12s" is the thing a user
  // actually felt. Only meaningful for a part we watched arrive — replayed
  // history mounts already finished and gets no duration.
  const startedRef = useRef(streaming ? Date.now() : 0)
  const [elapsedMs, setElapsedMs] = useState<number | null>(null)
  const wasStreamingRef = useRef(streaming)

  useEffect(() => {
    if (streaming && !wasStreamingRef.current) startedRef.current = Date.now()
    if (!streaming && wasStreamingRef.current && startedRef.current) {
      setElapsedMs(Date.now() - startedRef.current)
    }
    wasStreamingRef.current = streaming
    if (touchedRef.current) return
    setOpen(streaming)
  }, [streaming])

  if (!text.trim()) return null

  const label =
    elapsedMs != null
      ? t('copilot.reasonedFor', {
          seconds: Math.max(1, Math.round(elapsedMs / 1000)),
        })
      : t('copilot.reasoning')

  return (
    <div className="w-full min-w-0">
      <DidLine
        icon={streaming ? <Spinner /> : <Brain />}
        open={open}
        onToggle={() => {
          touchedRef.current = true
          setOpen((value) => !value)
        }}
      >
        {label}
      </DidLine>

      {open ? (
        // Quiet type and no card: this is an aside to the answer below it,
        // and boxing it would give it the same weight.
        <div className="text-muted-foreground no-scrollbar max-h-64 overflow-y-auto pr-1.5 pb-1 pl-7 text-[13px] leading-[1.45] whitespace-pre-wrap">
          {text}
        </div>
      ) : null}
    </div>
  )
}
