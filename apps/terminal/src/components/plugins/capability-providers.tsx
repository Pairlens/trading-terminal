// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Who answers what: the Configuration tab.
 *
 * A row for each question that more than one plugin can answer, with the
 * plugins standing in the order they are asked. The questions with nothing to
 * choose are on the side, so that nobody looks for them in the list.
 */
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from '@tanstack/react-router'
import { ChevronDown, ChevronRight, KeyRound, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button, cn } from '@pairlens/ui'

import { AnswerLine } from './answer-line'
import { PluginMark } from './plugin-mark'
import { pluginShortName } from './plugin-names'
import { marketPlugin, whoAnswers } from './who-answers'
import type { ReactNode } from 'react'
import type { CapabilityId, PluginInstance } from '@pairlens/plugin-system'
import type {
  AnswerLine as AnswerLineOf,
  AnswerRow,
  WhoAnswers,
} from './who-answers'
import { venueClassVisual } from '@/components/omni-search/result-row'
import { HEADER_CHIP } from '@/components/chrome/header-chrome'
import { PICK } from '@/components/chrome/picks'
import { sectionFill } from '@/components/chrome/rail-chrome'
import {
  connectedAiProviders,
  resolveAiProvider,
  usePreferredAiProvider,
} from '@/lib/ai/preferred-provider'
import { track } from '@/lib/analytics-events'
import { usePairlens } from '@/lib/pairlens-provider'
import { resetAnswerOrders, setAnswerOrder } from '@/lib/plugins/answer-order'
import { capabilityDescription, capabilityLabel } from '@/lib/registry-labels'
import { useOptimisticSession } from '@/lib/session'
import { useAiSetupStore } from '@/stores/ai-setup-store'

type OnOrder = (
  capability: CapabilityId,
  market: string,
  ids: Array<string>,
) => void

const CARD = 'rounded-board bg-card px-6 py-[22px]'
const CARD_TITLE =
  'font-display text-[26px] leading-none font-semibold tracking-[-0.045em]'
const CARD_TEXT = 'mt-2 text-[14.5px] leading-[1.42] text-muted-foreground'

export function CapabilityProviders({ slot }: { slot: HTMLElement | null }) {
  const { t } = useTranslation()
  const { pluginManager, pluginStateVersion, notifyPluginStateChange } =
    usePairlens()
  const { session } = useOptimisticSession()
  const signedIn = session !== null
  const [said, setSaid] = useState('')

  const { answers, installed, anyOrder } = useMemo(() => {
    const plugins = pluginManager.getInstalledPlugins()
    return {
      installed: plugins,
      answers: whoAnswers(plugins, (capability, market) =>
        pluginManager.getUserOrder(capability, market),
      ),
      anyOrder: pluginManager.getUserOrders().length > 0,
    }
    // pluginStateVersion is the re-run trigger; manager reads are non-reactive
  }, [pluginManager, pluginStateVersion])

  const onOrder: OnOrder = (capability, market, ids) => {
    setAnswerOrder(pluginManager, { capability, market, ids, signedIn })
    notifyPluginStateChange()
    track('ai_provider_selected', {
      capability,
      plugin_id: ids.at(0) ?? 'auto',
    })
    const first = installed.find(({ manifest }) => manifest.id === ids.at(0))
    setSaid(
      first
        ? t('pluginStore.answers.firstNow', {
            name: pluginShortName(first.manifest),
          })
        : t('pluginStore.automatic'),
    )
  }

  return (
    <div className="@container/answers">
      {slot && anyOrder
        ? createPortal(
            <button
              type="button"
              className={HEADER_CHIP}
              onClick={() => {
                resetAnswerOrders(pluginManager, signedIn)
                notifyPluginStateChange()
                setSaid(t('pluginStore.automatic'))
              }}
            >
              <RotateCcw className="size-[15px]" aria-hidden />
              {t('pluginStore.resetAllOverrides')}
            </button>,
            slot,
          )
        : null}
      <p role="status" className="sr-only">
        {said}
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)_372px] items-start gap-2.5 @max-[960px]/answers:grid-cols-[minmax(0,1fr)]">
        <section
          aria-label={t('pluginStore.capabilityProvidersTitle')}
          className="rounded-board bg-card px-5 pt-2 pb-2.5 min-[2200px]:grid min-[2200px]:grid-cols-2 min-[2200px]:gap-x-12 min-[2200px]:px-7 min-[2200px]:pt-3.5 min-[2200px]:pb-4"
        >
          {answers.choose.map((row) => (
            <ChooseRow
              key={row.meta.id}
              row={row}
              installed={installed}
              onOrder={onOrder}
            />
          ))}
          {answers.together.map(({ meta, line }) => (
            <Row
              key={meta.id}
              title={capabilityLabel(t, meta)}
              text={capabilityDescription(t, meta)}
              end={<Quiet>{t('pluginStore.answers.together')}</Quiet>}
            >
              <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                {line.map(({ plugin: { manifest } }) => (
                  <PluginMark
                    key={manifest.id}
                    id={manifest.id}
                    name={pluginShortName(manifest)}
                    icon={manifest.icon}
                    size={30}
                  />
                ))}
              </span>
            </Row>
          ))}
        </section>

        <div className="grid gap-2.5">
          <FirstInLine />
          <PerVenue items={answers.perVenue} />
          <Assistant installed={installed} />
          <Single items={answers.single} />
        </div>
      </div>
    </div>
  )
}

const Quiet = ({ children }: { children: ReactNode }) => (
  <span className="px-2.5 text-[13px] whitespace-nowrap text-muted-foreground">
    {children}
  </span>
)

function Row({
  title,
  aside,
  text,
  end,
  children,
  below,
}: {
  title: string
  /** The one asset class it is about, where that is not all of them. */
  aside?: string
  text: string
  end: ReactNode
  children?: ReactNode
  below?: ReactNode
}) {
  return (
    <div className="border-t border-(--pane-rule) first:border-0 min-[2200px]:[&:nth-child(2)]:border-0">
      <div className="grid min-h-[84px] grid-cols-[210px_minmax(0,1fr)_auto] items-center gap-5 min-[2200px]:min-h-[104px] @max-[720px]/answers:grid-cols-[minmax(0,1fr)_auto] @max-[720px]/answers:gap-y-3 @max-[720px]/answers:py-4">
        <div>
          <h3 className="font-display text-[19px] leading-[1.1] font-semibold tracking-[-0.035em]">
            {title}
            {aside ? (
              <span className="ml-2 font-text text-[13px] font-medium tracking-normal whitespace-nowrap text-muted-foreground">
                {aside}
              </span>
            ) : null}
          </h3>
          <p className="mt-1 text-[13px] leading-[1.3] text-muted-foreground">
            {text}
          </p>
        </div>
        <div className="min-w-0 @max-[720px]/answers:order-3 @max-[720px]/answers:col-span-full">
          {children}
        </div>
        <div className="-mr-2.5 flex items-center justify-end gap-1">{end}</div>
      </div>
      {below}
    </div>
  )
}

/** "Automatic", or the way back to it from an order of your own. */
function Automatic({ own, onReset }: { own: boolean; onReset: () => void }) {
  const { t } = useTranslation()
  if (!own) return <Quiet>{t('pluginStore.automatic')}</Quiet>
  return (
    <button
      type="button"
      title={t('pluginStore.answers.backToAutomatic')}
      onClick={onReset}
      className={cn(
        PICK,
        'mr-2.5 h-8 bg-well font-semibold text-foreground hover:bg-raised',
      )}
    >
      <RotateCcw className="size-3.5" strokeWidth={2.25} aria-hidden />
      {t('pluginStore.answers.yourOrder')}
    </button>
  )
}

function ChooseRow({
  row,
  installed,
  onOrder,
}: {
  row: AnswerRow
  installed: ReadonlyArray<PluginInstance>
  onOrder: OnOrder
}) {
  const { t } = useTranslation()
  const { meta, general, only, markets } = row
  const [open, setOpen] = useState(() => markets.some(({ own }) => own))
  const label = capabilityLabel(t, meta)
  // Moved back to where they stood by themselves is no order of your own.
  const order = (of: AnswerLineOf, ids: Array<string>) =>
    onOrder(meta.id, of.market, ids.join() === of.automatic.join() ? [] : ids)
  const nobody = general?.line.every(({ state }) => state !== 'ready')

  return (
    <Row
      title={label}
      aside={only ? t(venueClassVisual(only).nameKey) : undefined}
      text={capabilityDescription(t, meta)}
      end={
        <>
          {markets.length > 0 ? (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className={cn(PICK, 'h-8')}
            >
              {t('pluginStore.answers.byMarket')}
              <ChevronDown
                className={cn(
                  'size-3.5 transition-transform duration-200',
                  open && 'rotate-180',
                )}
                aria-hidden
              />
            </button>
          ) : null}
          {general && !nobody ? (
            <Automatic
              own={general.own}
              onReset={() => onOrder(meta.id, '*', [])}
            />
          ) : general ? (
            <SetUp capability={meta.id} plugin={general.line[0].plugin} />
          ) : null}
        </>
      }
      below={
        open ? (
          <ul className="mb-4 grid gap-1 rounded-xl bg-well/60 p-1.5">
            {markets.map((of) => {
              const { market, line, own } = of
              const brings = marketPlugin(market, installed)
              return (
                <li
                  key={market}
                  className="grid min-h-[52px] grid-cols-[196px_minmax(0,1fr)_auto] items-center gap-5 pl-2 @max-[720px]/answers:grid-cols-[minmax(0,1fr)_auto]"
                >
                  <span className="flex min-w-0 items-center gap-2.5 text-sm font-medium">
                    {brings ? (
                      <PluginMark
                        id={brings.manifest.id}
                        icon={brings.manifest.icon}
                        size={24}
                      />
                    ) : null}
                    <span className="truncate">
                      {brings ? pluginShortName(brings.manifest) : market}
                    </span>
                  </span>
                  <div className="min-w-0 @max-[720px]/answers:order-3 @max-[720px]/answers:col-span-full">
                    <AnswerLine
                      small
                      label={label}
                      line={line}
                      own={own}
                      onOrder={(ids) => order(of, ids)}
                    />
                  </div>
                  <Automatic
                    own={own}
                    onReset={() => onOrder(meta.id, market, [])}
                  />
                </li>
              )
            })}
          </ul>
        ) : null
      }
    >
      {general ? (
        <AnswerLine
          label={label}
          line={general.line}
          own={general.own}
          onOrder={(ids) => order(general, ids)}
        />
      ) : null}
    </Row>
  )
}

/** Where to go when nobody in the line can answer yet. */
function SetUp({
  capability,
  plugin,
}: {
  capability: CapabilityId
  plugin: PluginInstance
}) {
  const { t } = useTranslation()
  const openAiSetup = useAiSetupStore((s) => s.open)
  if (capability === 'ai:web-search') {
    return (
      <Button
        size="sm"
        variant="outline"
        className="mr-2.5"
        onClick={() => openAiSetup({ target: 'search', surface: 'settings' })}
      >
        {t('pluginStore.answers.setUp')}
      </Button>
    )
  }
  return (
    <Button
      size="sm"
      variant="outline"
      className="mr-2.5"
      nativeButton={false}
      render={
        <Link
          to="/plugins"
          search={{ tab: 'installed', show: plugin.manifest.id }}
        />
      }
    >
      {t('pluginStore.answers.setUp')}
    </Button>
  )
}

/** The three it uses to say it: anybody's on-chain charts come from these. */
const EXAMPLE = [
  ['is-first', 'geckoterminal-data-provider'],
  ['is-second', 'dexpaprika-data-provider'],
  ['is-third', 'dexscreener-data-provider'],
] as const

function FirstInLine() {
  const { t } = useTranslation()
  return (
    <section
      className={cn(
        'overflow-hidden rounded-board px-6 pt-[22px] pb-[26px]',
        sectionFill('plugins'),
      )}
    >
      <div className="first-in-line relative -mx-1 mb-3.5 h-28" aria-hidden>
        {EXAMPLE.map(([place, id], i) => (
          <span
            key={id}
            className={cn(
              'absolute top-7 flex size-[74px] items-center justify-center rounded-[21px] bg-ink',
              place,
            )}
            style={{ left: i * 106 }}
          >
            <PluginMark id={id} size={46} />
          </span>
        ))}
        {[80, 186].map((left) => (
          <ChevronRight
            key={left}
            className="absolute top-[53px] size-6"
            strokeWidth={3}
            style={{ left }}
          />
        ))}
        <span className="is-answer absolute top-0 left-[46px] z-1 flex h-[30px] items-center rounded-full bg-cream px-[11px] text-[13px] leading-none font-semibold whitespace-nowrap text-ink">
          <i className="has-nothing">{t('pluginStore.answers.noAnswer')}</i>
          <i className="has-price absolute left-[11px]">47,399.9</i>
        </span>
      </div>
      <h2 className="font-display text-[40px] leading-[0.94] font-bold tracking-[-0.055em]">
        {t('pluginStore.answers.title')}
      </h2>
      <p className="mt-3 text-[15.5px] leading-[1.4] font-medium">
        {t('pluginStore.answers.text')}
      </p>
    </section>
  )
}

function PerVenue({ items }: { items: WhoAnswers['perVenue'] }) {
  const { t } = useTranslation()
  const chip =
    'flex h-8 items-center gap-1.5 rounded-chip bg-well px-[11px] text-sm font-medium'
  return (
    <section className={CARD}>
      <h2 className={CARD_TITLE}>{t('pluginStore.resolvedPerMarket')}</h2>
      <p className={CARD_TEXT}>{t('pluginStore.answers.perVenue')}</p>
      <ul className="mt-4 flex flex-wrap gap-1.5">
        {items.map(({ meta, waiting }) => (
          <li key={meta.id}>
            {waiting ? (
              <Link
                to="/plugins"
                search={{ tab: 'installed', show: waiting.plugin.manifest.id }}
                title={t('pluginStore.answers.waitsFor', {
                  name: pluginShortName(waiting.plugin.manifest),
                })}
                className={cn(
                  chip,
                  'text-muted-foreground transition-colors hover:bg-raised hover:text-foreground',
                )}
              >
                {capabilityLabel(t, meta)}
                <KeyRound className="size-3.5" aria-hidden />
              </Link>
            ) : (
              <span className={chip}>{capabilityLabel(t, meta)}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Assistant({
  installed,
}: {
  installed: ReadonlyArray<PluginInstance>
}) {
  const { t } = useTranslation()
  const { pluginManager } = usePairlens()
  const open = useAiSetupStore((s) => s.open)
  // The choice lives outside React; this is what makes it re-read.
  usePreferredAiProvider()
  const all = installed.filter(({ manifest }) =>
    manifest.capabilities.some(({ id }) => id === 'ai:inference'),
  )
  if (all.length === 0) return null
  const connected = new Set(
    connectedAiProviders(pluginManager).map(({ manifest }) => manifest.id),
  )
  const answers = resolveAiProvider(pluginManager)

  return (
    <section className={CARD}>
      <h2 className={CARD_TITLE}>{t('pluginStore.answers.assistant')}</h2>
      <p className={CARD_TEXT}>
        {answers
          ? t('pluginStore.answers.assistantOn', {
              name: pluginShortName(answers.manifest),
            })
          : t('pluginStore.answers.assistantNone')}
      </p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {all.map(({ manifest }) => (
          <li key={manifest.id}>
            <Link
              to="/plugins"
              search={{ tab: 'providers', manage: manifest.id }}
              title={pluginShortName(manifest)}
              className="block rounded-[27%] outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PluginMark
                id={manifest.id}
                name={pluginShortName(manifest)}
                icon={manifest.icon}
                size={36}
                className={cn(
                  'transition-opacity',
                  answers &&
                    !connected.has(manifest.id) &&
                    'opacity-40 hover:opacity-100',
                )}
              />
            </Link>
          </li>
        ))}
      </ul>
      <Button
        size="lg"
        className="mt-[18px]"
        variant={answers ? 'outline' : 'default'}
        onClick={() => open({ target: 'home', surface: 'settings' })}
      >
        {t(answers ? 'pluginStore.answers.another' : 'aiConnect.title')}
      </Button>
    </section>
  )
}

function Single({ items }: { items: WhoAnswers['single'] }) {
  const { t } = useTranslation()
  if (items.length === 0) return null
  return (
    <section className={CARD}>
      <h2 className={CARD_TITLE}>{t('pluginStore.answers.single')}</h2>
      <p className={CARD_TEXT}>{t('pluginStore.answers.singleText')}</p>
      <ul className="mt-3 -mb-2">
        {items.map(({ meta, answerer }) => (
          <li
            key={meta.id}
            className="flex min-h-11 items-center justify-between gap-3 border-t border-(--pane-rule) text-sm first:border-0"
          >
            <span className="font-medium">{capabilityLabel(t, meta)}</span>
            {answerer ? (
              <Link
                to="/plugins"
                search={{ tab: 'installed', show: answerer.plugin.manifest.id }}
                className="flex min-w-0 items-center gap-2 text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="truncate">
                  {pluginShortName(answerer.plugin.manifest)}
                </span>
                <PluginMark
                  id={answerer.plugin.manifest.id}
                  icon={answerer.plugin.manifest.icon}
                  size={24}
                />
              </Link>
            ) : (
              <span className="text-muted-foreground">
                {t('pluginStore.answers.nobody')}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
