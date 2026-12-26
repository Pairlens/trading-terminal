// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The steps a workflow is made of, as they stand on the canvas.
 *
 * Each says what it does in the number you drag and the words around it. The
 * settings are the engine's (`packages/workflow-engine/src/core-steps.ts`);
 * nothing in here decides what a step does.
 */
import { useTranslation } from 'react-i18next'

import { usePlanOrder } from './plan-context'
import type { NodeProps } from '@xyflow/react'
import type { NodeChoice } from '@/components/flow/flow-node'
import type { CheckType, LimitMode } from '@/lib/workflows/step-modes'
import { useFlowState } from '@/components/flow/flow-editor'
import {
  FlowNode,
  NodeFigure,
  NodeNote,
  NodeNumber,
  NodeShare,
  NodeWord,
  useNodeData,
} from '@/components/flow/flow-node'
import { quoteOf } from '@/lib/bots/quote-money'
import { readNumber } from '@/lib/read-number'
import { checkIn, exitIn, limitIn, priceStep } from '@/lib/workflows/step-modes'
import { percentText, plainNumber, stepNumber } from '@/lib/workflows/step-text'

const num = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

export function TriggerStep(node: NodeProps) {
  const { t } = useTranslation()
  return (
    <FlowNode node={node}>
      <NodeNote>{t('workflows.node.start')}</NodeNote>
    </FlowNode>
  )
}

// ── Orders ───────────────────────────────────────────────────────────

/** Which side it trades and how much, the same for both kinds of order. */
function OrderSize({ node }: { node: NodeProps }) {
  const { t } = useTranslation()
  const { data } = node
  const { onStart, write, change } = useNodeData(node.id)
  const plan = usePlanOrder()
  const fixed = data.sizeMode === 'absolute'
  const size = num(data.size, 100)

  const side = (
    <NodeWord
      label={t('workflows.steps.sideLabel')}
      value={String(data.side ?? 'inherit')}
      options={(['opposite', 'inherit', 'sell', 'buy'] as const).map(
        (value) => ({
          value: value,
          label: t(`workflows.steps.side.${value}`),
          hint:
            value === 'opposite'
              ? t('workflows.node.oppositeHint')
              : value === 'inherit'
                ? t('workflows.node.inheritHint')
                : undefined,
        }),
      )}
      onChange={(next) => change({ side: next })}
      className="font-semibold"
    />
  )
  const mode = (
    <NodeWord
      label={t('workflows.steps.sizeLabel')}
      value={fixed ? 'absolute' : 'percent'}
      options={[
        { value: 'percent', label: t('workflows.node.ofTheOrder') },
        { value: 'absolute', label: t('workflows.node.fixedAmount') },
      ]}
      onChange={(next) => {
        // The same size said the other way, for the order in the example.
        const units = plan && plan.entry > 0 ? plan.value / plan.entry : 0
        change({
          sizeMode: next,
          size:
            units <= 0
              ? next === 'percent'
                ? 100
                : size
              : next === 'percent'
                ? Math.min(100, Math.max(1, Math.round((size / units) * 100)))
                : Number(((units * size) / 100).toPrecision(3)),
        })
      }}
    />
  )

  if (fixed)
    return (
      <div className="mt-3">
        <div className="flex items-center justify-between gap-2">
          {side}
          <NodeFigure
            label={t('workflows.steps.sizeLabel')}
            value={size}
            text={plainNumber(size)}
            read={readNumber}
            min={priceStep(size)}
            typedMin={1e-8}
            step={priceStep(size)}
            onStart={onStart}
            onChange={(next) => write({ size: next })}
          />
        </div>
        {mode}
      </div>
    )
  return (
    <>
      <NodeShare
        name={side}
        label={t('workflows.steps.sizeLabel')}
        value={size}
        onStart={onStart}
        onChange={(next) => write({ size: next })}
      />
      {mode}
    </>
  )
}

export function MarketOrderStep(node: NodeProps) {
  return (
    <FlowNode node={node}>
      <OrderSize node={node} />
    </FlowNode>
  )
}

export function LimitOrderStep(node: NodeProps) {
  const { t } = useTranslation()
  const { data } = node
  const { onStart, write, change } = useNodeData(node.id)
  const plan = usePlanOrder()
  const entry = plan?.entry ?? 0
  const mode = (data.priceMode as LimitMode | undefined) ?? 'offset-percent'
  const value = num(data.priceValue, 0)
  const quote = quoteOf(plan?.pair ?? '')

  const modes: Array<NodeChoice<LimitMode>> = [
    {
      value: 'offset-percent',
      label: t('workflows.node.percentFromPrice'),
      short: t('workflows.node.fromPrice'),
    },
    {
      value: 'offset-absolute',
      label: t('workflows.node.distanceFromPrice'),
      short: quote
        ? t('workflows.node.unitFromPrice', { unit: quote })
        : t('workflows.node.fromPrice'),
    },
    { value: 'absolute', label: t('workflows.node.fixedPrice') },
  ]
  return (
    <FlowNode node={node}>
      <NodeNumber
        label={t('workflows.steps.priceLabel')}
        value={value}
        text={stepNumber(node)}
        read={readNumber}
        step={
          mode === 'offset-percent'
            ? 0.5
            : priceStep(mode === 'absolute' ? value : entry || Math.abs(value))
        }
        min={
          mode === 'offset-percent' ? -50 : mode === 'absolute' ? 0 : undefined
        }
        max={mode === 'offset-percent' ? 50 : undefined}
        typedMin={mode === 'offset-percent' ? -99 : undefined}
        soft
        onStart={onStart}
        onChange={(next) => write({ priceValue: next })}
      />
      <NodeWord
        label={t('workflows.steps.priceLabel')}
        value={mode}
        options={modes}
        onChange={(next) =>
          change({
            priceMode: next,
            priceValue: limitIn(next, mode, value, entry),
          })
        }
      />
      <OrderSize node={node} />
    </FlowNode>
  )
}

// ── Exits ────────────────────────────────────────────────────────────

function ExitStep({ node, wins }: { node: NodeProps; wins: boolean }) {
  const { t } = useTranslation()
  const { data } = node
  const { onStart, write, change } = useNodeData(node.id)
  const plan = usePlanOrder()
  const mode = data.triggerMode === 'absolute' ? 'absolute' : 'percent'
  const value = num(data.triggerValue, wins ? 5 : 3)
  const percent = mode === 'percent'
  // The number reads "-3%" and holds 3, so dragging right makes it smaller.
  const sign = percent && !wins ? -1 : 1

  return (
    <FlowNode node={node}>
      <NodeNumber
        label={t('workflows.steps.triggerWhenPrice')}
        value={value * sign}
        text={stepNumber(node)}
        read={(typed) => {
          const next = readNumber(typed)
          // "3" and "-3" both mean three percent under it.
          return next === null ? null : Math.abs(next) * sign
        }}
        step={percent ? 0.5 : priceStep(value)}
        min={percent ? (wins ? 0.5 : -95) : 0}
        max={percent ? (wins ? 100 : -0.5) : undefined}
        typedMin={percent && wins ? 0.01 : undefined}
        soft
        onStart={onStart}
        onChange={(next) =>
          write({ triggerValue: Math.max(0.01, Math.abs(next)) })
        }
      />
      <NodeWord
        label={t('workflows.steps.triggerWhenPrice')}
        value={mode}
        options={[
          { value: 'percent', label: t('workflows.node.fromEntry') },
          { value: 'absolute', label: t('workflows.node.fixedPrice') },
        ]}
        onChange={(next) =>
          change({
            triggerMode: next,
            triggerValue: exitIn(next, value, {
              entry: plan?.entry ?? 0,
              side: plan?.side ?? 'buy',
              wins,
            }),
          })
        }
      />
      <NodeShare
        name={<span>{t('workflows.node.close')}</span>}
        label={t('workflows.node.closeLabel')}
        value={num(data.sizePercent, 100)}
        onStart={onStart}
        onChange={(next) => write({ sizePercent: next })}
      />
      {data.orderType === 'limit' ? (
        <NodeNote>
          {t('workflows.node.asLimit', {
            price: plainNumber(num(data.limitPrice, 0)),
          })}
        </NodeNote>
      ) : null}
    </FlowNode>
  )
}

export function TakeProfitStep(node: NodeProps) {
  return <ExitStep node={node} wins />
}

export function StopLossStep(node: NodeProps) {
  return <ExitStep node={node} wins={false} />
}

// ── Decisions ────────────────────────────────────────────────────────

export function ConditionStep(node: NodeProps) {
  const { t } = useTranslation()
  const { data } = node
  const { onStart, write, change } = useNodeData(node.id)
  const plan = usePlanOrder()
  const type = (data.conditionType as CheckType | undefined) ?? 'price-above'
  const value = num(data.value, 0)
  const percent = type === 'percent-change'

  const types: Array<NodeChoice<CheckType>> = [
    {
      value: 'percent-change',
      label: t('workflows.node.moved'),
      short:
        value < 0 ? t('workflows.node.movedDown') : t('workflows.node.movedUp'),
    },
    {
      value: 'price-above',
      label: t('workflows.node.above'),
      short: t('workflows.node.aboveShort'),
    },
    {
      value: 'price-below',
      label: t('workflows.node.below'),
      short: t('workflows.node.belowShort'),
    },
  ]
  return (
    <FlowNode
      node={node}
      outputs={[
        { id: 'pass', label: t('flow.yes') },
        { id: 'fail', label: t('flow.no') },
      ]}
    >
      <NodeNumber
        label={t('workflows.steps.condition.typeLabel')}
        value={value}
        text={percent ? percentText(value) : plainNumber(value)}
        read={readNumber}
        step={percent ? 0.5 : priceStep(value)}
        min={percent ? -50 : 0}
        max={percent ? 50 : undefined}
        typedMin={percent ? -99 : undefined}
        soft
        onStart={onStart}
        onChange={(next) =>
          // Zero percent is no move at all: step over it.
          write({
            value: percent && next === 0 ? (value > 0 ? -0.5 : 0.5) : next,
          })
        }
      />
      <NodeWord
        label={t('workflows.steps.condition.typeLabel')}
        value={type}
        options={types}
        onChange={(next) =>
          change({
            conditionType: next,
            value: checkIn(next, type, value, plan?.entry ?? 0),
          })
        }
      />
    </FlowNode>
  )
}

export function SplitStep(node: NodeProps) {
  const { t } = useTranslation()
  const { onStart, write } = useNodeData(node.id)
  const { edges } = useFlowState()
  const branches = Math.round(num(node.data.branches, 2))
  // A branch that leads somewhere cannot be dragged away.
  const used = edges
    .filter((edge) => edge.source === node.id)
    .map((edge) => Number(edge.sourceHandle?.split('-').at(1) ?? 0) + 1)

  return (
    <FlowNode
      node={node}
      outputs={Array.from({ length: branches }, (_, index) => ({
        id: `branch-${index}`,
      }))}
    >
      <NodeNumber
        label={t('workflows.steps.split.branchesLabel')}
        value={branches}
        text={String(branches)}
        read={readNumber}
        kind="int"
        min={Math.max(2, ...used)}
        max={8}
        step={1}
        pixels={20}
        onStart={onStart}
        onChange={(next) => write({ branches: next })}
      />
      <NodeNote>{t('workflows.node.branches')}</NodeNote>
    </FlowNode>
  )
}

export function WaitStep(node: NodeProps) {
  const { t } = useTranslation()
  const { onStart, write, change } = useNodeData(node.id)
  const duration = num(node.data.duration, 5)
  return (
    <FlowNode node={node}>
      <NodeNumber
        label={t('workflows.steps.wait.durationLabel')}
        value={duration}
        text={plainNumber(duration)}
        read={readNumber}
        min={1}
        max={240}
        step={1}
        pixels={6}
        soft
        onStart={onStart}
        onChange={(next) => write({ duration: next })}
      />
      <NodeWord
        label={t('workflows.steps.wait.durationLabel')}
        value={String(node.data.unit ?? 'seconds')}
        options={[
          { value: 'seconds', label: t('workflows.steps.wait.unitSeconds') },
          { value: 'minutes', label: t('workflows.steps.wait.unitMinutes') },
          { value: 'hours', label: t('workflows.steps.wait.unitHours') },
        ]}
        onChange={(next) => change({ unit: next })}
      />
    </FlowNode>
  )
}
