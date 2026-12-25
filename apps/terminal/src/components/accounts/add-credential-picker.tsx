// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What kind of account: the first word of the sentence. */
import { useTranslation } from 'react-i18next'
import { Landmark, Lock, TrendingUp, Wallet } from 'lucide-react'

import { cn } from '@pairlens/ui'

import { KIND_FILL } from './account-look'
import {
  CHOICE,
  ChoiceWords,
  ConnectWindow,
  SentenceGap,
} from './connect-shell'
import type { LucideIcon } from 'lucide-react'
import type { ConnectFlow } from '@/hooks/use-connect-wizard-state'

export type CredentialKind = 'exchange' | 'crypto' | 'broker'

type Option = {
  kind: CredentialKind
  icon: LucideIcon
  fill: string
  title: string
  description: string
  available: boolean
}

export function AddCredentialPicker({ flow }: { flow: ConnectFlow }) {
  const { t } = useTranslation()

  const options: Array<Option> = [
    {
      kind: 'exchange',
      icon: Landmark,
      fill: KIND_FILL.exchange,
      title: t('accounts.typeExchange'),
      description: t('accounts.typeExchangeDesc'),
      available: flow.exchangeSchemaMarkets.length > 0,
    },
    {
      kind: 'crypto',
      icon: Wallet,
      fill: KIND_FILL.wallet,
      title: t('accounts.typeCrypto'),
      description: t('accounts.typeCryptoDesc'),
      available: flow.availableChains.length > 0,
    },
    {
      kind: 'broker',
      icon: TrendingUp,
      fill: KIND_FILL.broker,
      title: t('accounts.typeBroker'),
      description: t('accounts.typeBrokerDesc'),
      available: flow.brokerSchemaMarkets.length > 0,
    },
  ]

  return (
    <ConnectWindow
      open={flow.showTypePicker}
      onOpenChange={flow.setShowTypePicker}
      sentence="accounts.sentenceAccount"
      words={{ account: <SentenceGap /> }}
      foot={
        <p className="flex items-center gap-2 text-[13.5px] text-quiet">
          <Lock className="size-4 shrink-0" aria-hidden />
          {t('accounts.storedSecurely')}
        </p>
      }
    >
      {/* On a low phone (a browser with its bars) the picture stands beside the
          words, so all three kinds are in sight. */}
      <div className="grid gap-2.5 max-md:min-h-full md:grid-cols-3">
        {options.map(({ kind, icon: Icon, fill, ...option }) => (
          <button
            key={kind}
            type="button"
            disabled={!option.available}
            onClick={() => flow.pickKind(kind)}
            className={cn(
              CHOICE,
              option.available ? fill : 'bg-well text-quiet',
              'md:min-h-[300px]',
              'max-md:[@media(height<44rem)]:min-h-0 max-md:[@media(height<44rem)]:flex-row max-md:[@media(height<44rem)]:items-center max-md:[@media(height<44rem)]:justify-start max-md:[@media(height<44rem)]:py-3',
            )}
          >
            <span className="flex w-full items-center justify-between max-md:[@media(height<44rem)]:w-auto max-md:[@media(height<44rem)]:flex-col">
              <Icon className="size-9 shrink-0" aria-hidden />
              {!option.available && (
                <span className="text-[13px] font-medium">
                  {t('accounts.comingSoon')}
                </span>
              )}
            </span>
            <ChoiceWords title={option.title}>{option.description}</ChoiceWords>
          </button>
        ))}
      </div>
    </ConnectWindow>
  )
}
