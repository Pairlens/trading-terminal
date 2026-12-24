// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The optional account. What it copies hops from this device to the others;
 * the keys shake their head and stay. Signing in is the same page as
 * everywhere else, over the tour.
 */
import { useState } from 'react'
import {
  KeyRound,
  LayoutDashboard,
  SlidersHorizontal,
  Star,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { TourWords } from './tour-words'
import type { CSSProperties } from 'react'
import type { SignInPhase } from '@/components/sign-in-experience'
import { SignInExperience } from '@/components/sign-in-experience'
import { useSignInFlow } from '@/hooks/use-sign-in-flow'
import { shake } from '@/lib/motion/travel'

const COPIED = [
  { id: 'settings', Icon: SlidersHorizontal },
  { id: 'workspaces', Icon: LayoutDashboard },
  { id: 'watchlists', Icon: Star },
] as const

const OTHERS = ['laptop', 'phone'] as const

export function AccountPage({ signedInAs }: { signedInAs: string | null }) {
  const { t } = useTranslation()
  return (
    <>
      <TourWords
        id="account"
        sub={
          signedInAs
            ? t('onboarding.account.signedIn', { email: signedInAs })
            : undefined
        }
      />
      <div className="tour-devices">
        <section>
          <h2>{t('onboarding.account.scene.device')}</h2>
          <button type="button" onClick={(event) => shake(event.currentTarget)}>
            <KeyRound strokeWidth={2.5} aria-hidden />
            <span>
              {t('onboarding.account.scene.keys')}
              <small>{t('onboarding.account.scene.keysStay')}</small>
            </span>
          </button>
          {COPIED.map(({ id, Icon }) => (
            <span key={id} className="tour-copied">
              <Icon strokeWidth={2.4} aria-hidden />
              {t(`onboarding.account.scene.${id}`)}
            </span>
          ))}
        </section>
        {OTHERS.map((device, j) => (
          <section key={device} data-device={device}>
            <h2>{t(`onboarding.account.scene.${device}`)}</h2>
            <div aria-hidden>
              {COPIED.map(({ id, Icon }, i) => (
                <span
                  key={id}
                  style={{ '--d': 0.5 + i * 0.42 + j * 0.2 } as CSSProperties}
                >
                  <Icon strokeWidth={2.4} />
                </span>
              ))}
            </div>
            <p>
              <KeyRound strokeWidth={2.25} aria-hidden />
              {t('onboarding.account.scene.ownKeys')}
            </p>
          </section>
        ))}
        <div className="tour-flying" aria-hidden>
          {OTHERS.flatMap((device, j) =>
            COPIED.map(({ id, Icon }, i) => (
              <span
                key={`${device}:${id}`}
                data-to={device}
                style={
                  {
                    '--i': i,
                    '--d': 0.5 + i * 0.42 + j * 0.2,
                  } as CSSProperties
                }
              >
                <Icon strokeWidth={2.4} />
              </span>
            )),
          )}
        </div>
      </div>
      <dl className="tour-benefits">
        {(['sync', 'community'] as const).map((id) => (
          <div key={id}>
            <dt>{t(`onboarding.account.benefits.${id}.title`)}</dt>
            <dd>{t(`onboarding.account.benefits.${id}.sub`)}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

/** Signing in, over the tour, and back to it. */
export function AccountSignIn({
  onBack,
  onDone,
}: {
  onBack: () => void
  onDone: () => void
}) {
  const [arrived, setArrived] = useState<Promise<void> | null>(null)
  const flow = useSignInFlow({
    onSignedIn: () => setArrived(Promise.resolve()),
  })
  const phase: SignInPhase = arrived
    ? 'success'
    : flow.otpSentTo
      ? 'otp'
      : 'email'
  return (
    <SignInExperience
      {...flow}
      phase={phase}
      loading={arrived ?? undefined}
      onSkip={onBack}
      onArrived={onDone}
      className="tour-sign-in entry-wipe"
    />
  )
}
