// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "What would it cost me?": pick what you need, or how much you trade, and what
// the other product takes for it stands next to our zero.
import { Bubble, ChipGroup } from '@pairlens/design-system'
import { cx, hue } from '@pairlens/design-system/classes'
import { useState } from 'react'
import { money, planFor } from './page'
import type { Cost, FeeCost, PlanCost } from './page'
import type { Field } from '@pairlens/design-system/classes'
import { track } from '@/scripts/analytics-events'

interface Product {
  slug: string
  name: string
}

export default function PriceFinder({
  cost,
  on,
  ...product
}: Product & { cost: Cost; on: Field }) {
  return (
    <section
      aria-labelledby="cost"
      className={cx('pds-field pds-band vs-cost', hue(on))}
    >
      <h2 id="cost" className="pds-heading">
        <Bubble>What would {product.name} cost me?</Bubble>
      </h2>
      {cost.kind === 'plans' ? (
        <Plans {...product} cost={cost} />
      ) : (
        <Fees {...product} cost={cost} />
      )}
    </section>
  )
}

function Plans({ slug, name, cost }: Product & { cost: PlanCost }) {
  const { currency, needs } = cost
  const [picked, setPicked] = useState(() => needs.map((it) => it.first))
  const plan = planFor(cost, picked)

  const pick = (need: number, at: number) => {
    const next = picked.map((was, index) => (index === need ? at : was))
    setPicked(next)
    track('compare_price_asked', {
      with: slug,
      need: needs[need].id,
      plan: planFor(cost, next).name,
    })
  }

  return (
    <>
      <div className="vs-needs">
        {needs.map((need, index) => (
          <Need
            key={need.id}
            name={need.name}
            options={need.picks.map(({ label }) => label)}
            at={picked[index]}
            onPick={(at) => pick(index, at)}
          />
        ))}
      </div>
      <Prices
        who={`${name} ${plan.name}`}
        price={money(plan.yearly, currency)}
        small={
          plan.month === 0
            ? cost.free
            : `a month, if you pay ${money(plan.yearly * 12, currency)} for the year. By the month it is ${money(plan.month, currency)}.`
        }
        zero={money(0, currency)}
        ours={cost.ours}
      />
    </>
  )
}

function Fees({ slug, name, cost }: Product & { cost: FeeCost }) {
  const [at, setAt] = useState(cost.first)

  const pick = (next: number) => {
    setAt(next)
    track('compare_price_asked', {
      with: slug,
      need: 'volume',
      plan: money(cost.amounts[next]),
    })
  }

  return (
    <>
      <div className="vs-needs vs-needs-one">
        <Need
          name="You trade in a month"
          options={cost.amounts.map((amount) => money(amount))}
          at={at}
          onPick={pick}
        />
      </div>
      <Prices
        who={name}
        price={money(cost.amounts[at] * cost.rate)}
        small={cost.theirs}
        zero={money(0)}
        ours={cost.ours}
      />
    </>
  )
}

function Need({
  name,
  options,
  at,
  onPick,
}: {
  name: string
  options: ReadonlyArray<string>
  at: number
  onPick: (at: number) => void
}) {
  return (
    <div>
      <p aria-hidden="true">{name}</p>
      <ChipGroup
        label={name}
        filled
        options={options.map((label, index) => ({
          value: String(index),
          label,
        }))}
        value={String(at)}
        onValueChange={(next) => onPick(Number(next))}
      />
    </div>
  )
}

function Prices({
  who,
  price,
  small,
  zero,
  ours,
}: {
  who: string
  price: string
  small: string
  zero: string
  ours: string
}) {
  return (
    <div className="vs-prices" aria-live="polite">
      <div>
        <p className="vs-who">{who}</p>
        <p key={price} className="vs-price">
          {price}
        </p>
        <p className="vs-small">{small}</p>
      </div>
      <div>
        <p className="vs-who">Pairlens</p>
        <p className="vs-price">{zero}</p>
        <p className="vs-small">{ours}</p>
      </div>
    </div>
  )
}
