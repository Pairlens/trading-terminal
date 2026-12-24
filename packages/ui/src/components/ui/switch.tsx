// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
'use client'

import { Switch as SwitchPrimitive } from '@base-ui/react/switch'

import { cn } from '../../lib/utils'

function Switch({
  className,
  size = 'default',
  ...props
}: SwitchPrimitive.Root.Props & {
  size?: 'sm' | 'default'
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        // A rounded square, not a pill: the knob moves with a small spring.
        'data-checked:bg-primary data-unchecked:bg-key focus-visible:ring-ring/50 aria-invalid:ring-destructive/40 shrink-0 focus-visible:ring-3 aria-invalid:ring-3 data-[size=default]:h-[22px] data-[size=default]:w-[36px] data-[size=default]:rounded-[calc(var(--radius)*7/12)] data-[size=sm]:h-[18px] data-[size=sm]:w-[30px] data-[size=sm]:rounded-[calc(var(--radius)/2)] peer group/switch relative inline-flex items-center px-[3px] transition-colors duration-200 outline-none after:absolute after:-inset-x-3 after:-inset-y-2 data-disabled:cursor-not-allowed data-disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="data-checked:bg-primary-foreground data-unchecked:bg-quiet group-data-[size=default]/switch:size-4 group-data-[size=default]/switch:rounded-[calc(var(--radius)*5/12)] group-data-[size=sm]/switch:size-3 group-data-[size=sm]/switch:rounded-[calc(var(--radius)/3)] group-data-[size=default]/switch:data-checked:translate-x-[14px] group-data-[size=sm]/switch:data-checked:translate-x-[12px] data-unchecked:translate-x-0 pointer-events-none block transition-[translate,transform,background-color] duration-[220ms] ease-[cubic-bezier(.3,1.4,.4,1)]"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
