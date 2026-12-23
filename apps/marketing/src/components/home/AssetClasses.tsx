// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The seven columns. Rendered once, when the site is built: the design system's
// own script opens and turns them.
import { AssetColumns } from '@pairlens/design-system'
import { ASSET_CLASSES } from './asset-classes'
import type { CSSProperties } from 'react'
import type { Group, Mark } from './asset-classes'

/** Names scale with the open column, and stop at the size they were drawn. */
function nameSize(size: number): string {
  const least = Math.max(18, size * 0.6)
  const slope = (size * 10.06) / 100
  return `clamp(${least}px, calc(${slope.toFixed(2)}cqw - ${(size * 0.384).toFixed(1)}px), ${size}px)`
}

function Marks({
  marks,
  className,
  style,
  after = 0,
}: {
  marks: ReadonlyArray<Mark>
  className: string
  style?: CSSProperties
  /** Seconds before the first one lands. */
  after?: number
}) {
  return (
    <ul className={className} style={style}>
      {marks.map(([logo, name], i) => (
        <li
          key={name}
          style={{ animationDelay: `${(after + i * 0.035).toFixed(3)}s` }}
        >
          <img
            src={`/logos/${logo}.webp`}
            alt=""
            width={96}
            height={96}
            loading="lazy"
            decoding="async"
          />
          {name}
        </li>
      ))}
    </ul>
  )
}

function GroupBody({ group, after }: { group: Group; after: number }) {
  switch (group.kind) {
    case 'names':
      return (
        <Marks
          marks={group.marks}
          after={after}
          className="home-names"
          style={{ fontSize: nameSize(group.size) }}
        />
      )
    case 'through':
      return (
        <Marks
          marks={group.marks}
          after={after}
          className="home-names"
          style={{ fontSize: nameSize(26) }}
        />
      )
    case 'pictures':
      return (
        <Marks
          marks={group.marks}
          after={after}
          className="home-pictures"
          style={{
            gridTemplateColumns: `repeat(${group.perRow}, minmax(0, ${group.width}px))`,
          }}
        />
      )
    case 'questions':
      return (
        <ul className="home-questions">
          {group.questions.map((question, i) => (
            <li
              key={question}
              style={{ animationDelay: `${(after + i * 0.035).toFixed(3)}s` }}
            >
              {question}
            </li>
          ))}
        </ul>
      )
  }
}

function headingOf(group: Group): string | undefined {
  return group.kind === 'through' ? 'Through' : group.heading
}

export function AssetClasses() {
  return (
    <AssetColumns
      auto
      className="home-columns"
      columns={ASSET_CLASSES.map(({ asset, name, text, groups }) => ({
        asset,
        name,
        text,
        children: groups.map((group, i) => (
          <div
            key={i}
            className={group.kind === 'through' ? 'home-through' : undefined}
          >
            {headingOf(group) && (
              <p className="home-group-heading">{headingOf(group)}</p>
            )}
            <GroupBody group={group} after={0.12 + i * 0.18} />
          </div>
        )),
      }))}
    />
  )
}
