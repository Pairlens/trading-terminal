// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The steps an alert flow is made of, as they stand on the canvas: what
 * happens, what has to be true as well, and where the message goes.
 *
 * The settings are the engine's (`packages/notification-engine/src/core-steps.ts`);
 * nothing in here decides when an alert rings.
 */
import { useTranslation } from 'react-i18next'
import { readLineTouch } from '@pairlens/notification-engine/line-touch'
import { PERCENT_WINDOWS } from '@pairlens/notification-engine/simple-alerts'

import type { NodeProps } from '@xyflow/react'
import type { NodeChoice } from '@/components/flow/flow-node'
import {
  FlowNode,
  NodeNote,
  NodeNumber,
  NodeSwitch,
  NodeText,
  NodeTrack,
  NodeWord,
  STEP_CONTROL,
  useNodeData,
} from '@/components/flow/flow-node'
import { useSystemNotificationPermission } from '@/hooks/use-system-notification-permission'
import { useTelegramConnection } from '@/hooks/use-telegram-connection'
import {
  clockHour,
  hourHere,
  moveText,
  timeframeMark,
} from '@/lib/notifications/step-text'
import { sayLine } from '@/lib/notifications/say-alert'
import { readNumber } from '@/lib/read-number'
import { priceStep } from '@/lib/workflows/step-modes'
import { plainNumber } from '@/lib/workflows/step-text'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'

const num = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d'] as const

/** The candle whose close sets it off. */
function Timeframe({ node }: { node: NodeProps }) {
  const { t } = useTranslation()
  const { change } = useNodeData(node.id)
  return (
    <NodeTrack
      label={t('notifications.node.timeframe')}
      value={String(node.data.timeframe ?? '1h')}
      options={TIMEFRAMES.map((value) => ({
        value: value,
        label: timeframeMark(value),
      }))}
      onChange={(timeframe) => change({ timeframe })}
    />
  )
}

/** A price, and the side of it that counts. */
function PriceLevel({ node }: { node: NodeProps }) {
  const { t } = useTranslation()
  const { onStart, write, change } = useNodeData(node.id)
  const price = num(node.data.price, 0)
  return (
    <>
      <NodeNumber
        label={t('notifications.node.price')}
        value={price}
        text={plainNumber(price)}
        read={readNumber}
        min={0}
        step={priceStep(price)}
        soft
        onStart={onStart}
        onChange={(next) => write({ price: next })}
      />
      <NodeTrack
        label={t('notifications.builder.direction')}
        value={node.data.direction === 'below' ? 'below' : 'above'}
        options={[
          { value: 'above', label: t('notifications.builder.above') },
          { value: 'below', label: t('notifications.builder.below') },
        ]}
        onChange={(direction) => change({ direction })}
      />
    </>
  )
}

/** A percentage, and which way it has to go. */
function MoveSize({ node }: { node: NodeProps }) {
  const { t } = useTranslation()
  const { onStart, write, change } = useNodeData(node.id)
  const percent = num(node.data.percent, 5)
  const direction = String(node.data.direction ?? 'either')
  // The number reads "-3%" and holds 3, so dragging right makes it smaller.
  const sign = direction === 'down' ? -1 : 1
  return (
    <>
      <NodeNumber
        label={t('notifications.node.percent')}
        value={percent * sign}
        text={moveText(percent, direction)}
        read={(typed) => {
          const next = readNumber(typed)
          return next === null ? null : Math.abs(next) * sign
        }}
        min={sign > 0 ? 0.1 : -50}
        max={sign > 0 ? 50 : -0.1}
        typedMin={sign > 0 ? 0.01 : undefined}
        step={0.1}
        soft
        onStart={onStart}
        onChange={(next) => write({ percent: Math.max(0.01, Math.abs(next)) })}
      />
      <NodeTrack
        label={t('notifications.builder.direction')}
        value={direction}
        options={[
          { value: 'up', label: t('notifications.builder.up') },
          { value: 'down', label: t('notifications.builder.down') },
          { value: 'either', label: t('notifications.builder.either') },
        ]}
        onChange={(next) => change({ direction: next })}
      />
    </>
  )
}

// ── Events ───────────────────────────────────────────────────────────

export function PriceAlertStep(node: NodeProps) {
  return (
    <FlowNode node={node}>
      <PriceLevel node={node} />
    </FlowNode>
  )
}

/** Something drawn on a chart. There is where it is moved, and not here. */
export function LineTouchStep(node: NodeProps) {
  const { t } = useTranslation()
  const line = readLineTouch(node.data)
  return (
    <FlowNode node={node}>
      <b className="block font-display text-[17px] leading-tight font-semibold tracking-[-0.03em] wrap-anywhere">
        {line ? sayLine(t, line) : t('notifications.node.lineGone')}
      </b>
      {line ? <NodeNote>{t('notifications.node.lineNote')}</NodeNote> : null}
    </FlowNode>
  )
}

export function PercentMoveStep(node: NodeProps) {
  const { t } = useTranslation()
  const { change } = useNodeData(node.id)
  return (
    <FlowNode node={node}>
      <MoveSize node={node} />
      <NodeTrack
        label={t('notifications.simple.within')}
        value={String(node.data.window ?? '1h')}
        options={PERCENT_WINDOWS.map((value) => ({
          value: value,
          label: timeframeMark(value),
        }))}
        onChange={(window) => change({ window })}
      />
    </FlowNode>
  )
}

export function OrderExecutedStep(node: NodeProps) {
  const { t } = useTranslation()
  const { change } = useNodeData(node.id)
  return (
    <FlowNode node={node}>
      <NodeTrack
        label={t('notifications.node.side')}
        value={String(node.data.side ?? 'any')}
        options={(['any', 'buy', 'sell'] as const).map((value) => ({
          value: value,
          label: t(
            `notifications.stepTypes.order-executed.fields.side.options.${value}`,
          ),
        }))}
        onChange={(side) => change({ side })}
      />
      <div className="mt-2">
        <NodeWord
          label={t('notifications.node.status')}
          value={String(node.data.status ?? 'any')}
          options={(['filled', 'partially_filled', 'any'] as const).map(
            (value) => ({
              value: value,
              label:
                value === 'any'
                  ? t('notifications.node.anyFill')
                  : t(
                      `notifications.stepTypes.order-executed.fields.status.options.${value}`,
                    ),
            }),
          )}
          onChange={(status) => change({ status })}
        />
      </div>
    </FlowNode>
  )
}

export function SignalGeneratedStep(node: NodeProps) {
  const { t } = useTranslation()
  const { change } = useNodeData(node.id)
  const wanted = String(node.data.signalType ?? '')
  const options: Array<NodeChoice<string>> = [
    { value: '', label: t('notifications.node.anySignal') },
    { value: 'breakout', label: t('notifications.node.signal.breakout') },
    {
      value: 'ema_pullback',
      label: t('notifications.node.signal.ema_pullback'),
    },
    {
      value: 'mean_reversion',
      label: t('notifications.node.signal.mean_reversion'),
    },
  ]
  // It used to be a field to type in, and a name nothing matches is a flow
  // that never rings. It has to be on screen to be put right.
  if (!options.some((option) => option.value === wanted))
    options.push({ value: wanted, label: wanted })
  return (
    <FlowNode node={node}>
      <Timeframe node={node} />
      <div className="mt-2">
        <NodeWord
          label={t('notifications.builder.steps.signalGenerated.signalType')}
          value={wanted}
          options={options}
          onChange={(signalType) => change({ signalType })}
        />
      </div>
    </FlowNode>
  )
}

export function IndicatorAlertStep(node: NodeProps) {
  const { t } = useTranslation()
  const { change } = useNodeData(node.id)
  return (
    <FlowNode node={node}>
      <Timeframe node={node} />
      <NodeText
        label={t('notifications.builder.steps.indicatorAlert.indicator')}
        placeholder={t(
          'notifications.builder.steps.indicatorAlert.anyIndicatorPlaceholder',
        )}
        value={String(node.data.indicator ?? '')}
        onCommit={(indicator) => change({ indicator })}
      />
      <NodeText
        label={t('notifications.builder.steps.indicatorAlert.condition')}
        placeholder={t(
          'notifications.builder.steps.indicatorAlert.anyConditionPlaceholder',
        )}
        value={String(node.data.condition ?? '')}
        onCommit={(condition) => change({ condition })}
      />
    </FlowNode>
  )
}

export function CandleCloseStep(node: NodeProps) {
  return (
    <FlowNode node={node}>
      <Timeframe node={node} />
    </FlowNode>
  )
}

// ── Conditions ───────────────────────────────────────────────────────

function useYesNo() {
  const { t } = useTranslation()
  return [
    { id: 'pass', label: t('flow.yes') },
    { id: 'fail', label: t('flow.no') },
  ]
}

export function PriceConditionStep(node: NodeProps) {
  return (
    <FlowNode node={node} outputs={useYesNo()}>
      <PriceLevel node={node} />
    </FlowNode>
  )
}

export function PercentChangeStep(node: NodeProps) {
  return (
    <FlowNode node={node} outputs={useYesNo()}>
      <MoveSize node={node} />
    </FlowNode>
  )
}

export function TimeWindowStep(node: NodeProps) {
  const { t } = useTranslation()
  const { onStart, write } = useNodeData(node.id)
  const start = num(node.data.startHour, 9)
  const end = num(node.data.endHour, 17)
  const hour = (key: 'startHour' | 'endHour', label: string, value: number) => (
    <NodeNumber
      half
      label={label}
      value={value}
      text={clockHour(value)}
      read={(typed) => readNumber(typed.split(':')[0])}
      kind="int"
      min={0}
      max={23}
      step={1}
      pixels={11}
      onStart={onStart}
      onChange={(next) => write({ [key]: next })}
    />
  )
  return (
    <FlowNode node={node} outputs={useYesNo()}>
      <div className="flex items-end gap-2.5">
        {hour(
          'startHour',
          t('notifications.builder.steps.timeWindow.start'),
          start,
        )}
        <span className="pb-2 font-display text-lg leading-none font-semibold opacity-70">
          {t('notifications.node.until')}
        </span>
        {hour('endHour', t('notifications.builder.steps.timeWindow.end'), end)}
        <span className="pb-2 text-[13px] leading-none font-semibold opacity-70">
          UTC
        </span>
      </div>
      <NodeNote>
        {t('notifications.node.yourTime', {
          from: hourHere(start),
          to: hourHere(end),
        })}
      </NodeNote>
    </FlowNode>
  )
}

// ── Channels ─────────────────────────────────────────────────────────

export function LocalToastStep(node: NodeProps) {
  const { t } = useTranslation()
  return (
    <FlowNode node={node}>
      <NodeNote>{t('notifications.node.inApp')}</NodeNote>
    </FlowNode>
  )
}

export function OsNotificationStep(node: NodeProps) {
  const { t } = useTranslation()
  const { change } = useNodeData(node.id)
  const { permission } = useSystemNotificationPermission()
  return (
    <FlowNode node={node}>
      <NodeSwitch
        label={t('notifications.builder.steps.osNotification.sound')}
        checked={node.data.sound !== false}
        onChange={(sound) => change({ sound })}
      />
      {permission === 'denied' ? (
        <NodeNote className="text-caution opacity-100">
          {t('notifications.simple.osBlocked')}
        </NodeNote>
      ) : permission === 'unsupported' ? (
        <NodeNote className="text-caution opacity-100">
          {t('settings.notifications.system.unsupportedHelp')}
        </NodeNote>
      ) : null}
    </FlowNode>
  )
}

export function WebhookStep(node: NodeProps) {
  const { t } = useTranslation()
  const { change } = useNodeData(node.id)
  const method = node.data.method === 'GET' ? 'GET' : 'POST'
  return (
    <FlowNode node={node}>
      <NodeText
        label={t('notifications.node.address')}
        placeholder="https://example.com/webhook"
        value={String(node.data.url ?? '')}
        onCommit={(url) => change({ url })}
      />
      <NodeTrack
        label={t('notifications.node.method')}
        value={method}
        options={[
          { value: 'POST', label: 'POST' },
          { value: 'GET', label: 'GET' },
        ]}
        onChange={(next) => change({ method: next })}
      />
      {/* A GET carries nothing. */}
      {method === 'POST' ? (
        <NodeSwitch
          label={t('notifications.node.withMessage')}
          checked={node.data.includePayload !== false}
          onChange={(includePayload) => change({ includePayload })}
        />
      ) : null}
    </FlowNode>
  )
}

const LINK =
  'mt-1.5 inline-flex cursor-pointer rounded-md text-left font-semibold underline underline-offset-3 outline-hidden focus-visible:ring-2 focus-visible:ring-current'

/**
 * The one channel that can be complete on the canvas and still deliver
 * nothing: the bot is connected in Settings, and its token stays on this
 * device. So the step says so and leads there.
 */
export function TelegramStep(node: NodeProps) {
  const { t } = useTranslation()
  const { change } = useNodeData(node.id)
  const connection = useTelegramConnection()
  const openSettings = useSettingsDialogStore((s) => s.open)
  const chatId = String(node.data.chatId ?? '')
  const linked = connection?.chat?.title ?? ''
  const toSettings = (label: string) => (
    <button
      type="button"
      className={`${STEP_CONTROL} ${LINK}`}
      onClick={() => openSettings('notifications')}
    >
      {label}
    </button>
  )

  if (!connection)
    return (
      <FlowNode node={node}>
        <NodeNote>
          {t('notifications.builder.steps.telegram.notConnected')}
        </NodeNote>
        {toSettings(t('notifications.builder.steps.telegram.connect'))}
      </FlowNode>
    )
  return (
    <FlowNode node={node}>
      <NodeNote className="truncate">@{connection.botUsername}</NodeNote>
      <NodeText
        label={t('notifications.builder.steps.telegram.chatId')}
        placeholder={
          linked || t('notifications.builder.steps.telegram.noChatLinked')
        }
        value={chatId}
        onCommit={(next) => change({ chatId: next })}
      />
      {!chatId && !linked
        ? toSettings(t('notifications.builder.steps.telegram.linkChat'))
        : null}
      <NodeSwitch
        label={t('notifications.builder.steps.telegram.silent')}
        checked={node.data.silent === true}
        onChange={(silent) => change({ silent })}
      />
    </FlowNode>
  )
}
