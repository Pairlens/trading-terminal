// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo, useState } from 'react'
import { Info, MapPin, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Input } from '@pairlens/ui/components/ui/input'

import {
  Choice,
  Choices,
  SettingsNote,
  SettingsPage,
  SettingsTitle,
} from './settings-kit'
import { ClosedList } from '@/components/trading-gate/closed-list'
import { isOpen, wallTiles } from '@/components/trading-gate/venue-wall'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import {
  COUNTRIES,
  POPULAR_COUNTRY_CODES,
  countryFlag,
  countryName,
} from '@/lib/countries'
import { getCountrySetting, setCountrySetting } from '@/lib/region-settings'

/** A radio cannot answer with nothing, so "not set" has a word of its own. */
const NOT_SET = 'none'

/** Lower case and without accents, so "espana" finds España. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export function RegionSection() {
  const { t, i18n } = useTranslation()
  const [country, setCountry] = useState(() => getCountrySetting())
  const [query, setQuery] = useState('')

  const choose = (value: string) => {
    const next = value === NOT_SET ? '' : value
    setCountry(next)
    setCountrySetting(next)
  }

  // Names come from Intl.DisplayNames, so what is shown and what is searched
  // are both in the language of the terminal. The English name counts too.
  const countries = useMemo(
    () =>
      COUNTRIES.map((c) => {
        const name = countryName(c.code, i18n.language)
        return { code: c.code, name, words: plain(`${name} ${c.label}`) }
      }).sort((a, b) => a.name.localeCompare(b.name, i18n.language)),
    [i18n.language],
  )

  const asked = plain(query.trim())
  const shown = useMemo(() => {
    if (asked) {
      return countries.filter(
        (c) =>
          c.words.includes(asked) || c.code.toLowerCase().startsWith(asked),
      )
    }
    // Yours comes first when it is not one of the usual ones, or the page
    // would open without showing what is picked.
    const usual: ReadonlyArray<string> = POPULAR_COUNTRY_CODES
    const codes =
      country && !usual.includes(country) ? [country, ...usual] : usual
    return codes.flatMap((code) => countries.find((c) => c.code === code) ?? [])
  }, [asked, countries, country])

  const { markets } = useAvailableMarkets()
  const closed = useMemo(
    () =>
      country
        ? wallTiles(markets, country, t('tradingGate.evmChains')).filter(
            (tile) => !isOpen(tile),
          )
        : [],
    [markets, country, t],
  )

  const mine = countries.find((c) => c.code === country)
  const notSet = t('settings.region.notSet')
  const showNotSet = !asked || plain(notSet).includes(asked)

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('settings.region.title')}
        description={t('settings.region.description')}
      />
      <div className="relative mt-5">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-4 size-[17px] -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('settings.region.searchPlaceholder')}
          aria-label={t('settings.region.searchPlaceholder')}
          autoComplete="off"
          spellCheck={false}
          className="h-[46px] rounded-xl pl-11 text-[15px] md:text-[15px]"
        />
      </div>

      {shown.length > 0 || showNotSet ? (
        <Choices
          label={t('settings.region.title')}
          className="grid-cols-2 @[640px]/set:grid-cols-3 @[800px]/set:grid-cols-4"
          value={country || NOT_SET}
          onChange={choose}
        >
          {shown.map((c) => (
            <CountryCard key={c.code} code={c.code} name={c.name} />
          ))}
          {showNotSet ? <CountryCard code={NOT_SET} name={notSet} /> : null}
        </Choices>
      ) : (
        <p className="py-10 text-center text-[15px] font-semibold">
          {t('settings.region.empty')}
        </p>
      )}

      {mine ? (
        <SettingsNote icon={MapPin} className="mt-5">
          {t('settings.region.hintPrefix')}{' '}
          <b className="font-semibold text-foreground">{mine.name}</b>.{' '}
          {t('settings.region.hintExample')}
        </SettingsNote>
      ) : (
        // "Not set" browses fine and trades nowhere: clearing a declared
        // country makes the next new order or account ask for one again,
        // while cancels and closes keep working.
        <SettingsNote icon={Info} className="mt-5">
          {t('settings.region.tradingNote')}
        </SettingsNote>
      )}

      {closed.length > 0 ? (
        <section className="mt-7">
          <h3 className="font-display text-lg font-semibold tracking-[-0.03em]">
            {t('venueClosed.badge')}
          </h3>
          <p className="mt-1 max-w-[740px] text-[13.5px] leading-[1.42] text-pretty text-quiet">
            {t('venueClosed.note')}
          </p>
          <ClosedList tiles={closed} className="mt-3.5" />
        </section>
      ) : null}
    </SettingsPage>
  )
}

function CountryCard({ code, name }: { code: string; name: string }) {
  return (
    <Choice
      value={code}
      className="min-h-[52px] flex-row items-center gap-2.5 px-3.5 py-2.5"
    >
      <span aria-hidden className="text-lg leading-none">
        {code === NOT_SET ? '🌐' : countryFlag(code)}
      </span>
      <b className="min-w-0 font-display text-base leading-[1.1] font-semibold tracking-[-0.03em]">
        {name}
      </b>
    </Choice>
  )
}
