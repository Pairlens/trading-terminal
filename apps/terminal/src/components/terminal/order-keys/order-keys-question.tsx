// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Asked once per device, before a key may send an order.
 *
 * The press that opened it sends nothing, whatever the answer: it was a press
 * by somebody who had not said yes yet.
 */
import { useTranslation } from 'react-i18next'
import { Dialog } from '@pairlens/ui/components/ui/dialog'
import { Kbd } from '@pairlens/ui/components/ui/kbd'

import {
  Moment,
  MomentActions,
  MomentButton,
  MomentText,
  MomentTitle,
} from '@/components/chrome/moment'
import { useKeybindingLabels } from '@/hooks/use-keybindings'
import { track } from '@/lib/analytics-events'
import { toast } from '@/lib/messages'
import { AMOUNT_COMMANDS, turnOnOrderKeys } from '@/lib/orders/order-keys'

export function OrderKeysQuestion({
  from,
  onClose,
}: {
  from: 'key' | 'settings'
  onClose: () => void
}) {
  const { t } = useTranslation()
  const keysOf = useKeybindingLabels()

  const answer = async (yes: boolean) => {
    // First, because "Before you trade" may have to open in its place.
    onClose()
    const on = yes && (await turnOnOrderKeys())
    track('order_keys_asked', { from, turned_on: on })
    if (!on) return
    toast.success(t('orderKeys.onTitle'), {
      description: t('orderKeys.onText'),
    })
  }

  const rows = [
    { does: t('terminal.trade.buy'), keys: [keysOf('trade.buy')] },
    { does: t('terminal.trade.sell'), keys: [keysOf('trade.sell')] },
    {
      does: t('settings.keyboard.commands.cancelOrders'),
      keys: [keysOf('trade.cancelOrders')],
    },
    { does: t('orderKeys.quickAmounts'), keys: AMOUNT_COMMANDS.map(keysOf) },
  ]
    .map((row) => ({ ...row, keys: row.keys.filter(Boolean) }))
    .filter((row) => row.keys.length > 0)

  return (
    <Dialog open onOpenChange={(open) => !open && void answer(false)}>
      <Moment>
        <MomentTitle>{t('orderKeys.askTitle')}</MomentTitle>
        <MomentText>{t('orderKeys.askText')}</MomentText>
        <dl className="mt-5 grid gap-2.5 rounded-[14px] bg-well px-4 py-3.5 text-[15px] font-medium">
          {rows.map(({ does, keys }) => (
            <div key={does} className="flex items-center justify-between gap-4">
              <dt className="min-w-0">{does}</dt>
              <dd className="flex shrink-0 gap-2">
                {keys.map((key) => (
                  <Kbd key={key}>{key}</Kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[13px] leading-[1.42] text-pretty text-muted-foreground">
          {t('orderKeys.askLimits')}
        </p>
        <MomentActions>
          <MomentButton onClick={() => void answer(true)}>
            {t('orderKeys.turnOn')}
          </MomentButton>
          <MomentButton second onClick={() => void answer(false)}>
            {t('tradingGate.notNow')}
          </MomentButton>
        </MomentActions>
      </Moment>
    </Dialog>
  )
}
