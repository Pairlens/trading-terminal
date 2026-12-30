// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything `AddCredentialPicker`, `ConnectExchangeWizard` and
 * `AddCryptoWalletDialog` need to be driven, as a hook.
 *
 * All three are fully controlled — eighteen props between them — and this is
 * the single place their state lives. Both surfaces consume it: the desktop
 * Accounts page (`components/accounts/accounts-page.tsx`) and the mobile
 * connect overlay (`mobile/screens/connect-account-sheet.tsx`). The mobile
 * shell shipped with a copy of the page's state block; that copy is gone, and
 * this file is what replaced it. Anything that opens a credential flow goes
 * through here — a second copy is how the vault gate ends up guarding one
 * surface and not the other.
 *
 * It deliberately owns only the CONNECT flow. Listing, renaming and removing
 * credentials stay with the screen that shows them.
 *
 * Lives outside `src/mobile/` on purpose: the mobile tree is separable, so
 * nothing in the desktop tree may import from it (see
 * `mobile/__tests__/separability.test.ts`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { CredentialKind } from '@/components/accounts/add-credential-picker'
import type { AccountKind } from '@/lib/accounts/account-values'
import type { FormEvent } from 'react'
import { track } from '@/lib/analytics-events'
import {
  WALLET_SCHEMAS,
  deriveEvmAddress,
  deriveSolanaAddress,
  useWalletsStore,
} from '@/stores/wallets-store'
import {
  CREDENTIAL_SCHEMAS,
  fitsField,
  isBrokerMarket,
  takesKeys,
  useCredentialsStore,
} from '@/stores/credentials-store'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { usePasskeySupported } from '@/hooks/use-protector-support'
import { useMarketData } from '@/lib/market-data-provider'
import { credentialMarketFor } from '@/lib/venues/credential-alias'
import { closedHere } from '@/lib/venues/closed-here'
import { useCountrySetting } from '@/lib/region-settings'
import { useVaultState } from '@/lib/security/vault/vault-session'
import {
  isVaultEnrollmentRequired,
  isVaultSealed,
} from '@/lib/security/vault/vault-errors'
import { mustEnrollFirst } from '@/lib/security/vault/vault-policy'
import {
  isTradingSetupRequired,
  requestTradingSetup,
} from '@/lib/trading-readiness'

/** Why the last save did not happen. */
export type ConnectFeedback = { type: 'error'; message: string } | null

/** The account that was just saved, while its finished card is on screen. */
export type ConnectedAccount = { id: string; kind: AccountKind; venue: string }

export type ConnectFlow = ReturnType<typeof useConnectWizardState>

export function useConnectWizardState({
  initialMarket,
}: {
  /** Venue to open the wizard on directly (the trade ticket's connect gate). */
  initialMarket?: string
} = {}) {
  const { t } = useTranslation()
  const { availableMarkets: adapterInfos } = useMarketData()
  const { markets } = useAvailableMarkets()
  const vault = useVaultState()
  const passkeySupported = usePasskeySupported()

  const { load, addCredential } = useCredentialsStore()
  const { load: loadWallets, addWallet: addCryptoWallet } = useWalletsStore()

  const allMarketIds = useMemo(() => markets.map((m) => m.value), [markets])
  // A venue this build cannot reach is not a venue the user can connect: the
  // wizard would take their key and then fail every call behind it. Already
  // platform-aware — on desktop `desktopOnly` is false for all fifteen, so
  // this filter only ever bites in a browser.
  const reachableMarketIds = useMemo(
    () => markets.filter((m) => !m.desktopOnly).map((m) => m.value),
    [markets],
  )

  const [showTypePicker, setShowTypePicker] = useState(false)
  const [showForm, setShowForm] = useState(false)
  // Which flavor of the credential wizard is open — crypto CEX or stock broker
  const [formKind, setFormKind] = useState<'exchange' | 'broker'>('exchange')
  const [selectedMarket, setSelectedMarket] = useState<string | null>(null)
  const [wizardInitialMarket, setWizardInitialMarket] = useState<string | null>(
    initialMarket ?? null,
  )
  const [mode, setMode] = useState<'paper' | 'live'>('paper')
  const [walletName, setWalletName] = useState('')
  const [formFields, setFormFields] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState<ConnectFeedback>(null)
  const [isBusy, setIsBusy] = useState(false)
  // The dialog that saved it stays open under this, and turns into the
  // finished card.
  const [connected, setConnected] = useState<ConnectedAccount | null>(null)

  const [showCryptoForm, setShowCryptoForm] = useState(false)
  const [cryptoChain, setCryptoChain] = useState<string | null>(null)
  const [cryptoLabel, setCryptoLabel] = useState('')
  const [cryptoPrivateKey, setCryptoPrivateKey] = useState('')

  // Vault enrollment gate. `pendingAction` is what to resume once the user has
  // a protector — the wizard they were opening, or the submit that was
  // rejected. Without it the enrollment dialog would be a dead end that
  // silently discards a filled-in form.
  const [enrollOpen, setEnrollOpen] = useState(false)
  const [unlockOpen, setUnlockOpen] = useState(false)
  const pendingAction = useRef<(() => void) | null>(null)
  /**
   * True while the vault check is in flight — the window between "the picker
   * closed" and "the next dialog opened", during which NOTHING is on screen.
   *
   * The desktop page can ignore that window; the mobile host cannot, because
   * it treats "no dialog open" as "the flow is finished" and pops the overlay.
   * Without this flag, picking a credential type dismissed the whole flow and
   * the wizard opened into an unmounted tree.
   */
  const [gateBusy, setGateBusy] = useState(false)

  /**
   * The one-tap-unlock offer, and the venue that earned it.
   *
   * Only venues with no public feed do: connecting one of those is the moment
   * a sealed vault starts costing a password to look at a CHART, not just to
   * place an order. Every other venue streams fine sealed, and offering this
   * there would be a security prompt with no problem behind it.
   */
  const [passkeyNudgeVenue, setPasskeyNudgeVenue] = useState<string | null>(
    null,
  )

  useEffect(() => {
    void load()
    void loadWallets()
  }, [load, loadWallets])

  /**
   * Run `action` once both gates in front of a credential are passed: the
   * "Before you trade" gate (a declared country and the acknowledgments),
   * then vault enrollment when this device requires a vault and has none.
   *
   * Proactive: the user meets both before typing an API key, not after. The
   * submit handlers keep their own reactive catch as a safety net for any
   * path that skips this. `gateBusy` stays up while the trading gate is open,
   * which is what keeps the mobile connect overlay from reading "no dialog
   * open" as "the flow is finished" and popping itself under the gate.
   */
  const withVault = useCallback(async (action: () => void) => {
    setGateBusy(true)
    try {
      // Resolves true at once for a Trading-ready profile. Closing the gate
      // abandons the connect: nothing is saved without it.
      if (!(await requestTradingSetup('connect'))) return
      if (await mustEnrollFirst()) {
        pendingAction.current = action
        setEnrollOpen(true)
        return
      }
      action()
    } finally {
      setGateBusy(false)
    }
  }, [])

  // Available chains from DEX connectors
  const availableChains = useMemo(() => {
    const chains = new Set<string>()
    for (const m of adapterInfos) {
      if (m.walletChain) chains.add(m.walletChain)
    }
    return [...chains]
  }, [adapterInfos])

  const exchangeSchemaMarkets = useMemo(
    () => reachableMarketIds.filter((m) => takesKeys(m) && !isBrokerMarket(m)),
    [reachableMarketIds],
  )
  const brokerSchemaMarkets = useMemo(
    () => reachableMarketIds.filter((m) => takesKeys(m) && isBrokerMarket(m)),
    [reachableMarketIds],
  )

  // The same two lists over every venue this build knows about, reachable or
  // not. What you can SIGN UP with is a wider set than what you can connect a
  // key to from here: opening a Coinbase account in the browser and finishing
  // on the desktop app is a real path, so the signup rails read these.
  const allExchangeSchemaMarkets = useMemo(
    () => allMarketIds.filter((m) => takesKeys(m) && !isBrokerMarket(m)),
    [allMarketIds],
  )
  const allBrokerSchemaMarkets = useMemo(
    () => allMarketIds.filter((m) => takesKeys(m) && isBrokerMarket(m)),
    [allMarketIds],
  )

  // Closed where they live. Named with the reason, and never asked a key for.
  const country = useCountrySetting()
  const closedMarkets = useMemo(
    () =>
      (formKind === 'broker'
        ? allBrokerSchemaMarkets
        : allExchangeSchemaMarkets
      ).filter((m) => closedHere(m, { country }) !== null),
    [allBrokerSchemaMarkets, allExchangeSchemaMarkets, country, formKind],
  )
  const wizardMarkets = useMemo(
    () =>
      (formKind === 'broker'
        ? brokerSchemaMarkets
        : exchangeSchemaMarkets
      ).filter((m) => !closedMarkets.includes(m)),
    [brokerSchemaMarkets, closedMarkets, exchangeSchemaMarkets, formKind],
  )
  // Named in the wizard so nobody looks for them in vain, and so an account
  // can be opened there now. A key for one is only ever asked for on desktop.
  const desktopOnlyMarkets = useMemo(
    () =>
      (formKind === 'broker'
        ? allBrokerSchemaMarkets
        : allExchangeSchemaMarkets
      ).filter(
        (m) => !reachableMarketIds.includes(m) && !closedMarkets.includes(m),
      ),
    [
      allBrokerSchemaMarkets,
      allExchangeSchemaMarkets,
      closedMarkets,
      formKind,
      reachableMarketIds,
    ],
  )
  const resolvedMarket = selectedMarket ?? wizardMarkets[0] ?? null
  const schema = resolvedMarket ? CREDENTIAL_SCHEMAS[resolvedMarket] : null

  const pickKind = useCallback(
    (kind: CredentialKind) => {
      setShowTypePicker(false)
      setFeedback(null)
      void withVault(() => {
        if (kind === 'exchange') {
          setFormKind('exchange')
          setShowForm(true)
        } else if (kind === 'crypto') {
          setCryptoChain(availableChains[0] ?? null)
          setShowCryptoForm(true)
        } else if (kind === 'broker') {
          setFormKind('broker')
          setShowForm(true)
        }
      })
    },
    [withVault, availableChains],
  )

  /** Start at the credential-type picker (the generic "Connect" button). */
  const openTypePicker = useCallback(() => {
    setFeedback(null)
    setShowTypePicker(true)
  }, [])

  /** Skip the type picker and open the API-key wizard on a known flavor. */
  const openWizard = useCallback(
    (variant: 'exchange' | 'broker') => {
      setFeedback(null)
      void withVault(() => {
        setFormKind(variant)
        setShowForm(true)
      })
    },
    [withVault],
  )

  /** Open straight on a venue, skipping the type picker (the connect gate). */
  const openForMarket = useCallback(
    (market: string) => {
      setFeedback(null)
      void withVault(() => {
        // A venue with no credential schema is not an API-key venue: the
        // wizard would silently reset to its own venue grid and ask for a key
        // the connector never wanted. DEX venues arrive through `openForChain`
        // instead; anything else that gets here (a third-party connector, say)
        // is better served by the type picker than by the wrong form.
        // OKX Futures and its like trade with the key of their spot sibling,
        // so that is the account to connect.
        const account = credentialMarketFor(market)
        if (!takesKeys(account)) {
          setShowTypePicker(true)
          return
        }
        setFormKind(isBrokerMarket(account) ? 'broker' : 'exchange')
        setWizardInitialMarket(account)
        setShowForm(true)
      })
    },
    [withVault],
  )

  /**
   * Open straight on the wallet dialog, on `chain` or on the first available
   * one (the DEX connect gate, and the plain "Add wallet" button).
   *
   * The counterpart to `openForMarket`: a DEX venue signs with a chain wallet,
   * so its gate has to reach `AddCryptoWalletDialog`, never the API-key wizard.
   */
  const openForChain = useCallback(
    (chain?: string) => {
      setFeedback(null)
      void withVault(() => {
        setCryptoChain(chain ?? availableChains[0] ?? null)
        setShowCryptoForm(true)
      })
    },
    [withVault, availableChains],
  )

  /**
   * Offer the passkey, if it would buy anything.
   *
   * Every condition is a way it would not. No vault (desktop, where keys live
   * in the OS keychain) and there is nothing to seal; a passkey already
   * enrolled and the tap already exists; no PRF support and the button cannot
   * finish what it starts — which is also why the packaged desktop app never
   * reaches this, `tauri://localhost` being no WebAuthn origin.
   */
  const maybeOfferPasskey = useCallback(
    (market: string) => {
      if (!vault.enrolled || vault.hasPasskey || !passkeySupported) return
      const venue = markets.find((m) => m.value === market)
      if (!venue?.credentialedMarketData) return
      setPasskeyNudgeVenue(venue.label)
    },
    [markets, passkeySupported, vault.enrolled, vault.hasPasskey],
  )

  // Annotated because the vault retry closes over `handleSubmit` itself, and
  // an unannotated const referenced inside its own initializer infers `any`.
  // Resolves true once the key is stored. False is every other end: a field
  // left empty, a venue or vault that refused, a gate that opened in front.
  const handleSubmit: (event: FormEvent) => Promise<boolean> = useCallback(
    async (event: FormEvent) => {
      event.preventDefault()
      if (!resolvedMarket || !schema) return false
      setFeedback(null)

      // Validate required fields
      for (const field of schema.fields) {
        const typed = formFields[field.key]?.trim() ?? ''
        const name = field.labelKey ? t(field.labelKey) : field.label
        const message =
          field.required && !typed
            ? t('accounts.fieldRequired', { field: name })
            : typed && !fitsField(field, typed)
              ? t('accounts.fieldHex', { field: name, digits: field.hexDigits })
              : null
        if (message) {
          setFeedback({ type: 'error', message })
          return false
        }
      }

      setIsBusy(true)
      try {
        const name =
          walletName.trim() ||
          // A default NAME, not a sentence — composing venue + mode is fine,
          // and the user can rename it.
          `${schema.label} ${mode === 'paper' ? t('accounts.paper') : t('accounts.live')}`
        await addCredential({
          market: resolvedMarket,
          label: name,
          mode,
          apiKey: formFields['apiKey'] ?? '',
          apiSecret: formFields['apiSecret'] ?? '',
          passphrase: formFields['passphrase'],
          // Venue-entity override (schemas with an `entity` selector, e.g.
          // OKX). Empty string = auto, stored as absent.
          entity: formFields['entity'] || undefined,
        })
        track('venue_connected', { venue: resolvedMarket })
        maybeOfferPasskey(resolvedMarket)
        // The key leaves the form the moment it is stored.
        setFormFields({})
        setWalletName('')
        const saved = useCredentialsStore.getState().credentials.at(-1)
        if (saved) {
          setConnected({
            id: saved.id,
            kind: isBrokerMarket(saved.market) ? 'broker' : 'exchange',
            venue: saved.market,
          })
        }
        return true
      } catch (error) {
        // The reactive half of the readiness gate (a Terms bump or a cleared
        // country since the wizard opened). The filled-in form survives it.
        if (isTradingSetupRequired(error)) {
          void requestTradingSetup('connect').then((completed) => {
            if (completed) void handleSubmit(event)
          })
          return false
        }
        if (isVaultEnrollmentRequired(error)) {
          pendingAction.current = () => void handleSubmit(event)
          setEnrollOpen(true)
          return false
        }
        // A sealed vault is a locked door, not a failure: the same retry
        // mechanism that serves enrollment serves unlocking, and the user's
        // filled-in form survives it.
        if (isVaultSealed(error)) {
          pendingAction.current = () => void handleSubmit(event)
          setUnlockOpen(true)
          return false
        }
        setFeedback({
          type: 'error',
          message:
            error instanceof Error
              ? error.message
              : t('accounts.accountConnectFailed'),
        })
        return false
      } finally {
        setIsBusy(false)
      }
    },
    [
      resolvedMarket,
      schema,
      formFields,
      walletName,
      mode,
      addCredential,
      maybeOfferPasskey,
      t,
    ],
  )

  const handleAddCryptoWallet: (event: FormEvent) => Promise<boolean> =
    useCallback(
      async (event: FormEvent) => {
        event.preventDefault()
        if (!cryptoChain || !cryptoPrivateKey.trim()) return false
        setFeedback(null)
        setIsBusy(true)
        try {
          // Derive public address from private key
          const chain =
            WALLET_SCHEMAS[cryptoChain as keyof typeof WALLET_SCHEMAS]?.label ??
            cryptoChain
          let address: string
          if (cryptoChain === 'solana' || cryptoChain === 'ethereum') {
            // One EVM key covers Ethereum, Base, Arbitrum, BSC, Polygon, etc.
            const derive =
              cryptoChain === 'solana' ? deriveSolanaAddress : deriveEvmAddress
            try {
              address = await derive(cryptoPrivateKey.trim())
            } catch {
              // What the libraries throw here is about base58 and byte counts.
              throw new Error(t('accounts.privateKeyInvalid', { chain }))
            }
          } else {
            // Bitcoin: placeholder until chain-specific derivation is added
            throw new Error(
              `${cryptoChain} address derivation not yet supported`,
            )
          }
          const label =
            cryptoLabel.trim() || t('accounts.defaultWalletName', { chain })
          await addCryptoWallet(
            {
              chain: cryptoChain,
              address,
              label,
            },
            cryptoPrivateKey,
          )
          track('wallet_connected', { chain: cryptoChain })
          setCryptoLabel('')
          setCryptoPrivateKey('')
          const saved = useWalletsStore.getState().wallets.at(-1)
          if (saved) {
            setConnected({ id: saved.id, kind: 'wallet', venue: saved.chain })
          }
          return true
        } catch (error) {
          // The reactive half of both gates. Anything that reaches
          // `addWallet` without going through `withVault` lands here rather
          // than showing the user a raw error for a state they can simply fix.
          if (isTradingSetupRequired(error)) {
            void requestTradingSetup('connect').then((completed) => {
              if (completed) void handleAddCryptoWallet(event)
            })
            return false
          }
          if (isVaultEnrollmentRequired(error)) {
            pendingAction.current = () => void handleAddCryptoWallet(event)
            setEnrollOpen(true)
            return false
          }
          if (isVaultSealed(error)) {
            pendingAction.current = () => void handleAddCryptoWallet(event)
            setUnlockOpen(true)
            return false
          }
          setFeedback({
            type: 'error',
            message:
              error instanceof Error
                ? error.message
                : t('accounts.walletSaveFailed'),
          })
          return false
        } finally {
          setIsBusy(false)
        }
      },
      [cryptoChain, cryptoPrivateKey, cryptoLabel, addCryptoWallet, t],
    )

  /**
   * Resume whatever the vault interrupted — the wizard that was opening, or
   * the submit that was rejected.
   *
   * Both dialogs close themselves BEFORE they report success, so clearing
   * `pendingAction` on close would drop the very retry this exists for. Only
   * a real enrollment/unlock calls this; a cancelled dialog just leaves a
   * closure nothing invokes, and the next attempt overwrites it.
   */
  const resumePending = useCallback(() => {
    const resume = pendingAction.current
    pendingAction.current = null
    resume?.()
  }, [])

  const closeWizard = useCallback((next: boolean) => {
    setShowForm(next)
    if (next) return
    // The pre-picked venue belongs to that one open — the next manual open
    // starts at the picker.
    setWizardInitialMarket(null)
    setFormFields({})
    setConnected(null)
  }, [])

  const closeWallet = useCallback((next: boolean) => {
    setShowCryptoForm(next)
    if (next) return
    setCryptoPrivateKey('')
    setConnected(null)
  }, [])

  return {
    // Type picker
    showTypePicker,
    setShowTypePicker,
    openTypePicker,
    pickKind,
    // Exchange / broker wizard
    showForm,
    closeWizard,
    openWizard,
    openForMarket,
    openForChain,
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
    walletName,
    setWalletName,
    formFields,
    setFormFields,
    handleSubmit,
    // Crypto wallet
    showCryptoForm,
    closeWallet,
    cryptoChain,
    setCryptoChain,
    cryptoLabel,
    setCryptoLabel,
    cryptoPrivateKey,
    setCryptoPrivateKey,
    handleAddCryptoWallet,
    availableChains,
    // Venue universes
    exchangeSchemaMarkets,
    brokerSchemaMarkets,
    allExchangeSchemaMarkets,
    allBrokerSchemaMarkets,
    // Shared
    isBusy,
    feedback,
    setFeedback,
    connected,
    setConnected,
    // Vault gate
    gateBusy,
    enrollOpen,
    setEnrollOpen,
    unlockOpen,
    setUnlockOpen,
    resumePending,
    // One-tap-unlock offer
    passkeyNudgeVenue,
    setPasskeyNudgeVenue,
  }
}
