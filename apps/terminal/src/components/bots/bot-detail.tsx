// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { memo, useCallback, useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Trash2, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'
import { Button } from '@pairlens/ui/components/ui/button'

import { formatQuantity, pnlClass, statusLabelKey } from './bot-display'
import { BotLedger } from './bot-ledger'
import { BotRecord } from './bot-record'
import { summarizeBotTrades } from './bot-series'
import { BotSettings, stoppedBy } from './bot-settings'
import { ModeTag } from './mode-tag'
import type { BotDefinition } from '@pairlens/bot-engine/types'
import type { BotRunState, BotTrade } from '@/stores/bot-runs-store'
import { PAGE_COLUMN_FLUSH } from '@/components/chrome/page-chrome'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { isScriptMissing } from '@/lib/bots/bot-script-link'
import { quoteMoney, quoteOf } from '@/lib/bots/quote-money'
import { formatTokenPrice } from '@/lib/format-price'
import { shortMoment } from '@/lib/format-time'
import { emptyRunState, useBotRunsStore } from '@/stores/bot-runs-store'
import { useBotsStore } from '@/stores/bots-store'
import { useIndicatorScriptsStore } from '@/stores/indicator-scripts-store'

/** More pips than this stop being countable, so the oldest ones go first. */
const PIPS = 40

/**
 * Everything one bot has done and every knob it exposes.
 *
 * What it is and what it made run across the top, the record fills the middle,
 * and what can be changed stands beside it: the most common reason to change a
 * guard is a trade you just did not like, and a page of settings elsewhere
 * would take that trade off the screen.
 *
 * There is deliberately no on/off switch here. The row in the list owns it,
 * and a second switch for the same bot two inches away asks whether they are
 * the same thing.
 */
export function BotDetail({
  bot,
  onRequestArm,
}: {
  bot: BotDefinition
  /** Opens the live-arming flow; promotion never happens inline. */
  onRequestArm: (bot: BotDefinition) => void
}) {
  const { t } = useTranslation()
  const deleteBot = useBotsStore((s) => s.deleteBot)
  const resetRun = useBotRunsStore((s) => s.resetRun)
  const script = useIndicatorScriptsStore((s) =>
    s.scripts.find((entry) => entry.id === bot.scriptId),
  )
  // Distinct from `!script`: before the store has read localStorage every bot
  // looks scriptless, and that must not be reported as a deleted strategy.
  const scriptMissing = useIndicatorScriptsStore((s) =>
    isScriptMissing(s, bot.scriptId),
  )
  const { markets } = useAvailableMarkets()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [hot, setHot] = useState<string | null>(null)

  // Select the stored entry, not `getRun()`: the latter mints a fresh object
  // on every call, which useSyncExternalStore would read as an endless stream
  // of new snapshots.
  const storedRun = useBotRunsStore((s) => s.runs[bot.id])
  const run = useMemo(
    () => storedRun ?? emptyRunState(bot.id),
    [storedRun, bot.id],
  )
  const venueLabel =
    markets.find((m) => m.value === bot.market)?.label ??
    bot.market.toUpperCase()

  const limit = stoppedBy(bot, run)
  const haltedAt =
    limit === null
      ? null
      : (run.events.find((event) => event.kind === 'guard-blocked')?.ts ?? null)
  const stopText = t(
    limit === 'maxDailyLossPercent'
      ? 'botsPage.write.stoppedByLoss'
      : 'botsPage.write.stoppedByStreak',
  )
  const stopped = useMemo(
    () => (haltedAt === null ? null : { at: haltedAt, text: stopText }),
    [haltedAt, stopText],
  )
  const askDelete = useCallback(() => setConfirmDelete(true), [])

  return (
    // A container query, not a viewport one: this sits beside a list and a
    // rail whose widths the viewport says nothing about.
    <div className="@container/bot min-h-0 min-w-0 flex-1 overflow-y-auto rounded-board [scrollbar-width:none]">
      <div className="grid min-h-full grid-cols-[minmax(0,1fr)] gap-2.5 @min-[52rem]/bot:h-full @min-[52rem]/bot:min-h-[760px] @min-[52rem]/bot:grid-cols-[minmax(0,1fr)_288px]">
        <div className="flex min-h-0 min-w-0 flex-col gap-2.5">
          <Head bot={bot} run={run} limit={limit} />

          {scriptMissing ? <Orphaned onDelete={askDelete} /> : null}

          <section
            className={cn(
              PAGE_COLUMN_FLUSH,
              'h-auto min-h-[360px] flex-[3_1_0%] py-3 pl-[18px]',
            )}
          >
            <BotRecord
              bot={bot}
              run={run}
              venueLabel={venueLabel}
              stopped={stopped}
              hot={hot}
              onHot={setHot}
            />
          </section>

          <Summary trades={run.trades} quote={quoteOf(bot.pair)} />

          <section
            className={cn(
              PAGE_COLUMN_FLUSH,
              'h-auto min-h-[200px] flex-[1.6_1_0%] @max-[52rem]/bot:max-h-[420px]',
            )}
          >
            <BotLedger
              pair={bot.pair}
              trades={run.trades}
              events={run.events}
              hot={hot}
              onHot={setHot}
            />
          </section>
        </div>

        <aside
          className={cn(
            PAGE_COLUMN_FLUSH,
            'block h-auto overflow-y-auto p-[18px] [scrollbar-width:none]',
          )}
        >
          <BotSettings
            bot={bot}
            run={run}
            script={script}
            scriptMissing={scriptMissing}
            venueLabel={venueLabel}
            onRequestArm={() => onRequestArm(bot)}
            onDelete={askDelete}
          />
        </aside>
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('botsPage.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('botsPage.deleteDescription', { name: bot.name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                // The run log is a record of THIS bot; nothing else can read
                // it once the definition is gone, so it goes too.
                deleteBot(bot.id)
                resetRun(bot.id)
                setConfirmDelete(false)
              }}
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/** What it is, what it holds now, and what it has made. */
function Head({
  bot,
  run,
  limit,
}: {
  bot: BotDefinition
  run: BotRunState
  limit: ReturnType<typeof stoppedBy>
}) {
  const { t, i18n } = useTranslation()
  const [base] = bot.pair.split('-')
  const quote = quoteOf(bot.pair)
  const { position } = run
  const since = run.trades.at(-1)?.entryTs ?? run.startedAt
  const attention =
    bot.needsRearm === true ||
    run.status === 'halted' ||
    run.status === 'waiting-unlock'

  // One sentence. A reason to stop outranks what it holds, and what it holds
  // outranks the fact that it holds nothing.
  const reason =
    limit !== null
      ? t(
          limit === 'maxDailyLossPercent'
            ? 'botsPage.page.haltedLoss'
            : 'botsPage.page.haltedStreak',
        )
      : (run.statusDetail ?? null)

  return (
    <section className="grid shrink-0 grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-4 rounded-board bg-card px-[22px] pt-5 pb-[18px]">
      <PairAvatar base={base} className="size-[52px]" />
      <div className="min-w-0">
        <h1 className="truncate pb-[0.08em] font-display text-[clamp(26px,4cqi,38px)] leading-none font-bold tracking-[-0.055em]">
          {bot.name}
        </h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-[1.35] text-muted-foreground">
          <ModeTag mode={bot.mode} />
          <b
            className={cn(
              'font-semibold text-foreground',
              run.status === 'error' && 'text-destructive',
              attention && 'text-caution',
            )}
          >
            {/* A bot awaiting re-arm reads as "Stopped" otherwise, which is
                true but hides the part that needs a decision. */}
            {bot.needsRearm
              ? t('botsPage.page.waitsForRearm')
              : t(statusLabelKey(run.status))}
          </b>
          {reason ? <span className="text-pretty">{reason}</span> : null}
          {position ? (
            <span className="tabular-nums">
              {t(
                position.side === 'long'
                  ? 'botsPage.page.holdsLong'
                  : 'botsPage.page.holdsShort',
                {
                  size: formatQuantity(position.quantity),
                  base,
                  price: formatTokenPrice(position.entryPrice),
                },
              )}{' '}
              <span className={pnlClass(run.unrealizedPnl)}>
                {t('botsPage.page.soFar', {
                  amount: quoteMoney(run.unrealizedPnl, quote, {
                    signed: true,
                  }),
                })}
              </span>
            </span>
          ) : reason ? null : (
            <span>
              {run.status === 'running'
                ? t('botsPage.page.flatWaiting')
                : t('botsPage.flat')}
            </span>
          )}
        </div>
      </div>
      <div className="text-right">
        <p
          className={cn(
            'font-display text-[clamp(34px,6.4cqi,60px)] leading-[0.9] font-bold tracking-[-0.065em] tabular-nums',
            run.realizedPnl === 0
              ? 'text-foreground'
              : pnlClass(run.realizedPnl),
          )}
        >
          {quoteMoney(run.realizedPnl, quote, { signed: true })}
        </p>
        <p className="mt-2 text-[13px] text-muted-foreground">
          {since
            ? t('botsPage.page.realizedSince', {
                date: shortMoment(since, i18n.language),
              })
            : t('botsPage.realized')}
        </p>
      </div>
    </section>
  )
}

/**
 * Its strategy was deleted, so there is nothing left for it to run and nothing
 * that will ever start it again. The bot cannot be repaired (a new script with
 * the same name is a different script), so this says what happened and offers
 * the only two moves there are.
 */
function Orphaned({ onDelete }: { onDelete: () => void }) {
  const { t } = useTranslation()
  return (
    <section className="flex shrink-0 items-start gap-3 rounded-board bg-down-wash px-[22px] py-4">
      <TriangleAlert className="mt-px size-[18px] shrink-0 text-destructive" />
      <div className="min-w-0">
        <p className="text-[15px] font-semibold">
          {t('botsPage.scriptMissingTitle')}
        </p>
        <p className="mt-1 max-w-[72ch] text-[13px] leading-[1.45] text-pretty text-muted-foreground">
          {t('botsPage.scriptMissingDetail')}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="destructive" onClick={onDelete}>
            <Trash2 />
            {t('botsPage.scriptMissingDelete')}
          </Button>
          <Button
            variant="secondary"
            nativeButton={false}
            render={<Link to="/indicators" />}
          >
            {t('botsPage.openIndicators')}
          </Button>
        </div>
      </div>
    </section>
  )
}

/** One pip per trade, then the figures the pips cannot show. */
const Summary = memo(function Summary({
  trades,
  quote,
}: {
  trades: Array<BotTrade>
  quote: string
}) {
  const { t } = useTranslation()
  const sum = useMemo(() => summarizeBotTrades(trades), [trades])
  const pips = trades.slice(0, PIPS).reverse()
  const none = sum.closed === 0
  const money = (value: number) => quoteMoney(value, quote, { signed: true })
  return (
    <section className="grid shrink-0 grid-cols-2 gap-x-[18px] gap-y-3 rounded-board bg-card px-[22px] pt-3.5 pb-[15px] @min-[40rem]/bot:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
      <div className="min-w-0 @max-[40rem]/bot:col-span-2">
        <p className="truncate text-[12.5px] text-muted-foreground tabular-nums">
          {none && sum.open === 0
            ? t('botsPage.page.nothingClosed')
            : [
                t('botsPage.page.closed', { count: sum.closed }),
                sum.open > 0
                  ? t('botsPage.summaryOpen', { open: sum.open })
                  : null,
                none
                  ? null
                  : t('botsPage.page.wonLost', {
                      won: sum.wins,
                      lost: sum.losses,
                      share: `${Math.round(sum.winRate * 100)}%`,
                    }),
              ]
                .filter(Boolean)
                .join(', ')}
        </p>
        <div aria-hidden className="mt-1.5 flex h-[18px] gap-1">
          {pips.map((trade) => (
            <i
              key={trade.id}
              className={cn(
                'max-w-[22px] min-w-[3px] flex-1 rounded-[5px]',
                trade.pnl === null
                  ? 'bg-key'
                  : trade.pnl > 0
                    ? 'bg-up-fill'
                    : trade.pnl < 0
                      ? 'bg-down-fill'
                      : 'bg-raised',
              )}
            />
          ))}
          {pips.length === 0
            ? Array.from({ length: 6 }, (_, i) => (
                <i
                  key={i}
                  className="max-w-[22px] flex-1 rounded-[5px] bg-well"
                />
              ))
            : null}
        </div>
      </div>
      <Stat label={t('botsPage.summaryVolume')}>
        {sum.volume > 0 ? quoteMoney(sum.volume, quote, { whole: true }) : '--'}
      </Stat>
      <Stat
        label={t('botsPage.summaryAverage')}
        className={none ? undefined : pnlClass(sum.averagePnl)}
      >
        {none ? '--' : money(sum.averagePnl)}
      </Stat>
      <Stat
        label={t('botsPage.summaryBest')}
        className={sum.bestPnl > 0 ? 'text-up' : undefined}
      >
        {sum.bestPnl > 0 ? money(sum.bestPnl) : '--'}
      </Stat>
      <Stat
        label={t('botsPage.summaryWorst')}
        className={sum.worstPnl < 0 ? 'text-down' : undefined}
      >
        {sum.worstPnl < 0 ? money(sum.worstPnl) : '--'}
      </Stat>
    </section>
  )
})

function Stat({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: string
}) {
  return (
    <div className="min-w-0">
      <span className="block truncate text-[12.5px] text-muted-foreground">
        {label}
      </span>
      <b
        className={cn(
          'mt-1 block truncate font-display text-xl leading-tight font-semibold tracking-[-0.04em] tabular-nums',
          className,
        )}
      >
        {children}
      </b>
    </div>
  )
}
