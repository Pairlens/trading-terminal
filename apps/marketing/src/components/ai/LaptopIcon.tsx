// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/** Your own machine, drawn, where every other provider has a logo. */
export function LaptopIcon({ size }: { size: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={4}
      strokeLinejoin="round"
    >
      <rect x="14" y="16" width="36" height="25" rx="4" />
      <path d="M8 47h48" />
    </svg>
  )
}
