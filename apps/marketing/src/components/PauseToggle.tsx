// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { PauseIcon, PlayIcon, RoundButton } from '@pairlens/design-system'
import type { ButtonSize } from '@pairlens/design-system/classes'

/** The pause button of something React moves. Same looks as the package's
 * `PauseButton`, which belongs to the movements that need no React. */
export function PauseToggle({
  playing,
  onChange,
  thing,
  size,
}: {
  playing: boolean
  onChange: (playing: boolean) => void
  /** What stops: "the questions". */
  thing: string
  size?: ButtonSize
}) {
  return (
    <RoundButton
      label={`${playing ? 'Pause' : 'Play'} ${thing}`}
      size={size}
      onClick={() => onChange(!playing)}
    >
      {playing ? <PauseIcon /> : <PlayIcon />}
    </RoundButton>
  )
}
