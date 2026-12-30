// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Connect an exchange or a broker: a venue, whether you have an account
 * there, paper or live, and its key.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowUpRight,
  ChevronLeft,
  CircleDot,
  Info,
  KeyRound,
  Lock,
  MapPin,
  Monitor,
  MonitorDown,
  UserPlus,
  Zap,
} from 'lucide-react'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { Input } from '@pairlens/ui/components/ui/input'
import { Label } from '@pairlens/ui/components/ui/label'

import { venueAccess } from '@pairlens/plugins/venue-access'
import { AccountLogo, KIND_FILL, PAPER_FILL, venueName } from './account-look'
import {
  CHOICE,
  ChoiceWords,
  ConnectWindow,
  SentenceGap,
  SentenceWord,
} from './connect-shell'
import { CreateAccountHint } from './create-account-links'
import { EntitySelect } from './entity-select'
import { KeyKeep, useKeySave } from './key-keep'

import type { ReactNode, RefObject } from 'react'
import type { ConnectFlow } from '@/hooks/use-connect-wizard-state'
import { FIELD, SecretInput } from '@/components/chrome/secret-input'
import { useAffiliateLinks } from '@/hooks/use-affiliate-links'
import { useClosedHere, useClosedShown } from '@/hooks/use-closed-here'
import { track } from '@/lib/analytics-events'
import { countryName } from '@/lib/countries'
import {
  getRegionLabel,
  getRegionSetting,
  useCountrySetting,
} from '@/lib/region-settings'
import { closedInShort, sayClosed } from '@/lib/venues/closed-here'
import { CREDENTIAL_SCHEMAS } from '@/stores/credentials-store'
import { useDesktopCtaStore } from '@/stores/desktop-cta-store'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'

/**
 * `account` asks whether there is an account at the venue at all, and "not
 * yet" goes to its sign-up page. Skipped when there is no page to go to.
 * `desktop` is where a venue ends that a browser cannot reach, and `closed`
 * where one does that may not be used where the person lives.
 */
type Step = 'venue' | 'desktop' | 'closed' | 'account' | 'mode' | 'keys'

export function ConnectWizard({
  flow,
  renderFinished,
}: {
  flow: ConnectFlow
  renderFinished: (
    from: RefObject<SVGSVGElement | null>,
    again: () => void,
  ) => ReactNode
}) {
  const { t } = useTranslation()
  const { getSignupUrl } = useAffiliateLinks()
  const {
    showForm: open,
    formKind,
    wizardMarkets,
    desktopOnlyMarkets,
    closedMarkets,
    wizardInitialMarket,
    resolvedMarket,
    schema,
    mode,
    setMode,
    setSelectedMarket,
    setWalletName,
    setFormFields,
    setFeedback,
    connected,
    setConnected,
    isBusy,
  } = flow
  const { lockRef, layerRef, pouring, submit } = useKeySave(flow.handleSubmit)

  const [step, setStep] = useState<Step>('venue')
  // A venue whose key is never asked for here, so it stays out of the flow.
  const [walled, setWalled] = useState<string | null>(null)
  const isBroker = formKind === 'broker'
  const market =
    step === 'desktop' || step === 'closed' ? walled : resolvedMarket
  const label = market ? venueName('exchange', market) : ''
  const signupUrl = market ? getSignupUrl(market) : null
  const modes = schema?.modes ?? ['paper', 'live']

  const selectVenue = useCallback(
    (next: string) => {
      const picked = CREDENTIAL_SCHEMAS[next]
      setSelectedMarket(next)
      setMode(picked?.modes[0] ?? 'paper')
      setFormFields({})
      setWalletName('')
      setFeedback(null)
      if (getSignupUrl(next)) setStep('account')
      else setStep(picked?.modes.length === 1 ? 'keys' : 'mode')
    },
    [
      setSelectedMarket,
      setMode,
      setFormFields,
      setWalletName,
      setFeedback,
      getSignupUrl,
    ],
  )

  const showClosed = useCallback((next: string) => {
    setWalled(next)
    setStep('closed')
  }, [])

  const startOver = useCallback(() => {
    setFormFields({})
    setWalletName('')
    setFeedback(null)
    setSelectedMarket(null)
    setStep('venue')
  }, [setFormFields, setWalletName, setFeedback, setSelectedMarket])

  // Fresh each time it opens, or straight past the venues when the caller
  // knows which one. Read through a ref so this runs on `open` alone: run
  // again when the sign-up links arrive, it would wipe a half-filled form.
  const pick = (next: string) =>
    closedMarkets.includes(next) ? showClosed(next) : selectVenue(next)
  const openOn = useRef({ market: wizardInitialMarket, pick })
  openOn.current = { market: wizardInitialMarket, pick }
  useEffect(() => {
    if (!open) return
    const { market: known, pick: go } = openOn.current
    if (known && CREDENTIAL_SCHEMAS[known]) go(known)
    else startOver()
  }, [open, startOver])

  const pastAccount = () => setStep(modes.length === 1 ? 'keys' : 'mode')
  const beforeMode = signupUrl ? 'account' : 'venue'
  const back = () => {
    setFeedback(null)
    if (step === 'keys' && modes.length > 1) setStep('mode')
    else if (step === 'keys' || step === 'mode') setStep(beforeMode)
    else setStep('venue')
  }

  const paper = mode === 'paper'
  const finished = connected && !pouring

  const venueWord = market ? (
    <SentenceWord
      label={t(isBroker ? 'accounts.selectBroker' : 'accounts.selectExchange')}
      fill={KIND_FILL[isBroker ? 'broker' : 'exchange']}
      logo={{ kind: isBroker ? 'broker' : 'exchange', venue: market }}
      onClick={isBusy ? undefined : () => setStep('venue')}
    />
  ) : (
    <SentenceGap />
  )

  return (
    <ConnectWindow
      open={open}
      onOpenChange={flow.closeWizard}
      layerRef={layerRef}
      sentence={
        step === 'venue'
          ? isBroker
            ? 'accounts.sentenceBroker'
            : 'accounts.sentenceExchange'
          : step === 'mode'
            ? 'accounts.sentenceMode'
            : step === 'keys'
              ? paper
                ? 'accounts.sentencePaper'
                : 'accounts.sentenceLive'
              : 'accounts.sentenceVenue'
      }
      values={{ venue: label }}
      words={{
        venue: step === 'venue' ? <SentenceGap /> : venueWord,
        mode:
          step === 'keys' ? (
            <SentenceWord
              label={t('accounts.chooseMode')}
              fill={paper ? PAPER_FILL : 'bg-up-fill text-(--money-ink)'}
              onClick={
                modes.length > 1 && !isBusy ? () => setStep('mode') : undefined
              }
            />
          ) : (
            <SentenceGap />
          ),
      }}
      finished={finished ? renderFinished(lockRef, startAgain) : undefined}
      foot={
        <>
          {step === 'keys' && (
            <Button
              type="submit"
              size="lg"
              form="connect-keys"
              disabled={isBusy || pouring || connected !== null}
              className="h-11 px-5 text-[15px] max-md:w-full"
            >
              {t('accounts.saveApiKey')}
            </Button>
          )}
          {step === 'venue' ? (
            <Button
              variant="outline"
              size="lg"
              className="h-11 px-5 text-[15px] max-md:w-full"
              onClick={() => flow.closeWizard(false)}
            >
              {t('accounts.cancel')}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="lg"
              className="h-11 pr-5 pl-4 text-[15px] max-md:w-full"
              disabled={isBusy || pouring || connected !== null}
              onClick={back}
            >
              <ChevronLeft className="size-4" aria-hidden />
              {t('accounts.back')}
            </Button>
          )}
          {step !== 'keys' && (
            <p className="ml-auto flex items-center gap-2 text-[13.5px] text-quiet max-md:order-first max-md:ml-0 max-md:w-full max-md:pb-2">
              <Lock className="size-4 shrink-0" aria-hidden />
              {t('accounts.storedSecurely')}
            </p>
          )}
        </>
      }
    >
      <div
        key={step}
        className="animate-in duration-200 fade-in-20 slide-in-from-right-6 motion-reduce:animate-none"
      >
        {step === 'venue' && (
          <Venues
            markets={wizardMarkets}
            desktopOnly={desktopOnlyMarkets}
            closed={closedMarkets}
            onPick={pick}
            onWall={(next) => {
              setWalled(next)
              setStep('desktop')
            }}
          />
        )}

        {step === 'desktop' && market && (
          <>
            <Question>{t('desktopCta.wall.title', { venue: label })}</Question>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                className={cn(CHOICE, 'bg-solid text-solid-foreground')}
                onClick={() => {
                  flow.closeWizard(false)
                  useDesktopCtaStore.getState().open('venues')
                }}
              >
                <MonitorDown className="size-9" aria-hidden />
                <ChoiceWords title={t('nav.getDesktopApp')}>
                  {t('accounts.desktopVenueBody', { venue: label })}
                </ChoiceWords>
              </button>
              {signupUrl && (
                <SignUpChoice market={market} label={label} url={signupUrl} />
              )}
            </div>
            {signupUrl && <Disclosure />}
          </>
        )}

        {step === 'closed' && market && (
          <ClosedVenue
            market={market}
            onLeave={() => flow.closeWizard(false)}
          />
        )}

        {step === 'account' && market && (
          <>
            <Question>
              {t('accounts.hasAccountQuestion', { exchange: label })}
            </Question>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                className={cn(CHOICE, 'bg-field-iris text-ink')}
                onClick={pastAccount}
              >
                <KeyRound className="size-9" aria-hidden />
                <ChoiceWords title={t('accounts.hasAccountYes')}>
                  {t('accounts.hasAccountYesDesc')}
                </ChoiceWords>
              </button>
              {/* It opens the sign-up page and goes on here: the key is what
                  comes next either way. */}
              {signupUrl && (
                <SignUpChoice
                  market={market}
                  label={label}
                  url={signupUrl}
                  onClick={pastAccount}
                />
              )}
            </div>
            <Disclosure />
          </>
        )}

        {step === 'mode' && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {modes.includes('paper') && (
              <button
                type="button"
                className={cn(CHOICE, PAPER_FILL)}
                onClick={() => {
                  setMode('paper')
                  setStep('keys')
                }}
              >
                <CircleDot className="size-9" aria-hidden />
                <ChoiceWords title={t('accounts.paper')}>
                  {t('accounts.paperDescription')}
                </ChoiceWords>
              </button>
            )}
            {modes.includes('live') && (
              <button
                type="button"
                className={cn(CHOICE, 'bg-up-fill text-(--money-ink)')}
                onClick={() => {
                  setMode('live')
                  setStep('keys')
                }}
              >
                <Zap className="size-9" aria-hidden />
                <ChoiceWords title={t('accounts.live')}>
                  {t('accounts.liveDescription')}
                </ChoiceWords>
              </button>
            )}
          </div>
        )}

        {step === 'keys' && schema && market && (
          <form
            id="connect-keys"
            noValidate
            onSubmit={submit}
            className="grid gap-x-[22px] gap-y-5 md:grid-cols-[minmax(0,1fr)_300px]"
          >
            <Fields flow={flow} schema={schema} />
            <div>
              <KeyKeep
                title={t('accounts.storedSecurely')}
                fill={paper ? PAPER_FILL : 'bg-field-iris text-ink'}
                error={flow.feedback?.message}
                lockRef={lockRef}
              />
              <Notes
                market={market}
                label={label}
                schema={schema}
                paper={paper}
              />
            </div>
          </form>
        )}
      </div>
    </ConnectWindow>
  )

  function startAgain() {
    setConnected(null)
    startOver()
  }
}

type Schema = (typeof CREDENTIAL_SCHEMAS)[string]

function Question({ children }: { children: ReactNode }) {
  return (
    <p className="pb-3.5 font-display text-[22px] leading-[1.1] font-semibold tracking-[-0.04em] text-balance">
      {children}
    </p>
  )
}

function Disclosure() {
  const { t } = useTranslation()
  return (
    <p className="pt-3 text-[12.5px] text-quiet">
      {t('accounts.affiliateDisclosure')}
    </p>
  )
}

/** Why no key is asked for here, and where the country can be put right. */
function ClosedVenue({
  market,
  onLeave,
}: {
  market: string
  onLeave: () => void
}) {
  const { t, i18n } = useTranslation()
  const country = useCountrySetting()
  const not = useClosedHere(market)
  const pricesStay = venueAccess(market, country).kind === 'look'
  useClosedShown(market)
  if (!not) return null

  return (
    <>
      <Question>{t('venueClosed.title', { venue: not.venue })}</Question>
      <div className="max-w-[56ch] text-[15px] leading-[1.45]">
        <p>{sayClosed(t, not)}</p>
        {pricesStay && (
          <p className="pt-2 text-quiet">{t('venueClosed.charts')}</p>
        )}
      </div>
      <p className="mt-5 flex max-w-[440px] flex-wrap items-center gap-x-3 gap-y-2 rounded-[13px] bg-well py-2.5 pr-2.5 pl-4 text-[15px]">
        <MapPin className="size-[18px] shrink-0" aria-hidden />
        <b className="mr-auto font-semibold">
          {countryName(country, i18n.language)}
        </b>
        <Button
          variant="outline"
          size="lg"
          onClick={() => {
            onLeave()
            useSettingsDialogStore.getState().open('region')
          }}
        >
          {t('geoRestriction.changeRegion')}
        </Button>
      </p>
    </>
  )
}

function SignUpChoice({
  market,
  label,
  url,
  onClick,
}: {
  market: string
  label: string
  url: string
  onClick?: () => void
}) {
  const { t } = useTranslation()
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => {
        track('affiliate_link_clicked', { venue: market })
        onClick?.()
      }}
      className={cn(CHOICE, 'bg-well hover:bg-raised')}
    >
      <UserPlus className="size-9" aria-hidden />
      <ChoiceWords
        title={
          onClick ? t('accounts.hasAccountNo') : t('accounts.createAccountLink')
        }
      >
        {t('accounts.hasAccountNoDesc', { exchange: label })}
        <ArrowUpRight className="ml-1 inline size-4 align-[-3px]" aria-hidden />
      </ChoiceWords>
    </a>
  )
}

function Venues({
  markets,
  desktopOnly,
  closed,
  onPick,
  onWall,
}: {
  markets: Array<string>
  desktopOnly: Array<string>
  /** Closed where they live. Pressed, they say why. */
  closed: Array<string>
  onPick: (market: string) => void
  onWall: (market: string) => void
}) {
  const { t } = useTranslation()
  if (markets.length + desktopOnly.length + closed.length === 0) {
    return (
      <p className="py-10 text-[15px] text-quiet">
        {t('accounts.noConnectorsDesc')}
      </p>
    )
  }

  const tile = (market: string, walled: boolean) => (
    <button
      key={market}
      type="button"
      onClick={() => (walled ? onWall(market) : onPick(market))}
      className={cn(
        'flex min-w-0 cursor-pointer items-center gap-[13px] rounded-[13px] bg-well text-left font-display text-lg leading-none font-semibold tracking-[-0.035em] outline-hidden transition-[background-color,translate] hover:-translate-y-0.5 hover:bg-raised focus-visible:ring-4 focus-visible:ring-ring active:translate-y-0.5 md:h-16 md:pr-4 md:pl-3',
        'max-md:h-[88px] max-md:flex-col max-md:items-start max-md:justify-between max-md:p-3 max-md:text-[15px]',
        walled && 'max-md:hidden',
      )}
    >
      <AccountLogo
        kind="exchange"
        venue={market}
        className="size-9 rounded-[10px] md:size-10"
      />
      <span className="grid max-w-full min-w-0 gap-[5px]">
        <span className="truncate pb-px">{venueName('exchange', market)}</span>
        {walled && (
          <span className="flex items-center gap-[5px] font-text text-xs font-medium tracking-normal text-quiet">
            <Monitor className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{t('common.desktopOnlyBadge')}</span>
          </span>
        )}
      </span>
    </button>
  )

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {markets.map((market) => tile(market, false))}
        {desktopOnly.map((market) => tile(market, true))}
      </div>
      {closed.length > 0 && (
        <>
          <p className="flex items-center gap-2 pt-5 pb-2.5 text-[13px] text-quiet">
            <MapPin className="size-4" aria-hidden />
            {t('venueClosed.badge')}
          </p>
          <ul className="grid grid-cols-3 gap-2">
            {closed.map((market) => (
              <li key={market} className="min-w-0">
                <ClosedTile market={market} onPick={onPick} />
              </li>
            ))}
          </ul>
        </>
      )}
      {/* A phone has no desktop app to get, so there they are only named. */}
      {desktopOnly.length > 0 && (
        <div className="pt-5 md:hidden">
          <p className="flex items-center gap-2 text-[13px] text-quiet">
            <Monitor className="size-4" aria-hidden />
            {t('accounts.desktopOnlyVenues')}
          </p>
          <ul className="grid grid-cols-5 gap-2 pt-2.5">
            {desktopOnly.map((market) => (
              <li key={market} className="min-w-0">
                <AccountLogo
                  kind="exchange"
                  venue={market}
                  size={28}
                  className="opacity-75"
                />
                <span className="block truncate pt-1.5 text-xs text-quiet">
                  {venueName('exchange', market)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

function ClosedTile({
  market,
  onPick,
}: {
  market: string
  onPick: (market: string) => void
}) {
  const { t } = useTranslation()
  const not = useClosedHere(market)
  return (
    <button
      type="button"
      onClick={() => onPick(market)}
      className="flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-[11px] py-2 text-left outline-hidden hover:bg-well focus-visible:ring-4 focus-visible:ring-ring md:px-2"
    >
      <AccountLogo
        kind="exchange"
        venue={market}
        size={28}
        className="opacity-55 grayscale"
      />
      <span className="grid min-w-0 gap-0.5 leading-tight">
        <span className="truncate font-display text-[15px] font-semibold tracking-[-0.03em]">
          {venueName('exchange', market)}
        </span>
        {not && (
          <span className="text-xs text-quiet max-md:hidden">
            {closedInShort(t, not)}
          </span>
        )}
      </span>
    </button>
  )
}

function Fields({ flow, schema }: { flow: ConnectFlow; schema: Schema }) {
  const { t } = useTranslation()
  const { formFields, setFormFields, isBusy, mode } = flow
  const set = (key: string, value: string) =>
    setFormFields((was) => ({ ...was, [key]: value }))

  return (
    <div className="grid content-start gap-4">
      <div className="grid gap-[7px]">
        <Label htmlFor="connect-name">{t('accounts.name')}</Label>
        <Input
          id="connect-name"
          className={FIELD}
          placeholder={`${schema.label} ${mode === 'paper' ? t('accounts.paper') : t('accounts.live')}`}
          value={flow.walletName}
          disabled={isBusy}
          onChange={(event) => flow.setWalletName(event.target.value)}
          autoComplete="off"
        />
      </div>

      {schema.fields.map((field) => (
        <div key={field.key} className="grid gap-[7px]">
          <Label htmlFor={`connect-${field.key}`}>
            {field.labelKey ? t(field.labelKey) : field.label}
          </Label>
          {field.isPublic ? (
            <Input
              id={`connect-${field.key}`}
              className={cn(FIELD, 'font-mono')}
              value={formFields[field.key] ?? ''}
              required={field.required}
              disabled={isBusy}
              onChange={(event) => set(field.key, event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          ) : (
            <SecretInput
              id={`connect-${field.key}`}
              value={formFields[field.key] ?? ''}
              required={field.required}
              disabled={isBusy}
              onChange={(event) => set(field.key, event.target.value)}
            />
          )}
        </div>
      ))}

      {schema.entity && (
        <div className="grid gap-[7px]">
          <Label htmlFor="connect-entity">
            {t('accounts.entityLabel', { venue: schema.label })}
          </Label>
          <EntitySelect
            id="connect-entity"
            className={cn(FIELD, 'w-full data-[size=default]:h-11')}
            options={schema.entity.options}
            value={formFields['entity'] ?? ''}
            disabled={isBusy}
            onChange={(value) => set('entity', value)}
          />
          <p className="text-[12.5px] leading-[1.4] text-quiet">
            {t('accounts.entityHelp', { venue: schema.label })}
          </p>
        </div>
      )}
    </div>
  )
}

/** What to know about this venue's keys, under the place they are kept. */
function Notes({
  market,
  label,
  schema,
  paper,
}: {
  market: string
  label: string
  schema: Schema
  paper: boolean
}) {
  const { t } = useTranslation()
  const country = getRegionLabel(getRegionSetting(market))

  return (
    <div className="grid gap-3 pt-3.5 text-[13px] leading-[1.4] text-quiet">
      {schema.inactivityExpiry && (
        <p className="flex gap-[9px]">
          <AccountLogo
            kind="exchange"
            venue={market}
            size={18}
            className="rounded-[5px]"
          />
          {t('accounts.keyExpiryHint', {
            venue: label,
            limitDays: schema.inactivityExpiry.days,
          })}
        </p>
      )}
      {schema.apiWallet && (
        <>
          <p className="flex gap-[9px]">
            <KeyRound className="size-[18px] shrink-0" aria-hidden />
            <span>
              {t('accounts.apiWalletHelp', {
                venue: label,
                days: schema.apiWallet.days,
              })}{' '}
              <a
                href={schema.apiWallet.makeAt[paper ? 'paper' : 'live']}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-medium text-foreground underline decoration-(--quiet)/50 underline-offset-2 hover:decoration-foreground"
              >
                {t('accounts.apiWalletLink')}
                <ArrowUpRight className="size-3" aria-hidden />
              </a>
            </span>
          </p>
          {paper && (
            <p className="flex gap-[9px]">
              <Info className="size-[18px] shrink-0" aria-hidden />
              {t('accounts.apiWalletPaper', { venue: label })}
            </p>
          )}
        </>
      )}
      {!schema.apiWallet && (paper || country) && (
        <p className="flex gap-[9px]">
          <Info className="size-[18px] shrink-0" aria-hidden />
          {!paper
            ? t('accounts.regionEndpoint', { venue: label, region: country })
            : country
              ? t('accounts.demoKeysReminder', {
                  exchange: label,
                  region: country,
                })
              : t('accounts.demoKeysGlobal', { exchange: label })}
        </p>
      )}
      <CreateAccountHint market={market} label={label} />
    </div>
  )
}
