// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/** A command that may take two lines on a phone, but never inside a flag: a
 * browser breaks `--pair` after its hyphens. */
export function Typed({ text }: { text: string }) {
  return text.split(/(--[a-z]+)/).map((part, index) =>
    index % 2 === 0 ? (
      part
    ) : (
      <span key={index} className="site-flag">
        {part}
      </span>
    ),
  )
}
