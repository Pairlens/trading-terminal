// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// One switch per family of plugins, and how many stay on. The question over it
// is about crypto only, so the other families switch themselves off once, the
// first time somebody sees them.
import { Switch } from '@pairlens/design-system'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { useEffect, useRef, useState } from 'react'
import { FAMILIES, TOTAL } from './catalog'
import type { ReactNode } from 'react'
import type { Field } from '@pairlens/design-system/classes'
import { track } from '@/scripts/analytics-events'
import { useOnScreen } from '@/lib/motion'

const SWITCHES: ReadonlyArray<{
  key: keyof typeof FAMILIES
  name: string
  hue: Field
}> = [
  { key: 'exchanges', name: 'Crypto exchanges', hue: 'gold' },
  { key: 'futures', name: 'Crypto futures', hue: 'orange' },
  { key: 'onChain', name: 'On-chain trading', hue: 'cyan' },
  { key: 'memecoins', name: 'Memecoins', hue: 'magenta' },
  { key: 'stocks', name: 'US stocks', hue: 'green' },
  { key: 'predictions', name: 'Prediction markets', hue: 'iris' },
  { key: 'nfts', name: 'NFTs', hue: 'gold' },
]
type Key = (typeof SWITCHES)[number]['key']
const NOT_CRYPTO: ReadonlyArray<Key> = ['stocks', 'predictions', 'nfts']

const countOf = (key: Key) => FAMILIES[key].plugins.length

/** `children` is the clip under the number. */
export default function MixAndMatch({ children }: { children?: ReactNode }) {
  const list = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(list, 0.4)
  const [off, setOff] = useState<ReadonlyArray<Key>>([])
  const [touched, setTouched] = useState(false)
  const [asked, setAsked] = useState(0)

  useEffect(() => {
    if (touched || !visible || asked === NOT_CRYPTO.length) return
    if (reducedMotion()) {
      setOff(NOT_CRYPTO)
      setAsked(NOT_CRYPTO.length)
      return
    }
    const timer = setTimeout(
      () => {
        setOff((was) => [...was, NOT_CRYPTO[asked]])
        setAsked(asked + 1)
      },
      asked === 0 ? 700 : 300,
    )
    return () => clearTimeout(timer)
  }, [touched, visible, asked])

  const left = TOTAL - off.reduce((sum, key) => sum + countOf(key), 0)
  return (
    <div className="plug-two">
      <div ref={list} className="plug-switches">
        {SWITCHES.map(({ key, name, hue }) => {
          const on = !off.includes(key)
          return (
            <Switch
              key={key}
              label={name}
              note={`${countOf(key)} plugins`}
              hue={hue}
              checked={on}
              onChange={() => {
                setTouched(true)
                setOff(on ? [...off, key] : off.filter((it) => it !== key))
                track('plugin_family_switched', { family: key, on: !on })
              }}
            />
          )
        })}
      </div>
      <div className="plug-stay">
        <p className="plug-left" aria-live={touched ? 'polite' : 'off'}>
          <b>{left}</b> plugins switched on, out of {TOTAL}
        </p>
        <p>
          Every family has one switch. Turn it off, and its markets, panels and
          ready-made boards leave the terminal. Turn it on again and they are
          back, with nothing to download.
        </p>
        {children}
      </div>
    </div>
  )
}
