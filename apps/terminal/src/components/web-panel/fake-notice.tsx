// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * In place of a page whose address only looks like an exchange. The one screen
 * of the panel that raises its voice: what is behind such an address asks for
 * a password or for keys.
 */
import { useTranslation } from 'react-i18next'

import type { FakeAddress } from '@/lib/web-panel/bridge'
import { hostOf } from '@/lib/web-panel/address'

const BUTTON =
  'inline-flex min-h-[42px] cursor-pointer items-center rounded-xl px-4 py-2 font-display text-[15px] leading-tight font-semibold tracking-[-0.02em] transition-transform duration-150 outline-none focus-visible:ring-4 focus-visible:ring-ink/30 active:translate-y-0.5'

export function FakeNotice({
  fake,
  onReal,
  onAnyway,
}: {
  fake: FakeAddress
  onReal: () => void
  onAnyway: () => void
}) {
  const { t } = useTranslation()
  return (
    <div
      role="alert"
      className="flex h-full flex-col gap-6 overflow-y-auto rounded-chip bg-cream p-5 text-ink"
    >
      <p className="mb-auto flex flex-col gap-1.5 pt-1.5 font-display text-[clamp(19px,6.6cqw,30px)] leading-[1.05] font-semibold tracking-[-0.045em] break-all">
        <s className="decoration-down-fill decoration-[3px]">
          {hostOf(fake.url)}
        </s>
        <span>{fake.real}</span>
      </p>
      <div>
        <h3 className="font-display text-[clamp(32px,11.5cqw,56px)] leading-[0.92] font-bold tracking-[-0.06em] text-balance">
          {t('webPane.fake.title', { brand: fake.brand })}
        </h3>
        <p className="mt-3 max-w-[46ch] text-[15px] leading-[1.45] text-cream-muted">
          {t('webPane.fake.body')}
        </p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={onReal}
            className={`${BUTTON} bg-ink text-cream`}
          >
            {t('webPane.fake.real', { address: fake.real })}
          </button>
          <button
            type="button"
            onClick={onAnyway}
            className={`${BUTTON} bg-ink/10`}
          >
            {t('webPane.fake.anyway')}
          </button>
        </div>
      </div>
    </div>
  )
}
