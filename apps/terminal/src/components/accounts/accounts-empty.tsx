// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Before the first account: the three kinds there are, each one a door. */
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { AccountLogo, KIND_FILL } from './account-look'
import type { CSSProperties } from 'react'
import type { AccountKind } from '@/lib/accounts/account-values'
import { titleShare } from '@/lib/fit-title'

/** The logos on a door: enough to recognise it, not a list. */
const DOOR_LOGOS = 5

export type AccountDoor = {
  kind: AccountKind
  title: string
  description: string
  action: string
  /** The venues or chains behind it. With none there is nothing to connect. */
  logos: Array<string>
  onOpen: () => void
}

export function AccountsEmpty({ doors }: { doors: Array<AccountDoor> }) {
  const { t } = useTranslation()
  const title = t('accounts.hero.title')

  return (
    <>
      <header className="grid items-end gap-x-10 gap-y-5 pt-[26px] pr-[22px] pb-6 pl-2 min-[1100px]:grid-cols-[minmax(0,1fr)_420px]">
        <h1
          className="font-display text-[calc(clamp(48px,6.4vw,90px)*var(--share))] leading-[0.88] font-bold tracking-[-0.065em] text-balance"
          style={
            {
              '--share': titleShare(title, { ems: 9.2, most: 2 }),
            } as CSSProperties
          }
        >
          {title}
        </h1>
        <p className="max-w-[60ch] text-base leading-[1.45] text-quiet">
          {t('accounts.hero.subtitle')}
        </p>
      </header>

      <div
        data-tip="account-kinds"
        className="grid flex-1 auto-rows-fr gap-2.5 min-[1000px]:max-h-[620px] min-[1000px]:min-h-[432px] min-[1000px]:grid-flow-col min-[1000px]:auto-cols-fr"
      >
        {doors.map((door) => (
          <Door key={door.kind} door={door} />
        ))}
      </div>
    </>
  )
}

function Door({ door }: { door: AccountDoor }) {
  const { t } = useTranslation()
  const open = door.logos.length > 0

  return (
    <button
      type="button"
      onClick={door.onOpen}
      disabled={!open}
      className={cn(
        'group/door flex min-h-[260px] cursor-pointer flex-col items-start justify-between gap-6 rounded-board p-6 text-left outline-hidden transition-[translate] duration-200 ease-settle hover:-translate-y-1 focus-visible:ring-4 focus-visible:ring-ring active:translate-y-0.5 disabled:pointer-events-none motion-reduce:transition-none',
        open ? KIND_FILL[door.kind] : 'bg-card text-quiet',
      )}
    >
      <span className="flex pr-2.5">
        {door.logos.slice(0, DOOR_LOGOS).map((venue) => (
          <AccountLogo
            key={venue}
            kind={door.kind}
            venue={venue}
            size={50}
            // The ring is the door's own colour, so each logo cuts into the
            // one before it.
            className={cn(
              '-mr-[9px] transition-[margin] duration-300 ease-settle group-hover/door:-mr-0.5',
              door.kind === 'exchange' && 'ring-[3px] ring-field-gold',
              door.kind === 'wallet' && 'ring-[3px] ring-field-iris',
              door.kind === 'broker' && 'ring-[3px] ring-field-green',
            )}
          />
        ))}
      </span>
      <span>
        <span className="block font-display text-[clamp(34px,3.2vw,46px)] leading-[0.92] font-bold tracking-[-0.06em]">
          {door.title}
        </span>
        <span className="mt-3 block max-w-[330px] text-[15px] leading-[1.38] font-medium min-[1000px]:min-h-[62px]">
          {door.description}
        </span>
      </span>
      {open ? (
        <span className="inline-flex h-11 items-center gap-[9px] rounded-xl bg-ink px-[17px] text-[15px] font-semibold text-cream">
          <Plus className="size-[18px]" strokeWidth={2.25} aria-hidden />
          {door.action}
        </span>
      ) : (
        <span className="inline-flex h-11 items-center text-[15px] font-semibold">
          {door.kind === 'broker'
            ? t('accounts.comingSoon')
            : t('accounts.noConnectors')}
        </span>
      )}
    </button>
  )
}
