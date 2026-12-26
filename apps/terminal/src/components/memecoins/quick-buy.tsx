// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Buying straight from a row, and how much one press spends. */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Zap } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { Input } from '@pairlens/ui/components/ui/input'
import { Spinner } from '@pairlens/ui/components/ui/spinner'
import type { LaunchpadToken } from '@pairlens/shared/instrument-types'

import type { useQuickBuy } from '@/hooks/use-quick-buy'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { useHoldConfirm } from '@/hooks/use-trade-confirm'
import { QUICK_BUY_CHIPS_SOL } from '@/lib/memecoins/board-prefs'
import { tradeHoldMs } from '@/lib/settings/trade-confirm'

/**
 * The bolt. One press buys the column's amount of this token through the
 * guarded order path, with the same gesture the ticket uses: press and hold
 * by default, a single click if the trader chose that in Settings › Risk.
 * A bolt on a device with no Solana wallet still answers: it explains and
 * points at Accounts, rather than sitting disabled with no way to learn why.
 */
export function QuickBuyButton({
  className,
  quickBuy,
  sol,
  token,
}: {
  className?: string
  quickBuy: ReturnType<typeof useQuickBuy>
  sol: number
  token: LaunchpadToken
}) {
  const { t } = useTranslation()
  const busy = quickBuy.isBuying(token.address)
  const ready = quickBuy.readiness === 'ready'
  const { controlProps, fillProps } = useHoldConfirm({
    holdMs: tradeHoldMs(true),
    busy,
    onConfirm: () => {
      if (!ready) {
        quickBuy.explain()
        return
      }
      void quickBuy.buy(token, sol)
    },
  })
  const label = t('memecoins.quickBuy.buy', { symbol: token.symbol, sol })
  return (
    <button
      type="button"
      disabled={busy}
      {...controlProps}
      title={label}
      aria-label={label}
      className={cn(
        // In a row it waits quietly and turns into the buy button as the
        // pointer comes onto the row, which is when it can be pressed.
        'relative z-10 flex size-[38px] shrink-0 select-none items-center justify-center overflow-hidden rounded-[11px] bg-(--row-chip,var(--well)) text-up outline-none transition-[background-color,color,transform] duration-100 focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0.5 group-hover/row:bg-up-fill group-hover/row:text-money-ink',
        busy && 'bg-up-fill text-money-ink',
        className,
      )}
    >
      {fillProps ? <span {...fillProps} /> : null}
      <span className="relative">
        {busy ? (
          <Spinner className="size-4" />
        ) : (
          <Zap className="size-[17px]" strokeWidth={2} aria-hidden />
        )}
      </span>
    </button>
  )
}

/** The column's quick-buy amount, in SOL: five chips and a field. */
export function QuickBuyAmountDialog({
  open,
  onOpenChange,
  value,
  onChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: number
  onChange: (sol: number) => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(String(value))
  useEffect(() => {
    if (open) setDraft(String(value))
  }, [open, value])
  const commit = (sol: number) => {
    if (!(sol > 0) || !Number.isFinite(sol)) return
    onChange(sol)
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xs">
        <DialogHeader>
          <DialogTitle>{t('memecoins.quickBuy.amountTitle')}</DialogTitle>
          <DialogDescription>
            {t('memecoins.quickBuy.amountHint')}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <div className="flex gap-0.5">
            {QUICK_BUY_CHIPS_SOL.map((sol) => (
              <button
                key={sol}
                type="button"
                aria-pressed={Number(draft) === sol}
                className={cn(
                  PICK,
                  'flex-1 justify-center font-mono tabular-nums',
                  Number(draft) === sol && PICK_ON,
                )}
                onClick={() => commit(sol)}
              >
                {sol}
              </button>
            ))}
          </div>
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            step={0.01}
            className="font-mono tabular-nums"
            value={draft}
            aria-label={t('memecoins.quickBuy.amountLabel')}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit(Number(draft))
            }}
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => commit(Number(draft))}>
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
