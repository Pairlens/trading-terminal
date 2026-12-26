// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Under the canvas: what is not saved yet, what is wrong with it, and the
 * button that makes it real.
 */
import { useReactFlow } from '@xyflow/react'
import { ArrowRight, Cable, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@pairlens/ui/components/ui/popover'

import { useFlowActions, useFlowState } from './flow-editor'
import type { CSSProperties, ReactNode } from 'react'
import type { GraphStep } from '@/lib/assistant/graph-apply'
import { StepTile } from '@/components/builders/step-kinds'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import { stepTypeLabelById } from '@/lib/registry-labels'
import { countDiff, diffGraph } from '@/lib/steps/graph-diff'

export type FlowIssue = { stepId?: string; text: string }

const CHIP =
  'inline-flex h-[22px] cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-semibold outline-hidden focus-visible:ring-2 focus-visible:ring-ring'

export function FlowCommitBar({
  issues,
  describe,
  onCommit,
  children,
}: {
  /** What keeps it from being saved. */
  issues: Array<FlowIssue>
  /** A step's settings on one line. */
  describe: (step: GraphStep) => string
  onCommit: () => void
  /** Next to the state, at the left. */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const flow = useReactFlow()
  const { rules, reset, select } = useFlowActions()
  const { steps, edges, saved } = useFlowState()
  const [reviewing, setReviewing] = useState(false)
  // What pops up is drawn outside the page, where its colour is not set.
  const section = {
    '--section': `var(--section-${rules.scope})`,
  } as CSSProperties

  const diff = useMemo(
    () => diffGraph(saved, { steps, edges }),
    [saved, steps, edges],
  )
  const changes = countDiff(diff)

  const nameOf = (step: { type: string }) =>
    stepTypeLabelById(t, rules.scope, step.type, rules.define(step.type)?.label)
  const everyStep = [...steps, ...saved.steps]
  const nameById = (id: string) => {
    const step = everyStep.find((one) => one.id === id)
    return step ? nameOf(step) : id
  }
  const goTo = (stepId: string) => {
    select([stepId])
    void flow.fitView({
      nodes: [{ id: stepId }],
      maxZoom: 1,
      duration: prefersReducedMotion() ? 0 : 260,
    })
  }

  return (
    <div className="flex h-14 shrink-0 items-center gap-1.5 pr-2.5 pl-4">
      <span
        className={cn(
          CHIP,
          'cursor-default',
          changes > 0 ? 'bg-caution text-background' : 'bg-raised',
        )}
      >
        {changes > 0
          ? t('flow.pendingChange', { count: changes })
          : t('flow.noChanges')}
      </span>
      {issues.length > 0 ? (
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                className={cn(CHIP, 'bg-raised text-caution hover:bg-key')}
              />
            }
          >
            <TriangleAlert className="size-3.5" strokeWidth={2.5} />
            {t('flow.issue', { count: issues.length })}
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="start"
            className="w-80 gap-1 p-2"
            style={section}
          >
            {issues.map((issue, index) => {
              const { stepId } = issue
              const step = steps.find((one) => one.id === stepId)
              return (
                <button
                  key={index}
                  type="button"
                  disabled={!step}
                  onClick={() => step && goTo(step.id)}
                  className="flex cursor-pointer items-start gap-2.5 rounded-chip p-2 text-left text-[13px] leading-snug outline-hidden hover:bg-raised focus-visible:bg-raised disabled:cursor-default disabled:hover:bg-transparent"
                >
                  {step ? (
                    <StepTile
                      type={step.type}
                      definition={rules.define(step.type)}
                      size="sm"
                    />
                  ) : (
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-caution" />
                  )}
                  <span className="min-w-0 self-center">
                    {step ? (
                      <b className="font-semibold">{nameOf(step)}: </b>
                    ) : null}
                    {issue.text}
                  </span>
                </button>
              )
            })}
          </PopoverContent>
        </Popover>
      ) : null}
      {children}

      <span className="flex-1" />

      <Popover open={reviewing && changes > 0} onOpenChange={setReviewing}>
        <PopoverTrigger
          render={<Button variant="ghost" size="lg" disabled={changes === 0} />}
        >
          {t('flow.review')}
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="end"
          sideOffset={12}
          className="max-h-[min(420px,var(--available-height))] w-[360px] gap-1 overflow-y-auto p-3"
          style={section}
        >
          <PopoverTitle className="px-1 pb-1.5 text-[15px] font-semibold">
            {t('flow.reviewTitle', { count: changes })}
          </PopoverTitle>
          {diff.addedSteps.map((step) => (
            <Change
              key={step.id}
              tile={<Tile step={step} />}
              name={t('flow.addedStep', { step: nameOf(step) })}
              detail={describe(step)}
            />
          ))}
          {diff.modifiedSteps.map(({ before, after }) => (
            <Change
              key={after.id}
              tile={<Tile step={after} />}
              name={nameOf(after)}
              detail={
                <>
                  <span className="line-through opacity-70">
                    {describe(before)}
                  </span>
                  <ArrowRight className="size-3.5 shrink-0" />
                  <span className="font-medium text-foreground">
                    {describe(after)}
                  </span>
                </>
              }
            />
          ))}
          {diff.removedSteps.map((step) => (
            <Change
              key={step.id}
              tile={<Tile step={step} faded />}
              name={t('flow.removedStep', { step: nameOf(step) })}
              detail={describe(step)}
            />
          ))}
          {diff.addedEdges.map((edge) => (
            <Change
              key={edge.id}
              name={t('flow.addedConnection')}
              detail={
                <Way from={nameById(edge.source)} to={nameById(edge.target)} />
              }
            />
          ))}
          {diff.removedEdges.map((edge) => (
            <Change
              key={edge.id}
              name={t('flow.removedConnection')}
              detail={
                <Way from={nameById(edge.source)} to={nameById(edge.target)} />
              }
            />
          ))}
          {diff.movedSteps.map((step) => (
            <Change
              key={step.id}
              tile={<Tile step={step} />}
              name={nameOf(step)}
              detail={t('flow.movedStep')}
            />
          ))}
        </PopoverContent>
      </Popover>
      <Button
        variant="ghost"
        size="lg"
        disabled={changes === 0}
        onClick={reset}
      >
        {t('flow.discard')}
      </Button>
      <Button
        size="lg"
        className="disabled:bg-raised disabled:text-muted-foreground disabled:opacity-70"
        disabled={changes === 0 || issues.length > 0}
        onClick={() => {
          setReviewing(false)
          onCommit()
        }}
      >
        {t('flow.commit')}
      </Button>
    </div>
  )
}

function Tile({ step, faded }: { step: GraphStep; faded?: boolean }) {
  const { rules } = useFlowActions()
  return (
    <StepTile
      type={step.type}
      definition={rules.define(step.type)}
      size="sm"
      className={faded ? 'opacity-45' : undefined}
    />
  )
}

function Way({ from, to }: { from: string; to: string }) {
  return (
    <>
      <span className="truncate">{from}</span>
      <ArrowRight className="size-3.5 shrink-0" />
      <span className="truncate">{to}</span>
    </>
  )
}

function Change({
  tile,
  name,
  detail,
}: {
  tile?: ReactNode
  name: string
  detail?: ReactNode
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-chip bg-raised p-2">
      {tile ?? (
        <span className="flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-(--section) text-ink">
          <Cable className="size-3.5" strokeWidth={2.25} />
        </span>
      )}
      <div className="min-w-0 flex-1 text-[13px] leading-[1.3]">
        <div className="truncate font-semibold">{name}</div>
        {detail ? (
          <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            {detail}
          </div>
        ) : null}
      </div>
    </div>
  )
}
