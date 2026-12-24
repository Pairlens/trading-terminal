// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Facts about one thing, a line each: what it is on the left, the fact right. */
import type { ReactNode } from 'react'

export function FactRows({ children }: { children: ReactNode }) {
  return <dl className="text-[15px] *:first:border-t-0">{children}</dl>
}

export function FactRow({
  name,
  children,
}: {
  name: string
  children: ReactNode
}) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 border-t border-(--pane-rule)">
      <dt className="shrink-0 text-quiet">{name}</dt>
      <dd className="min-w-0 truncate text-right font-medium">{children}</dd>
    </div>
  )
}
