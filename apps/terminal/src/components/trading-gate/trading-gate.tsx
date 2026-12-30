// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The "Before you trade" gate: at most two short screens, asked once, after a
 * page that says what they are.
 *
 *   1. Where do you trade from?  The country list, with a suggestion from
 *      this device preselected but not confirmed, and no "prefer not to say".
 *      Beside it, what that country does to each connector.
 *   2. The acknowledgments.      Eight of them, word for word, every one
 *      required, with the Terms & Conditions linked beside them.
 *
 * Only the missing half is asked: a profile with a declared country that
 * meets a Terms bump sees step 2 alone, and one that cleared its country in
 * Settings sees step 1 alone.
 *
 * Opened through `requestTradingSetup` (lib/trading-readiness.ts) by the
 * connect wizard, the attended order path, LP writes and bridges. Mounted
 * once, above both shells, so the phone and the desktop share it; the mobile
 * tree never imports it.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Lock,
  MapPin,
  Plug,
  Search,
  ShieldCheck,
} from 'lucide-react'
import { LEGAL_ACKNOWLEDGMENT_COUNT } from '@pairlens/shared/legal-acknowledgments'
import { cn } from '@pairlens/ui'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'

import { ClosedList } from './closed-list'
import { isOpen, placeName, wallTiles } from './venue-wall'
import type { CSSProperties, ReactNode } from 'react'
import type { WallTile } from './venue-wall'
import type { TradingGateTrigger } from '@/lib/trading-readiness'
import type { CountrySuggestion } from '@/lib/location/location-suggestion'
import { LegalLink } from '@/components/legal-links'
import { PluginMark } from '@/components/plugins/plugin-mark'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { track } from '@/lib/analytics-events'
import { COUNTRIES, POPULAR_COUNTRY_CODES, countryName } from '@/lib/countries'
import { fitTitle } from '@/lib/fit-title'
import { closedInShort } from '@/lib/venues/closed-here'
import { suggestCountry } from '@/lib/location/location-suggestion'
import { openGate, ripple } from '@/lib/motion/open-gate'
import {
  completeTradingSetup,
  getTradingReadiness,
  registerTradingGateHost,
  settleTradingSetup,
  useTradingGateRequest,
} from '@/lib/trading-readiness'
import './trading-gate.css'

type GateStep = 'country' | 'terms'

/** The words of the page: big on cream, small on the line above. */
const TITLE =
  'font-display font-bold tracking-[-0.066em] text-balance text-[calc(var(--u)*var(--big))] leading-[0.9] max-md:text-[calc(var(--u)*var(--small))]'
const LEAD =
  'mt-[calc(var(--u)*13)] text-[max(13.5px,calc(var(--u)*15.5))] leading-[1.4] font-medium text-pretty text-ink'
const NOTE =
  'flex gap-[calc(var(--u)*9)] text-[max(12.5px,calc(var(--u)*13.5))] leading-[1.4] font-medium'
const BUTTON =
  'inline-flex h-[max(44px,calc(var(--u)*54))] cursor-pointer items-center justify-center gap-[calc(var(--u)*9)] rounded-[calc(var(--u)*15)] px-[calc(var(--u)*24)] font-display text-[max(15px,calc(var(--u)*18))] leading-none font-semibold tracking-[-0.03em] outline-hidden transition-[translate,background-color] duration-150 focus-visible:ring-4 focus-visible:ring-ink/45 active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none'
const PRIMARY = 'bg-ink text-cream'
const QUIET = 'text-ink hover:bg-ink/8'
/** The side a phone puts at the bottom, where a thumb is. */
const FOOT =
  'mt-auto flex items-center gap-[calc(var(--u)*8)] pt-[calc(var(--u)*14)]'

/** Where there is a keyboard, the first thing to press is ready for it. */
const hasKeys = () => window.innerWidth >= 768

const sizes = (big: number, small: number) =>
  ({ '--big': big, '--small': small }) as CSSProperties

export function TradingGateHost() {
  const request = useTradingGateRequest()

  useEffect(() => registerTradingGateHost(), [])

  // Keyed per request so every opening starts clean: a half-ticked list from
  // a sheet the person closed last week is not an answer.
  if (!request) return null
  return <TradingGateDialog key={request.id} trigger={request.trigger} />
}

function TradingGateDialog({ trigger }: { trigger: TradingGateTrigger }) {
  const { t } = useTranslation()

  // Decided once, when the sheet opens: which halves are missing.
  const [steps] = useState<Array<GateStep>>(() => {
    const readiness = getTradingReadiness()
    const missing: Array<GateStep> = []
    if (readiness.country.kind !== 'declared') missing.push('country')
    if (!readiness.legalAccepted) missing.push('terms')
    return missing
  })
  // -1 says what is coming. Someone who is asked for one half only gets the
  // question itself: there is nothing to announce.
  const [index, setIndex] = useState(steps.length > 1 ? -1 : 0)
  const [back, setBack] = useState(false)
  const step = steps[index] as GateStep | undefined

  const [country, setCountry] = useState<string | undefined>(undefined)
  const [suggestion, setSuggestion] = useState<CountrySuggestion | null>(null)
  const [accepted, setAccepted] = useState<ReadonlyArray<number>>([])
  const page = useRef<HTMLDivElement>(null)
  const leaving = useRef(false)

  useEffect(() => {
    track('trading_gate_shown', { trigger })
  }, [trigger])

  // Prefill only. The person still has to press Continue on it.
  useEffect(() => {
    if (!steps.includes('country')) return
    let cancelled = false
    void suggestCountry()
      .then((found) => {
        if (cancelled || !found) return
        setSuggestion(found)
        setCountry((current) => current ?? found.code)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [steps])

  // Nothing missing (a second request raced the first one's completion):
  // nothing to ask, so answer at once.
  useEffect(() => {
    if (steps.length === 0) settleTradingSetup(true)
  }, [steps])

  const abandon = () => {
    // Once the last button is pressed there is nothing left to abandon.
    if (leaving.current) return
    track('trading_gate_abandoned', { step: step ?? steps[0] ?? 'country' })
    settleTradingSetup(false)
  }

  const finish = (button: HTMLElement | null) => {
    if (leaving.current) return
    leaving.current = true
    // Saved before anything moves, so an animation can never cost an answer.
    try {
      completeTradingSetup({
        ...(steps.includes('country') ? { country } : {}),
        acknowledged: steps.includes('terms'),
      })
    } catch (error) {
      leaving.current = false
      throw error
    }
    track('trading_gate_completed', { trigger })
    void openGate(page.current, button, trigger === 'connect', () =>
      settleTradingSetup(true),
    )
  }

  const go = (to: number) => {
    setBack(to < index)
    setIndex(to)
  }

  const next = (button: HTMLElement | null) => {
    if (!step) return go(0)
    track('trading_gate_step_completed', { step })
    if (index < steps.length - 1) go(index + 1)
    else finish(button)
  }

  if (steps.length === 0) return null

  const over = (
    <p className="flex-none text-[max(12.5px,calc(var(--u)*14.5))] font-semibold">
      {t('tradingGate.eyebrow')}
      {steps.length > 1 && step && (
        <span className="ml-2 opacity-62">
          {t('tradingGate.step', { current: index + 1, total: steps.length })}
        </span>
      )}
    </p>
  )
  const shared = {
    over,
    back,
    /** One screen only: this is where it says why it is asked. */
    why: steps.length === 1,
    onLeave: abandon,
    onBack: index > 0 ? () => go(index - 1) : undefined,
    onNext: next,
  }

  return (
    <Dialog open onOpenChange={(open) => !open && abandon()}>
      <DialogContent
        ref={page}
        showCloseButton={false}
        // On a phone nothing takes the focus by itself: it would only draw a
        // ring around a button the thumb already sees.
        initialFocus={() => (hasKeys() ? undefined : page.current)}
        // The colour behind the step is the one at its edges, or a rounded
        // corner of the wall would shine cream through.
        data-step={step ?? 'intro'}
        className="gate block bg-cream h-[calc(var(--u)*760)] max-h-[calc(100dvh-1.5rem)] w-[calc(var(--u)*1160)] max-w-[calc(100%-1.5rem)] gap-0 overflow-hidden rounded-[calc(var(--u)*24)] p-0 text-base text-ink max-md:inset-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-0 max-md:rounded-none sm:max-w-[calc(100%-1.5rem)]"
      >
        {!step ? (
          <Intro {...shared} />
        ) : step === 'country' ? (
          <Country
            {...shared}
            country={country}
            onPick={setCountry}
            suggested={suggestion !== null && country === suggestion.code}
          />
        ) : (
          <Terms
            {...shared}
            trigger={trigger}
            accepted={accepted}
            onAccept={setAccepted}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

type StepProps = {
  over: ReactNode
  back: boolean
  why: boolean
  onLeave: () => void
  onBack?: () => void
  onNext: (button: HTMLElement | null) => void
}

/* ------------------------------------------------------ what is coming */

function Intro({ over, onLeave, onNext }: StepProps) {
  const { t } = useTranslation()
  const title = t('tradingGate.introTitle')
  const bands = [
    {
      icon: MapPin,
      fill: 'bg-field-iris',
      title: t('tradingGate.introCountry'),
      text: t('tradingGate.introCountryText'),
    },
    {
      icon: ShieldCheck,
      fill: 'bg-field-gold',
      title: t('tradingGate.introTerms'),
      text: t('tradingGate.introTermsText'),
    },
    {
      icon: Plug,
      fill: 'bg-field-cyan',
      title: t('tradingGate.introConnect'),
      text: t('tradingGate.introConnectText'),
    },
  ]
  return (
    <div className="flex h-full max-md:flex-col-reverse">
      <div className="flex flex-col p-[calc(var(--u)*32)] max-md:px-[calc(var(--u)*18)] max-md:pt-[calc(var(--u)*20)] max-md:pb-[max(calc(var(--u)*22),env(safe-area-inset-bottom))] md:w-[calc(var(--u)*560)]">
        {over}
        <DialogTitle
          className={cn(
            TITLE,
            'mt-[calc(var(--u)*26)] leading-[0.86] tracking-[-0.075em] max-md:mt-[calc(var(--u)*12)]',
          )}
          style={sizes(
            fitTitle(title, {
              size: 92,
              width: 496,
              height: 400,
              leading: 0.86,
            }),
            fitTitle(title, { size: 50, width: 366, height: 140 }),
          )}
        >
          {title}
        </DialogTitle>
        <DialogDescription className={LEAD}>
          {t('tradingGate.why')}
        </DialogDescription>
        <div className={cn(FOOT, 'max-md:flex-row-reverse')}>
          <button
            type="button"
            autoFocus={hasKeys()}
            onClick={() => onNext(null)}
            className={cn(BUTTON, PRIMARY, 'max-md:flex-1')}
          >
            {t('tradingGate.start')}
            <ArrowRight aria-hidden className="size-[1.05em] stroke-[2.5]" />
          </button>
          <button
            type="button"
            onClick={onLeave}
            className={cn(BUTTON, QUIET, 'max-md:bg-ink/9')}
          >
            {t('tradingGate.notNow')}
          </button>
        </div>
      </div>
      <ol className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {bands.map(({ icon: Icon, fill, ...band }, i) => (
          <li
            key={fill}
            style={{ '--i': i } as CSSProperties}
            className={cn(
              'gate-band flex min-h-0 flex-1 flex-col justify-between px-[calc(var(--u)*32)] py-[calc(var(--u)*27)] text-ink max-md:px-[calc(var(--u)*18)] max-md:py-[calc(var(--u)*16)]',
              fill,
            )}
          >
            <Icon
              aria-hidden
              strokeWidth={2.25}
              className="size-[calc(var(--u)*42)] flex-none max-md:size-[calc(var(--u)*34)]"
            />
            <div>
              <h3
                className={cn(TITLE, 'leading-[0.94] tracking-[-0.062em]')}
                style={sizes(
                  fitTitle(band.title, { size: 44, width: 536, height: 90 }),
                  fitTitle(band.title, { size: 30, width: 366, height: 60 }),
                )}
              >
                {band.title}
              </h3>
              <p className="mt-[calc(var(--u)*8)] text-[max(13.5px,calc(var(--u)*16))] leading-[1.35] font-medium">
                {band.text}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

/* ------------------------------------------------------ where you live */

/** Lower case and without accents, so "espana" finds España. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** What fits under the search field without a scroll bar. */
const FOUND = 9

function Country({
  over,
  back,
  why,
  onLeave,
  onNext,
  country,
  onPick,
  suggested,
}: StepProps & {
  country: string | undefined
  onPick: (code: string) => void
  suggested: boolean
}) {
  const { t, i18n } = useTranslation()
  const [query, setQuery] = useState('')
  const asked = plain(query.trim())

  // Names come from Intl.DisplayNames, so what is shown and what is searched
  // are both in the language of the terminal. The English name counts too.
  const all = useMemo(
    () =>
      COUNTRIES.map((c) => {
        const name = countryName(c.code, i18n.language)
        return { code: c.code, name, words: plain(`${name} ${c.label}`) }
      }),
    [i18n.language],
  )
  const shown = useMemo(() => {
    if (asked) {
      const at = (c: (typeof all)[number]) => c.words.indexOf(asked)
      return all
        .filter((c) => at(c) >= 0 || c.code.toLowerCase().startsWith(asked))
        .sort((a, b) => at(a) - at(b) || a.name.localeCompare(b.name))
        .slice(0, FOUND)
    }
    const usual: ReadonlyArray<string> = POPULAR_COUNTRY_CODES
    // One from outside the usual list joins it, or the pick would be out of
    // sight until somebody searched for it.
    const codes =
      country && !usual.includes(country) ? [...usual, country] : usual
    return codes.flatMap((code) => all.find((c) => c.code === code) ?? [])
  }, [all, asked, country])

  const picked = all.find((c) => c.code === country)
  const title = t('onboarding.country.title')
  const search = t('onboarding.country.searchPlaceholder')

  return (
    // On a phone the page is one scroll with the buttons held at the bottom:
    // the countries always stand there whole, and on a small screen it is the
    // connectors that wait below the edge.
    <div
      data-back={back || undefined}
      className="gate-step flex h-full [scrollbar-width:none] max-md:flex-col max-md:overflow-y-auto max-md:overscroll-contain"
    >
      <div className="flex min-h-0 flex-col p-[calc(var(--u)*32)] max-md:flex-[1_0_auto] max-md:px-[calc(var(--u)*18)] max-md:pt-[max(calc(var(--u)*18),env(safe-area-inset-top))] max-md:pb-0 md:w-[calc(var(--u)*560)]">
        {over}
        <DialogTitle
          className={cn(
            TITLE,
            'mt-[calc(var(--u)*22)] flex-none max-md:mt-[calc(var(--u)*12)]',
          )}
          style={sizes(
            fitTitle(title, { size: 60, width: 496, height: 110 }),
            fitTitle(title, { size: 46, width: 366, height: 84 }),
          )}
        >
          {title}
        </DialogTitle>
        <DialogDescription
          className={cn(
            LEAD,
            'flex-none max-md:mt-2 max-md:text-[max(13px,calc(var(--u)*14))] max-md:leading-[1.35]',
            // The connectors below the list show it better than it says it.
            !why && 'max-md:sr-only',
          )}
        >
          <span className={cn(why && 'max-md:sr-only')}>
            {t('onboarding.country.sub')}
          </span>
          {why && ` ${t('tradingGate.why')}`}
        </DialogDescription>

        <label className="mt-[calc(var(--u)*20)] flex h-[max(44px,calc(var(--u)*48))] flex-none items-center gap-2.5 rounded-[calc(var(--u)*14)] bg-ink/9 px-[calc(var(--u)*16)] focus-within:ring-2 focus-within:ring-ink max-md:mt-3.5">
          <Search aria-hidden className="size-[1.1em] flex-none" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || !asked || !shown[0]) return
              event.preventDefault()
              onPick(shown[0].code)
              setQuery('')
            }}
            placeholder={search}
            aria-label={search}
            // A phone's keyboard would cover the usual countries before
            // anyone said they want to type.
            autoFocus={hasKeys()}
            autoComplete="off"
            spellCheck={false}
            className="w-full min-w-0 bg-transparent text-base font-medium outline-none placeholder:text-ink/62 [&::-webkit-search-cancel-button]:hidden"
          />
        </label>

        <div
          role="radiogroup"
          aria-label={title}
          className="-mx-[calc(var(--u)*7)] mt-[calc(var(--u)*10)] flex min-h-0 flex-wrap content-start gap-[calc(var(--u)*3)] overflow-y-auto [scrollbar-width:none] max-md:mt-2 max-md:flex-[1_0_auto] max-md:gap-0 max-md:overflow-visible"
        >
          {shown.map((c) => {
            const on = c.code === country
            return (
              <button
                key={c.code}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  onPick(c.code)
                  setQuery('')
                }}
                className={cn(
                  'h-[calc(var(--u)*50)] cursor-pointer rounded-[calc(var(--u)*14)] px-[calc(var(--u)*14)] pb-[calc(var(--u)*2)] font-display text-[calc(var(--u)*23)] leading-none font-semibold tracking-[-0.04em] outline-hidden transition-[translate] duration-150 focus-visible:ring-2 focus-visible:ring-ink active:translate-y-0.5 max-md:h-[max(44px,calc(var(--u)*46))] max-md:px-[calc(var(--u)*11)] max-md:text-[max(17px,calc(var(--u)*20))]',
                  on ? 'gate-pop bg-ink text-cream' : 'hover:bg-ink/8',
                )}
              >
                {c.name}
              </button>
            )
          })}
          {shown.length === 0 && (
            <p className="px-2 py-3 text-[15px] font-medium">
              {t('onboarding.country.noResults')}
            </p>
          )}
        </div>

        <div className="mt-[calc(var(--u)*12)] grid flex-none gap-[calc(var(--u)*8)] max-md:mt-2">
          {suggested && (
            <p className={NOTE}>
              <MapPin aria-hidden className="mt-px size-[1.25em] flex-none" />
              {t('tradingGate.suggested')}
            </p>
          )}
          <p className={NOTE}>
            <Lock aria-hidden className="mt-px size-[1.25em] flex-none" />
            {t('onboarding.country.localNote')}
          </p>
        </div>

        <div className={cn(FOOT, 'max-md:hidden')}>
          <CountryButtons ready={!!picked} onNext={onNext} onLeave={onLeave} />
        </div>
      </div>
      <Wall country={picked} />
      {/* look-ok: the list fades out behind the buttons */}
      <div className="sticky bottom-0 hidden flex-none bg-float px-[calc(var(--u)*18)] before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-4 before:bg-linear-to-t before:from-float dark:before:from-background pb-[max(calc(var(--u)*22),env(safe-area-inset-bottom))] text-foreground max-md:block dark:max-md:bg-background">
        <div className="flex flex-row-reverse gap-2">
          <CountryButtons
            dark
            ready={!!picked}
            onNext={onNext}
            onLeave={onLeave}
          />
        </div>
      </div>
    </div>
  )
}

function CountryButtons({
  dark,
  ready,
  onNext,
  onLeave,
}: {
  dark?: boolean
  ready: boolean
  onNext: (button: HTMLElement | null) => void
  onLeave: () => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <button
        type="button"
        disabled={!ready}
        onClick={(event) => onNext(event.currentTarget)}
        className={cn(
          BUTTON,
          dark ? 'flex-1 bg-solid text-solid-foreground' : PRIMARY,
        )}
      >
        {t('onboarding.nav.continue')}
        <ArrowRight aria-hidden className="size-[1.05em] stroke-[2.5]" />
      </button>
      <button
        type="button"
        onClick={onLeave}
        className={cn(BUTTON, dark ? 'bg-card text-foreground' : QUIET)}
      >
        {t('tradingGate.notNow')}
      </button>
    </>
  )
}

/** Every connector, and what the picked country does to it. */
function Wall({
  country,
}: {
  country: { code: string; name: string } | undefined
}) {
  const { t, i18n } = useTranslation()
  const { markets } = useAvailableMarkets()
  const tiles = useMemo(
    () => wallTiles(markets, country?.code ?? '', t('tradingGate.evmChains')),
    [markets, country?.code, t],
  )

  const total = tiles.length
  const closed = tiles.filter((tile) => !isOpen(tile)).length
  const regional = tiles.filter((tile) => tile.access.kind === 'regional')
  const looks = tiles.some((tile) => tile.access.kind === 'look')
  const list = (some: Array<string>) =>
    new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(some)

  const title = !country
    ? t('tradingGate.wallNone')
    : t(closed ? 'tradingGate.wallSome' : 'tradingGate.wallAll', {
        open: total - closed,
        total,
        country: placeName(country.name, i18n.language),
      })
  const text = !country
    ? ''
    : [
        regional.length
          ? t('tradingGate.wallRegional', {
              count: regional.length,
              venues: list(regional.map((tile) => tile.label)),
            })
          : t('tradingGate.wallUsual'),
        t(looks ? 'tradingGate.wallLook' : 'tradingGate.wallYourCall'),
      ].join(' ')

  return (
    <section
      aria-live="polite"
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-float px-[calc(var(--u)*28)] pt-[calc(var(--u)*30)] dark:max-md:bg-background pb-[calc(var(--u)*28)] text-foreground max-md:mt-2.5 max-md:flex-none max-md:rounded-t-[calc(var(--u)*28)] max-md:px-[calc(var(--u)*18)] max-md:pt-[calc(var(--u)*19)] max-md:pb-4"
    >
      <h3
        className={cn(
          TITLE,
          'flex-none tracking-[-0.06em] md:min-h-[calc(var(--u)*88)]',
        )}
        style={sizes(
          fitTitle(title, { size: 48, width: 540, height: 88 }),
          fitTitle(title, { size: 27, width: 366, height: 50 }),
        )}
      >
        {title}
      </h3>
      <p className="mt-[calc(var(--u)*10)] max-w-[calc(var(--u)*480)] flex-none text-[max(13px,calc(var(--u)*15))] leading-[1.4] font-medium text-quiet max-md:mt-2 max-md:text-[max(12.5px,calc(var(--u)*13.5))] min-h-[2.8em]">
        {text}
      </p>
      <ul className="mt-[calc(var(--u)*16)] grid min-h-0 flex-1 auto-rows-fr grid-cols-4 gap-[calc(var(--u)*7)] max-md:mt-2.5 max-md:flex-none max-md:auto-rows-auto max-md:grid-cols-10 max-md:gap-[calc(var(--u)*4)]">
        {tiles.map((tile) => (
          <Tile key={tile.id} tile={tile} />
        ))}
      </ul>
      {/* On a phone the tiles are pictures, so the reasons are written here. */}
      <ClosedList tiles={tiles} className="mt-3.5 md:hidden" />
    </section>
  )
}

function Tile({ tile }: { tile: WallTile }) {
  const { t } = useTranslation()
  const { access, label } = tile
  const refused = access.kind === 'refused'
  const off = !isOpen(tile)
  const own = access.kind === 'regional'
  const says =
    access.kind === 'refused' || access.kind === 'look'
      ? closedInShort(t, access.not)
      : access.kind === 'regional'
        ? tile.noPerps
          ? t('tradingGate.noPerps', { host: access.host })
          : access.host
        : null

  return (
    <li
      // The change is what is worth seeing, so it pops when it happens.
      key={access.kind}
      aria-label={says ? `${label}: ${says}` : label}
      className={cn(
        'relative flex min-w-0 flex-col justify-between rounded-[calc(var(--u)*14)] p-[calc(var(--u)*11)] transition-colors duration-200 max-md:aspect-square max-md:items-center max-md:justify-center max-md:rounded-[calc(var(--u)*10)] max-md:p-0',
        own
          ? 'gate-pop bg-field-iris text-ink'
          : off
            ? 'text-quiet'
            : 'bg-background dark:bg-card max-md:bg-card',
      )}
    >
      <PluginMark
        id={tile.mark}
        className={cn(
          'size-[calc(var(--u)*30)] max-md:size-[72%]',
          off && 'opacity-45 grayscale max-md:opacity-35',
        )}
      />
      {refused && (
        <span
          aria-hidden
          className="absolute inset-x-0.5 top-1/2 hidden h-[3px] -translate-y-1/2 -rotate-45 rounded-full bg-foreground max-md:block"
        />
      )}
      <span aria-hidden className="max-md:hidden">
        <b
          className={cn(
            'block truncate font-display text-[calc(var(--u)*16.5)] leading-[1.1] font-semibold tracking-[-0.035em]',
            refused && 'line-through decoration-2',
          )}
        >
          {label}
        </b>
        {says && (
          <small className="mt-[calc(var(--u)*3)] line-clamp-2 text-[max(10.5px,calc(var(--u)*11.5))] leading-[1.1] font-medium">
            {says}
          </small>
        )}
      </span>
    </li>
  )
}

/* ------------------------------------------------ eight things to confirm */

function Terms({
  over,
  back,
  why,
  onLeave,
  onBack,
  onNext,
  trigger,
  accepted,
  onAccept,
}: StepProps & {
  trigger: TradingGateTrigger
  accepted: ReadonlyArray<number>
  onAccept: (next: ReadonlyArray<number>) => void
}) {
  const { t } = useTranslation()
  const list = useRef<HTMLDivElement>(null)
  const total = LEGAL_ACKNOWLEDGMENT_COUNT
  const all = accepted.length === total
  const title = t('onboarding.legal.title')

  const toggle = (item: number, tile: Element) => {
    const has = accepted.includes(item)
    const next = has ? accepted.filter((i) => i !== item) : [...accepted, item]
    onAccept(next)
    if (has) return
    const tiles = [...(list.current?.children ?? [])]
    if (next.length === total) {
      ripple(
        tiles.filter((other) => other !== tile),
        tile,
      )
      return
    }
    // On a phone the list is longer than the screen: the next open one comes
    // into view by itself.
    const open = tiles.find((_, i) => !next.includes(i))
    open?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  const label = all
    ? t('onboarding.nav.accept')
    : `${accepted.length}/${total} ${t('onboarding.legal.acknowledged')}`

  return (
    <div
      data-back={back || undefined}
      className="gate-step flex h-full flex-col p-[calc(var(--u)*32)] max-md:px-[calc(var(--u)*18)] max-md:pt-[max(calc(var(--u)*18),env(safe-area-inset-top))] max-md:pb-[max(calc(var(--u)*20),env(safe-area-inset-bottom))]"
    >
      <div className="flex flex-none items-center justify-between gap-3">
        {over}
        <TermsLink className="md:hidden" />
      </div>
      <DialogTitle
        className={cn(TITLE, 'mt-[calc(var(--u)*16)] flex-none')}
        style={sizes(
          fitTitle(title, { size: 54, width: 1090, height: 54 }),
          fitTitle(title, { size: 46, width: 366, height: 84 }),
        )}
      >
        {title}
      </DialogTitle>
      <DialogDescription className={cn(LEAD, 'flex-none')}>
        {all
          ? t(
              trigger === 'connect'
                ? 'tradingGate.allConnect'
                : 'tradingGate.allOrder',
            )
          : t('onboarding.legal.sub')}
        {why && !all && ` ${t('tradingGate.why')}`}
      </DialogDescription>

      <div
        ref={list}
        data-acks
        className="-mx-[calc(var(--u)*8)] mt-[calc(var(--u)*20)] mb-[calc(var(--u)*18)] grid min-h-0 flex-1 auto-rows-fr grid-cols-2 gap-[calc(var(--u)*6)] overflow-y-auto [scrollbar-width:none] max-md:mt-4 max-md:mb-2 max-md:auto-rows-auto max-md:grid-cols-1 max-md:content-start"
      >
        {Array.from({ length: total }, (_, i) => {
          const on = accepted.includes(i)
          return (
            <button
              key={i}
              type="button"
              role="checkbox"
              aria-checked={on}
              data-ack
              autoFocus={i === 0 && hasKeys()}
              onClick={(event) => toggle(i, event.currentTarget)}
              className={cn(
                'flex scroll-m-3 cursor-pointer items-start gap-[calc(var(--u)*15)] rounded-[calc(var(--u)*16)] px-[calc(var(--u)*18)] py-[calc(var(--u)*16)] text-left text-[max(14px,calc(var(--u)*16.5))] leading-[1.34] font-medium outline-hidden transition-[background-color,color,scale] duration-200 focus-visible:ring-3 focus-visible:ring-field-iris focus-visible:ring-inset active:scale-[0.985] max-md:px-[calc(var(--u)*15)] max-md:py-[calc(var(--u)*14)] max-md:text-[max(14.5px,calc(var(--u)*16))]',
                on ? 'bg-ink text-cream' : 'bg-ink/7 hover:bg-ink/12',
              )}
            >
              <span
                key={String(on)}
                data-tick
                className={cn(
                  'flex size-[calc(var(--u)*34)] flex-none items-center justify-center rounded-[calc(var(--u)*10)]',
                  on ? 'gate-pop bg-cream text-ink' : 'bg-ink/13',
                )}
              >
                {on && (
                  <Check
                    aria-hidden
                    strokeWidth={3}
                    className="size-[calc(var(--u)*22)]"
                  />
                )}
              </span>
              <span className="self-center md:self-start md:pt-[0.3em]">
                {t(`onboarding.legal.items.${i}`)}
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-none items-center gap-[calc(var(--u)*10)] max-md:flex-row-reverse">
        <button
          type="button"
          aria-disabled={!all}
          onClick={(event) => {
            if (all) return onNext(event.currentTarget)
            // It says how many are left; pressing it shows which.
            const open = [...(list.current?.children ?? [])].find(
              (_, i) => !accepted.includes(i),
            )
            open?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
            ;(open as HTMLElement | undefined)?.focus()
          }}
          className={cn(
            'relative isolate flex h-[max(48px,calc(var(--u)*66))] cursor-pointer items-center justify-center overflow-hidden rounded-[calc(var(--u)*18)] bg-ink/16 px-5 font-display text-[max(16px,calc(var(--u)*21))] leading-none font-semibold tracking-[-0.035em] outline-hidden focus-visible:ring-4 focus-visible:ring-ink/45 max-md:flex-1 md:min-w-[calc(var(--u)*420)]',
            all && 'gate-ready',
          )}
          style={
            {
              '--done': `${(accepted.length / total) * 100}%`,
            } as CSSProperties
          }
        >
          <span className="tabular-nums">{label}</span>
          {/* The same words in cream, uncovered as far as the ink has come. */}
          <span
            aria-hidden
            className="absolute inset-0 flex items-center justify-center gap-[calc(var(--u)*11)] bg-ink text-cream tabular-nums transition-[clip-path] duration-400 ease-knob [clip-path:inset(0_calc(100%-var(--done))_0_0)] motion-reduce:transition-none"
          >
            {label}
            {all && (
              <ArrowRight className="gate-arrow -mr-[calc(var(--u)*10)] size-[1.05em] stroke-[2.75]" />
            )}
          </span>
          {Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              data-land
              aria-hidden
              className="absolute top-1/2 size-6 -translate-1/2"
              style={{ left: `${14 + (72 * i) / (total - 1)}%` }}
            />
          ))}
        </button>
        <button
          type="button"
          onClick={onBack ?? onLeave}
          className={cn(BUTTON, QUIET, 'max-md:bg-ink/9 max-md:px-4')}
        >
          {onBack ? t('onboarding.nav.back') : t('tradingGate.notNow')}
        </button>
        <TermsLink className="ml-auto max-md:hidden" />
      </div>
    </div>
  )
}

function TermsLink({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <LegalLink
      doc="terms"
      className={cn(
        'inline-flex items-center gap-1 text-[max(13px,calc(var(--u)*15))] font-semibold text-ink decoration-ink/50 underline-offset-4 hover:decoration-ink',
        className,
      )}
    >
      {t('legal.terms')}
      <ArrowUpRight aria-hidden className="size-[1.1em]" />
    </LegalLink>
  )
}
