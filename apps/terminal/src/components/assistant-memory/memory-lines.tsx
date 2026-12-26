// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The lines of what it remembers, wherever they are shown: over the
 * conversation, and in the settings. One of them can be open at a time, a new
 * one included.
 */
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from '@tanstack/react-router'
import {
  formatMarketRef,
  parseMarketRefPath,
} from '@pairlens/shared/market-ref'

import { GoneRow, IdeaEditor, MemoryRow, WordsEditor } from './memory-row'
import type { ReactNode } from 'react'
import type {
  Idea,
  Memory,
  MemoryKind,
  NewMemory,
} from '@/lib/assistant-memory/memory'
import { useLivePairPrice } from '@/hooks/use-live-pair-price'
import { track } from '@/lib/analytics-events'
import { useInstrumentInView } from '@/lib/assistant-core/use-looking-at'
import { forgetForNow, useForgotten } from '@/lib/assistant-memory/forgotten'
import { firstIdea } from '@/lib/assistant-memory/idea-draft'
import { ideaSentence } from '@/lib/assistant-memory/idea-words'
import {
  MEMORY_COUNT_LIMIT,
  keep,
  reviseIdea,
  reword,
} from '@/lib/assistant-memory/memory'
import { useMarketData } from '@/lib/market-data-provider'
import { useAssistantMemoryStore } from '@/stores/assistant-memory-store'

const KINDS = ['idea', 'rule', 'answer'] as const

/** What is open: the id of a line, one of the notes, or a new one of a kind. */
export type OpenLine = string | null

export const newLine = (kind: MemoryKind) => `new:${kind}`

/** The instrument on screen and its price, for an idea typed in by hand. */
function useIdeaHere(): { idea: Idea; price: number } | null {
  const { pathname } = useLocation()
  const instrument = useInstrumentInView()
  const marketData = useMarketData()
  const [now] = useState(() => Date.now())
  // Only an address with an instrument in it says what class that is.
  const ref = instrument?.symbol ? parseMarketRefPath(pathname) : null
  const { price } = useLivePairPrice(ref?.id ?? '', ref?.market ?? '')
  if (!ref || !instrument?.symbol || !price) return null
  return {
    price,
    idea: firstIdea(
      { ref: formatMarketRef(ref), symbol: instrument.symbol, price },
      instrument.timeframe,
      marketData?.getTimeframes(ref.market) ?? [],
      now,
    ),
  }
}

export type MemoryLines = {
  /** The rows of one kind, with what was just forgotten and what is new. */
  rows: (kind: MemoryKind) => Array<ReactNode>
  /** "Add something yourself", or the three things it can be. */
  add: ReactNode
  /** The same three, for a list with nothing in it. */
  kinds: ReactNode
  /** Everything was forgotten at once, and can still come back. */
  goneAll: ReactNode
  count: number
}

export function useMemoryLines(
  open: OpenLine,
  setOpen: (line: OpenLine) => void,
): MemoryLines {
  const { t } = useTranslation()
  const items = useAssistantMemoryStore((state) => state.memory.items)
  const change = useAssistantMemoryStore((state) => state.change)
  const gone = useForgotten((state) => state.last)
  const [adding, setAdding] = useState(false)
  const here = useIdeaHere()

  const titles: Record<'rule' | 'answer', string> = {
    rule: t('assistantMemory.list.newRule'),
    answer: t('assistantMemory.list.newAnswer'),
  }
  const examples: Record<'rule' | 'answer', string> = {
    rule: t('assistantMemory.list.ruleExample'),
    answer: t('assistantMemory.list.answerExample'),
  }
  const close = () => setOpen(null)
  const start = (kind: MemoryKind) => {
    setAdding(false)
    setOpen(newLine(kind))
  }
  const addNew = (entry: NewMemory) => {
    change((memory) => keep(memory, entry, Date.now()))
    track('assistant_memory_added', { kind: entry.kind })
    close()
  }

  const editor = (item: Memory) => {
    const doing = {
      onClose: close,
      onForget: () => {
        close()
        forgetForNow([item.id])
      },
    }
    return item.kind === 'idea' ? (
      <IdeaEditor
        {...doing}
        idea={item.idea}
        key={item.id}
        onSave={(idea) => {
          change((memory) =>
            reviseIdea(
              memory,
              item.id,
              idea,
              ideaSentence(t, idea),
              Date.now(),
            ),
          )
          close()
        }}
      />
    ) : (
      <WordsEditor
        {...doing}
        key={item.id}
        label={titles[item.kind]}
        onSave={(words) => {
          change((memory) => reword(memory, item.id, words, Date.now()))
          close()
        }}
        words={item.text}
      />
    )
  }

  // One forgotten line leaves its row behind. All of them leave one for all.
  const [lone] = gone?.items.length === 1 ? gone.items : []
  const rows = (kind: MemoryKind) => {
    const lines: Array<{ id: string; row: ReactNode }> = items
      .filter((item) => item.kind === kind)
      .map((item) => ({
        id: item.id,
        row:
          open === item.id ? (
            editor(item)
          ) : (
            <MemoryRow
              item={item}
              key={item.id}
              onOpen={() => setOpen(item.id)}
            />
          ),
      }))
    if (lone?.kind === kind && gone) {
      const after = gone.order.slice(gone.order.indexOf(lone.id) + 1)
      const next = lines.findIndex(({ id }) => after.includes(id))
      lines.splice(next < 0 ? lines.length : next, 0, {
        id: lone.id,
        row: (
          <li key={lone.id}>
            <GoneRow />
          </li>
        ),
      })
    }
    const all = lines.map(({ row }) => row)
    if (open !== newLine(kind)) return all
    if (kind !== 'idea')
      all.push(
        <WordsEditor
          key="new"
          label={titles[kind]}
          onClose={close}
          onSave={(text) => addNew({ kind, text })}
          placeholder={examples[kind]}
          words=""
        />,
      )
    else if (here)
      all.push(
        <IdeaEditor
          idea={here.idea}
          key="new"
          now={here.price}
          onClose={close}
          onSave={(idea) => addNew({ kind, idea, text: ideaSentence(t, idea) })}
        />,
      )
    return all
  }

  const kinds = (
    <div className="memory-kinds">
      <KindButton onClick={() => start('rule')} text={titles.rule} />
      <KindButton onClick={() => start('answer')} text={titles.answer} />
      {here ? (
        <KindButton
          onClick={() => start('idea')}
          text={t('assistantMemory.list.ideaFor', { symbol: here.idea.symbol })}
        />
      ) : null}
    </div>
  )

  const add =
    items.length >= MEMORY_COUNT_LIMIT ? (
      <p className="px-2 pt-3 text-[13px] text-quiet">
        {t('assistantMemory.full', { total: MEMORY_COUNT_LIMIT })}
      </p>
    ) : KINDS.some((kind) => open === newLine(kind)) ? null : adding ? (
      kinds
    ) : (
      <button
        className="memory-add"
        onClick={() => setAdding(true)}
        type="button"
      >
        <Plus className="size-[17px] shrink-0" />
        {t('assistantMemory.list.add')}
      </button>
    )

  return {
    rows,
    add,
    kinds,
    goneAll:
      gone && gone.items.length > 1 ? (
        <GoneRow count={gone.items.length} />
      ) : null,
    count: items.length,
  }
}

function KindButton({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button onClick={onClick} type="button">
      {text}
      <Plus className="size-4 shrink-0" />
    </button>
  )
}
