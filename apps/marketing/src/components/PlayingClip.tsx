// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Clip } from './Clip'
import { PauseToggle } from './PauseToggle'
import { useAutoplay } from '@/lib/motion'

/** A clip that brings its own pause button, for a section with nothing else
 * that moves. */
export default function PlayingClip(props: {
  name: string
  label: string
  className?: string
}) {
  const [playing, setPlaying] = useAutoplay()
  return (
    <div className="site-clip">
      <Clip {...props} playing={playing} />
      <PauseToggle
        playing={playing}
        onChange={setPlaying}
        thing="the clip"
        size="small"
      />
    </div>
  )
}
