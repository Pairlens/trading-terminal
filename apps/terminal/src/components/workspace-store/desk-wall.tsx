// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The wall of desks, and the one card that grows when the mouse rests on it
 * (`desk-peek.tsx`). The columns come from the width: four on a laptop, ten on
 * an ultrawide, a card never gets stretched.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import { cn } from '@pairlens/ui'

import { DeskPeek, PEEK_REST_MS } from './desk-peek'
import { WorkspaceStoreCard } from './workspace-store-card'
import type { AddDesk } from './use-add-desk'
import type { TemplateReadiness } from '@/lib/workspace-store/dependency-analysis'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'

type Peek = { id: string; card: HTMLElement; leaving: boolean }

export function DeskWall({
  templates,
  readinessOf,
  scroller,
  desk,
  onOpen,
  canFavorite,
  favoritePending,
  onToggleFavorite,
}: {
  templates: Array<WorkspaceTemplate>
  readinessOf: (id: string) => TemplateReadiness
  scroller: HTMLElement | null
  desk: AddDesk
  onOpen: (template: WorkspaceTemplate) => void
  canFavorite: (template: WorkspaceTemplate) => boolean
  favoritePending: ReadonlySet<string>
  onToggleFavorite: (template: WorkspaceTemplate) => void
}) {
  const [peek, setPeek] = useState<Peek | null>(null)
  const resting = useRef<{ card: HTMLElement | null; timer: number }>({
    card: null,
    timer: 0,
  })

  const forget = useCallback(() => {
    clearTimeout(resting.current.timer)
    resting.current = { card: null, timer: 0 }
  }, [])

  const leave = useCallback(() => {
    forget()
    setPeek((was) => (was && !was.leaving ? { ...was, leaving: true } : was))
  }, [forget])

  const gone = useCallback(() => setPeek(null), [])

  useEffect(() => {
    if (!scroller) return
    // The peek is placed against what is in view, so scrolling ends it.
    scroller.addEventListener('scroll', leave, { passive: true })
    return () => scroller.removeEventListener('scroll', leave)
  }, [scroller, leave])

  useEffect(() => forget, [forget])

  const rest = (event: React.PointerEvent) => {
    if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) {
      return
    }
    const card = event.target.closest<HTMLElement>('[data-desk]')
    // On its way to a button, a hand should not have the card grow under it.
    const busy = event.target.closest('button') !== null
    if (!card || busy) {
      forget()
      return
    }
    if (resting.current.card === card) return
    clearTimeout(resting.current.timer)
    resting.current = {
      card,
      timer: window.setTimeout(() => {
        const id = card.dataset.desk
        if (id) setPeek({ id, card, leaving: false })
      }, PEEK_REST_MS),
    }
  }

  const peeked = peek
    ? templates.find((template) => template.id === peek.id)
    : undefined

  return (
    <div
      className="relative"
      onPointerMove={peek && !peek.leaving ? undefined : rest}
      onPointerLeave={forget}
      onKeyDown={(event) => {
        if (event.key === 'Escape') leave()
      }}
    >
      <div
        className={cn(
          'grid grid-cols-[repeat(auto-fill,minmax(min(310px,100%),1fr))] gap-2.5',
          peek && !peek.leaving && '[&>[data-desk]]:opacity-40',
        )}
      >
        {templates.map((template) => (
          <WorkspaceStoreCard
            key={template.id}
            template={template}
            readiness={readinessOf(template.id)}
            owned={desk.owned.has(template.id)}
            adding={desk.adding === template.id}
            onAdd={desk.add}
            onOpenCopy={desk.open}
            {...(canFavorite(template) ? { onToggleFavorite } : {})}
            favoritePending={favoritePending.has(template.id)}
          />
        ))}
      </div>
      {peek && peeked && scroller ? (
        <DeskPeek
          key={peek.id}
          template={peeked}
          card={peek.card}
          scroller={scroller}
          leaving={peek.leaving}
          owned={desk.owned.has(peeked.id)}
          adding={desk.adding === peeked.id}
          onAdd={() => void desk.add(peeked)}
          onOpenCopy={() => desk.open(peeked)}
          onOpen={() => onOpen(peeked)}
          onLeave={leave}
          onGone={gone}
        />
      ) : null}
    </div>
  )
}
