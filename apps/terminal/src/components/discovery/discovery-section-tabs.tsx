// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The asset-class tabs beside the Discovery title.
 *
 * Each tab is a whole workspace, so switching one is closer to changing desks
 * than to filtering a list — which is why they sit in the page header rather
 * than inside a pane, and why they can be dragged into the order a given
 * trader actually works in. A prediction-market trader who never touches perps
 * should be able to put Predictions first and forget the rest exist.
 *
 * They read as tabs but they are a group of toggle buttons, not a `tablist`.
 * Each one also carries a context menu, and Base UI's context-menu trigger
 * owns the role of whatever element it renders: composed
 * with `TabsTrigger` in either direction it produces `role="button"` children
 * inside a `role="tablist"`, which is a broken control to a screen reader. A
 * button group with `aria-pressed` describes what this actually is.
 *
 * Drag reordering carries a click-suppression ref: without it, releasing a drag
 * on the tab you started from also switches sections, which reads as the board
 * flickering for no reason.
 *
 * Each tab wears its class's own colour, from the same table the pair badge in
 * the trade header reads (`lib/asset-class/visuals.ts`). That is the whole
 * point of the table: the violet you select here is the violet you land on
 * over there, so the association is learned once rather than per screen.
 */
import { useCallback, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  horizontalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@pairlens/ui/components/ui/context-menu'
import { cn } from '@pairlens/ui'
import type { DragEndEvent } from '@dnd-kit/core'

import type {
  DiscoverySection,
  DiscoverySectionId,
} from '@/lib/layout/workspaces/discovery-sections'
import { HEADER_TAB, HEADER_TAB_ON } from '@/components/chrome/header-chrome'
import { iconByName } from '@/lib/asset-class/icons'
import { assetClassVisual } from '@/lib/asset-class/visuals'

/**
 * The top bar's own tabs (`header-chrome.ts`), so a board of Discovery and an
 * open instrument read as the same kind of place.
 *
 * `cursor-pointer`, not `cursor-grab`: reordering the strip is a thing you can
 * do to it, opening a board is what it is there for. The grabbing cursor is
 * kept for the case that is actually a drag, driven off dnd-kit's own
 * `isDragging` rather than off the pointer being down.
 */
const TAB_SIZE = 'cursor-pointer select-none text-[13.5px]'

type DiscoverySectionTabsProps = {
  sections: Array<DiscoverySection>
  active: DiscoverySectionId
  onSelect: (id: DiscoverySectionId) => void
  onReorder: (fromId: string, toId: string) => void
  /** Somebody is about to open one: the pointer rests on it, or the focus. */
  onReach?: (id: DiscoverySectionId | null) => void
}

/** A pointer on its way to somewhere else crosses a tab faster than this. */
const REACH_MS = 80

export function DiscoverySectionTabs({
  sections,
  active,
  onSelect,
  onReorder,
  onReach,
}: DiscoverySectionTabsProps) {
  const { t } = useTranslation()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  )
  const justDragged = useRef(false)
  const reaching = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(reaching.current), [])

  const reach = (id: DiscoverySectionId | null, wait = 0) => {
    clearTimeout(reaching.current)
    reaching.current = setTimeout(() => onReach?.(id), wait)
  }

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      justDragged.current = true
      const { active: dragged, over } = event
      if (over && dragged.id !== over.id) {
        onReorder(String(dragged.id), String(over.id))
      }
    },
    [onReorder],
  )

  // One tab is not a choice — the section strip only earns its space once the
  // install has more than one asset class in it.
  if (sections.length < 2) return null

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={sections.map((s) => s.id)}
        strategy={horizontalListSortingStrategy}
      >
        <div
          role="group"
          aria-label={t('discovery.sections.label')}
          className="no-scrollbar flex min-w-0 items-center gap-0.5 overflow-x-auto"
        >
          {sections.map((section, index) => (
            <SortableSectionTab
              key={section.id}
              section={section}
              active={section.id === active}
              onSelect={() => {
                if (justDragged.current) {
                  justDragged.current = false
                  return
                }
                onSelect(section.id)
              }}
              onReach={(near) =>
                reach(near ? section.id : null, near ? REACH_MS : 0)
              }
              onMove={(direction) => {
                const target = sections[index + direction]
                if (target) onReorder(section.id, target.id)
              }}
              canMoveLeft={index > 0}
              canMoveRight={index < sections.length - 1}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  )
}

function SortableSectionTab({
  section,
  active,
  onSelect,
  onReach,
  onMove,
  canMoveLeft,
  canMoveRight,
}: {
  section: DiscoverySection
  active: boolean
  onSelect: () => void
  onReach: (near: boolean) => void
  onMove: (direction: -1 | 1) => void
  canMoveLeft: boolean
  canMoveRight: boolean
}) {
  const { t } = useTranslation()
  const {
    setNodeRef,
    listeners,
    attributes,
    isDragging,
    transform,
    transition,
  } = useSortable({ id: section.id })
  const Icon = iconByName(section.icon)
  // A section id IS an InstrumentClass, which is why this needs no mapping.
  const visual = assetClassVisual(section.id)

  return (
    <ContextMenu>
      {/* The trigger wraps the button rather than BEING it. Base UI's
          context-menu trigger owns the role and the aria state of whatever
          element it renders, so rendering it AS the tab silently dropped
          `aria-pressed` and reported every tab as a plain button. A
          `display: contents` span changes no layout and leaves the button's
          semantics alone. */}
      <ContextMenuTrigger render={<span className="contents" />}>
        <button
          type="button"
          ref={setNodeRef}
          // The sortable attributes go FIRST: dnd-kit sets its own
          // `aria-pressed` (undefined unless the item is mid-drag), which
          // silently erased the one that says which section is open. Its
          // keyboard handler is likewise inert here, since this strip drags
          // with a pointer and reorders with Alt+Arrow.
          {...attributes}
          {...listeners}
          data-section-tab={section.id}
          aria-pressed={active}
          data-active={active ? '' : undefined}
          className={cn(
            // One solid block on the strip: the board you are on. The others
            // keep their colour in the icon alone, because seven filled tabs
            // would read as seven things happening at once.
            active ? [HEADER_TAB_ON, visual.fill] : HEADER_TAB,
            TAB_SIZE,
            isDragging && 'cursor-grabbing',
          )}
          style={{
            transform: CSS.Transform.toString(transform),
            transition,
            opacity: isDragging ? 0.3 : 1,
          }}
          onClick={onSelect}
          onPointerEnter={() => onReach(true)}
          onPointerLeave={() => onReach(false)}
          onFocus={() => onReach(true)}
          onBlur={() => onReach(false)}
          // Keyboard reordering, since a drag is not available without a
          // pointer and the context menu is the only other way to move a tab.
          onKeyDown={(event) => {
            if (!event.altKey) return
            if (event.key === 'ArrowLeft' && canMoveLeft) {
              event.preventDefault()
              onMove(-1)
            } else if (event.key === 'ArrowRight' && canMoveRight) {
              event.preventDefault()
              onMove(1)
            }
          }}
          aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
        >
          <Icon
            className={cn(
              'size-4 shrink-0',
              // On the solid block the icon is ink like the words.
              !active && visual.text,
            )}
          />
          {t(section.labelKey)}
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem disabled={!canMoveLeft} onClick={() => onMove(-1)}>
          <ChevronLeft className="size-3.5" />
          {t('discovery.sections.moveLeft')}
        </ContextMenuItem>
        <ContextMenuItem disabled={!canMoveRight} onClick={() => onMove(1)}>
          <ChevronRight className="size-3.5" />
          {t('discovery.sections.moveRight')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
