// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Add a wallet: its chain and its private key. */
import { useTranslation } from 'react-i18next'
import { Lock } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { Input } from '@pairlens/ui/components/ui/input'
import { Label } from '@pairlens/ui/components/ui/label'

import { AccountLogo, KIND_FILL, venueName } from './account-look'
import { ConnectWindow, SentenceGap, SentenceWord } from './connect-shell'
import { KeyKeep, useKeySave } from './key-keep'
import type { ReactNode, RefObject } from 'react'
import type { ConnectFlow } from '@/hooks/use-connect-wizard-state'
import { FIELD, SecretInput } from '@/components/chrome/secret-input'
import { WALLET_SCHEMAS } from '@/stores/wallets-store'

export function AddCryptoWalletDialog({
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
  const { availableChains, cryptoChain, setCryptoChain, connected, isBusy } =
    flow
  const { lockRef, layerRef, pouring, submit } = useKeySave(
    flow.handleAddCryptoWallet,
  )
  const nextChain =
    availableChains[
      (availableChains.indexOf(cryptoChain ?? '') + 1) % availableChains.length
    ]
  const keyLabel = WALLET_SCHEMAS[
    cryptoChain as keyof typeof WALLET_SCHEMAS
  ]?.fields.find((field) => field.key === 'privateKey')?.label

  return (
    <ConnectWindow
      open={flow.showCryptoForm}
      onOpenChange={flow.closeWallet}
      layerRef={layerRef}
      sentence="accounts.sentenceWallet"
      values={{ chain: cryptoChain ? venueName('wallet', cryptoChain) : '' }}
      words={{
        chain: cryptoChain ? (
          <SentenceWord
            key={cryptoChain}
            label={t('accounts.changeChain')}
            fill={KIND_FILL.wallet}
            logo={{ kind: 'wallet', venue: cryptoChain }}
            onClick={
              availableChains.length > 1 && !isBusy
                ? () => setCryptoChain(nextChain)
                : undefined
            }
          />
        ) : (
          <SentenceGap />
        ),
      }}
      finished={
        connected && !pouring
          ? renderFinished(lockRef, () => flow.setConnected(null))
          : undefined
      }
      foot={
        <>
          <Button
            type="submit"
            size="lg"
            form="connect-wallet"
            disabled={
              isBusy ||
              pouring ||
              connected !== null ||
              !flow.cryptoPrivateKey.trim()
            }
            className="h-11 px-5 text-[15px] max-md:w-full"
          >
            {t('accounts.saveWallet')}
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="h-11 px-5 text-[15px] max-md:w-full"
            onClick={() => flow.closeWallet(false)}
          >
            {t('accounts.cancel')}
          </Button>
          <p className="ml-auto flex items-center gap-2 text-[13.5px] leading-[1.35] text-quiet max-md:order-first max-md:ml-0 max-md:w-full max-md:pb-2">
            <Lock className="size-4 shrink-0" aria-hidden />
            {t('accounts.privateKeyBackup')}
          </p>
        </>
      }
    >
      <form
        id="connect-wallet"
        onSubmit={submit}
        className="grid gap-x-[22px] gap-y-5 md:grid-cols-[minmax(0,1fr)_300px]"
      >
        <div className="grid content-start gap-4">
          <fieldset disabled={isBusy} className="grid gap-[7px]">
            <legend className="pb-[7px] text-sm leading-none font-medium">
              {t('accounts.blockchainLabel')}
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {availableChains.map((chain) => (
                <button
                  key={chain}
                  type="button"
                  aria-pressed={cryptoChain === chain}
                  onClick={() => setCryptoChain(chain)}
                  className={cn(
                    'flex h-[58px] min-w-0 cursor-pointer items-center gap-[11px] rounded-xl px-3 text-left font-display text-base leading-none font-semibold tracking-[-0.03em] outline-hidden transition-colors focus-visible:ring-4 focus-visible:ring-ring',
                    cryptoChain === chain
                      ? KIND_FILL.wallet
                      : 'bg-well hover:bg-raised',
                  )}
                >
                  <AccountLogo kind="wallet" venue={chain} size={34} />
                  <span className="truncate">{venueName('wallet', chain)}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-[7px]">
            <Label htmlFor="wallet-label">
              {t('accounts.walletLabelField')}
            </Label>
            <Input
              id="wallet-label"
              className={FIELD}
              placeholder={t('accounts.walletLabelPlaceholder')}
              value={flow.cryptoLabel}
              onChange={(event) => flow.setCryptoLabel(event.target.value)}
              disabled={isBusy}
              autoComplete="off"
            />
          </div>

          <div className="grid gap-[7px]">
            <Label htmlFor="wallet-key">
              {keyLabel ?? t('accounts.privateKeyField')}
            </Label>
            <SecretInput
              id="wallet-key"
              value={flow.cryptoPrivateKey}
              onChange={(event) => flow.setCryptoPrivateKey(event.target.value)}
              disabled={isBusy}
              required
            />
          </div>
        </div>
        <KeyKeep
          title={t('accounts.keyKeptPrivate')}
          fill={KIND_FILL.wallet}
          error={flow.feedback?.message}
          lockRef={lockRef}
        />
      </form>
    </ConnectWindow>
  )
}
